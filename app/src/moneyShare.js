// Shared money buckets (design.md, Bucket screen; docs/execution/2026-12-08-shared-buckets.md): a bucket synced with
// other people, each with a backup of their own on the same backup server.
//
// People: each of the app's users has a key pair (X25519), from the backup's secret (backup.js personKeysOf); its
// public half is what others whitelist (the `people` table, per user: key and name). A bucket's maker picks whom to
// share it with among their people; anyone in it can add more of theirs.
//
// Channels: two people's keys make a secret only they can (X25519), which opens a blob of theirs on the server: each
// writes their own part there (their name and, per bucket they share with the other, its name, its people and their
// share of its secret) and reads the other's. A bucket offered by someone whitelisted is taken in at once.
//
// A bucket's secret: the hash of every member's share (each derived from their own backup's secret), so it takes all of
// them, and changes when someone joins. It opens the bucket's blob: its name, currencies and history (a move's other
// bucket and a food's id stay here), people by key. Each side merges the other's history in (entries by id; the newer
// name and currencies win) and puts the union back (compare-and-swap on the blob's version). A blob under an older
// secret (before someone joined) is still read, so what was written there isn't lost.

import Dexie from 'dexie'
import { db } from './db'
import { deleteAsks, entriesOf, memberIds } from './money'
import { decrypt, deriveSecret, encrypt, hashSecret, keysOf, pairSecret, request as signedRequest } from './backup-crypto'
import { derivedSecret, getState, inBackup, personKeysOf, sponsorKey } from './backup'
import { t } from './i18n'

const request = (method, path, opts) => signedRequest('', method, path, opts)
const BUCKET_APP = 'shit-tracker-bucket'
const CHANNEL_APP = 'shit-tracker-people'
const NO_BACKUP = 'Set up the backup first: sharing goes through it.'

// --- Blobs on the server -------------------------------------------------------------
// Per blob, on this device: its version as last seen, and what's needed from it then (a channel: its data; a
// bucket's: its entries' ids and the bucket's updatedAt).

const stateKey = (id) => `money-blob:${id}`
function blobState(id) {
  try {
    return JSON.parse(localStorage.getItem(stateKey(id))) ?? {}
  } catch {
    return {}
  }
}
const setBlobState = (id, s) => localStorage.setItem(stateKey(id), JSON.stringify(s))

/** The blob under `keys`: {data (undefined: unchanged since `prev`; null: nothing there), version}. */
async function fetchBlob(keys, app, prev = '') {
  try {
    const res = await request('GET', `/backup/${keys.id}`, { keys, prev })
    const version = res.headers.get('X-Version') ?? prev
    if (res.status === 204) return { data: undefined, version }
    const data = JSON.parse(await decrypt(keys.aesKey, new Uint8Array(await res.arrayBuffer())))
    if (data.app !== app) throw new Error("That isn't a shared bucket.")
    return { data, version }
  } catch (e) {
    if (e.status === 404) return { data: null, version: '' } // not registered yet, or nothing put up yet
    throw e
  }
}

/** Puts `data` up under `secret` (its key registered first if it isn't, this backup vouching). The new version. */
async function putBlob(secret, data, prev) {
  const keys = await keysOf(secret)
  const body = await encrypt(keys.aesKey, JSON.stringify(data))
  const put = () => request('PUT', `/backup/${keys.id}`, { keys, body, prev })
  let res
  try {
    res = await put()
  } catch (e) {
    if (e.status !== 404) throw e
    await sponsorKey(secret)
    res = await put()
  }
  return (await res.json()).version
}

// --- People and keys -----------------------------------------------------------------

/** The current user's key, and the link that adds them to someone's people: {key, link}; null without a backup. */
export async function myPersonLink(user) {
  const mine = await personKeysOf(user.id)
  return mine && { key: mine.key, link: `${location.origin}${location.pathname}#/person?key=${mine.key}&name=${encodeURIComponent(user.name)}` }
}

/** key -> user id, for the app's users here. */
async function localKeys() {
  const out = new Map()
  for (const u of await db.users.toArray()) {
    const k = await personKeysOf(u.id)
    if (k) out.set(k.key, u.id)
  }
  return out
}

/** A user's share of a bucket's secret (the same on all their devices). */
const shareOf = (bucketId, userId) => derivedSecret(`bucket share ${bucketId} ${userId}`)

const channelCache = new Map()
/** The secret of `mine`'s channel with `theirKey`. */
function channelSecret(mine, theirKey) {
  const k = `${mine.key}|${theirKey}`
  if (!channelCache.has(k)) channelCache.set(k, pairSecret(mine.privateKey, theirKey).then((s) => deriveSecret(s, 'money channel')))
  return channelCache.get(k)
}

/**
 * Shares a bucket with the people `keys` (theirs: the current user's people) besides whoever's in it already, and its
 * owners here. An error's text if it can't; else null. Nobody leaves a shared bucket.
 */
export async function setMembers(bucketId, keys) {
  const bucket = await db.buckets.get(bucketId)
  if (!keys.length && !bucket.shared) return null
  if (!getState()?.secret) return t(NO_BACKUP)
  const users = await db.users.toArray()
  const people = await db.people.toArray()
  const members = [...(bucket.shared?.members ?? [])]
  const has = (k) => members.some((m) => m.key === k)
  for (const u of bucket.owners) {
    const { key } = await personKeysOf(u)
    if (!has(key)) members.push({ key, userId: u, name: users.find((x) => x.id === u)?.name ?? '' })
  }
  for (const k of keys) if (!has(k)) members.push({ key: k, name: people.find((p) => p.key === k)?.name ?? '' })
  if (!members.some((m) => !m.userId)) return null
  await db.buckets.update(bucketId, { shared: { secret: null, past: [], shares: {}, ...bucket.shared, members } })
  syncSoon()
  return null
}

// --- Channels ------------------------------------------------------------------------

/** What `user` (keys `mine`) tells `theirKey`: their name and, per bucket of theirs `theirKey` is in, its offer. */
async function mySection(user, mine, theirKey) {
  const buckets = (await db.buckets.toArray())
    .filter((b) => !b.gone && b.owners?.includes(user.id) && b.shared?.members.some((m) => m.key === theirKey))
    .sort((a, b) => (a.id < b.id ? -1 : 1))
  const out = {}
  for (const b of buckets) {
    out[b.id] = { name: b.name, members: b.shared.members.map(({ key, name }) => ({ key, name })), share: await shareOf(b.id, user.id) }
  }
  return { name: user.name, buckets: out }
}

/** Takes in what `theirKey` tells `user`: buckets they share with them (new ones only from people `user` whitelisted). */
async function takeIn(user, mine, theirKey, theirs, whitelisted, locals) {
  for (const [id, offer] of Object.entries(theirs.buckets ?? {})) {
    const keys = new Set((offer.members ?? []).map((m) => m.key))
    if (!keys.has(mine.key) || !keys.has(theirKey) || !offer.share) continue
    await db.transaction('rw', db.buckets, async () => {
      const b = await db.buckets.get(id)
      if (b?.gone) return
      if (!b ? !whitelisted : !whitelisted && !b.shared?.members.some((m) => m.key === theirKey)) return
      const members = (b?.shared?.members ?? []).map((m) => ({ ...m }))
      for (const m of offer.members) {
        let had = members.find((x) => x.key === m.key)
        if (!had) members.push(had = { key: m.key, name: m.name ?? '' })
        if (locals.has(m.key)) had.userId = locals.get(m.key)
        if (m.key === theirKey && theirs.name) had.name = theirs.name
      }
      const shares = { ...b?.shared?.shares, [theirKey]: offer.share }
      if (!b) {
        await db.buckets.add({ id, name: offer.name, currencies: [], owners: [user.id], shared: { members, shares, secret: null, past: [] }, updatedAt: '' })
        return
      }
      const shared = { secret: null, past: [], ...b.shared, members, shares }
      const owners = b.owners.includes(user.id) ? b.owners : [...b.owners, user.id]
      if (JSON.stringify(shared) !== JSON.stringify(b.shared) || owners !== b.owners) await db.buckets.update(id, { shared, owners })
    })
  }
}

/** `user`'s channel with `theirKey`: theirs taken in, theirs put up if it changed. */
async function syncChannel(user, mine, theirKey, whitelisted, locals) {
  const secret = await channelSecret(mine, theirKey)
  const keys = await keysOf(secret)
  const st = blobState(keys.id)
  const got = await fetchBlob(keys, CHANNEL_APP, st.version ?? '')
  const data = got.data === undefined ? st.data ?? null : got.data
  setBlobState(keys.id, { version: got.version, data })
  const theirs = data?.from?.[theirKey]
  if (theirs) await takeIn(user, mine, theirKey, theirs, whitelisted, locals)
  const section = await mySection(user, mine, theirKey)
  const had = data?.from?.[mine.key]
  if (JSON.stringify(had) === JSON.stringify(section) || (!had && !Object.keys(section.buckets).length)) return
  const next = { app: CHANNEL_APP, version: 1, from: { ...data?.from, [mine.key]: section } }
  try {
    setBlobState(keys.id, { version: await putBlob(secret, next, got.version ?? ''), data: next })
  } catch (e) {
    if (e.status !== 409) throw e
    setBlobState(keys.id, {}) // they put theirs up in between: the next run takes it in, then puts this up
  }
}

/** Every user's channels: with their people, and with whoever else is in a bucket of theirs. */
async function syncChannels(errors) {
  const locals = await localKeys()
  for (const user of await db.users.toArray()) {
    const mine = await personKeysOf(user.id)
    const people = await db.people.where('userId').equals(user.id).toArray()
    const whitelist = new Set(people.map((p) => p.key))
    const others = new Set(whitelist)
    for (const b of await db.buckets.toArray()) {
      if (b.gone || !b.owners?.includes(user.id) || !b.shared) continue
      for (const m of b.shared.members) others.add(m.key)
    }
    for (const k of others) {
      if (locals.has(k)) continue
      await syncChannel(user, mine, k, whitelist.has(k), locals)
        .catch((e) => errors.push(`${people.find((p) => p.key === k)?.name ?? t('someone')}: ${t(e.message)}`))
    }
  }
}

// --- Buckets' blobs ------------------------------------------------------------------

/** The bucket's secret now: the hash of its people's shares, null while someone's hasn't come yet. */
async function bucketSecret(bucket) {
  const parts = []
  for (const m of bucket.shared.members) {
    const share = m.userId ? await shareOf(bucket.id, m.userId) : bucket.shared.shares?.[m.key]
    if (!share) return null
    parts.push([m.key, share])
  }
  parts.sort((a, b) => (a[0] < b[0] ? -1 : 1))
  return hashSecret(`${BUCKET_APP} ${bucket.id}\n${JSON.stringify(parts)}`)
}

/** An entry with its people (by, to, among) mapped by `f`: user ids to keys going up, keys to ours coming down. */
const mapPeople = (e, f) => ({
  ...e,
  ...(e.by != null && { by: f(e.by) }), ...(e.to != null && { to: f(e.to) }), ...(e.among && { among: e.among.map(f) }),
})

/** What goes up: the bucket and its history, people by key, without what's only this side's. */
async function wireOf(bucket, keyOfUser) {
  const entries = await db.money.where('[bucketId+datetime]').between([bucket.id, Dexie.minKey], [bucket.id, Dexie.maxKey]).toArray()
  return {
    app: BUCKET_APP, version: 2,
    bucket: { id: bucket.id, name: bucket.name, currencies: bucket.currencies, updatedAt: bucket.updatedAt },
    money: entries.map(({ product, transfer, ...e }) => mapPeople({
      ...e,
      ...(product && { product: { label: product.label, amount: product.amount, unit: product.unit } }),
      ...(transfer && { transfer: { id: transfer.id } }),
    }, (id) => keyOfUser.get(id) ?? id)),
  }
}

/** Another side's into this one: new entries added, the newer name and currencies kept. */
async function mergeIn(bucketId, data, locals) {
  await db.transaction('rw', db.buckets, db.money, async () => {
    const bucket = await db.buckets.get(bucketId)
    if (!bucket || bucket.gone) return
    const b = data.bucket
    if (b?.updatedAt && b.updatedAt > (bucket.updatedAt ?? '')) await db.buckets.update(bucketId, { name: b.name, currencies: b.currencies, updatedAt: b.updatedAt })
    const have = new Set((await db.money.where('[bucketId+datetime]').between([bucketId, Dexie.minKey], [bucketId, Dexie.maxKey]).primaryKeys()))
    const add = (data.money ?? []).filter((e) => !have.has(e.id)).map((e) => ({ ...mapPeople(e, (k) => locals.get(k) ?? k), bucketId }))
    if (add.length) await db.money.bulkAdd(add)
  })
}

/** Has everyone in it asked for the bucket to be deleted? Then it's gone here (kept, marked, so it can't come back). */
async function deleteIfAgreed(bucketId) {
  const bucket = await db.buckets.get(bucketId)
  if (!bucket || bucket.gone) return
  const asks = deleteAsks(await entriesOf(bucketId))
  if (!asks.size || !memberIds(bucket).every((id) => asks.has(id))) return
  await db.transaction('rw', db.buckets, db.money, async () => {
    await db.money.where('[bucketId+datetime]').between([bucketId, Dexie.minKey], [bucketId, Dexie.maxKey]).delete()
    await db.buckets.update(bucketId, { gone: true, shared: null, currencies: [], name: '' })
  })
}

async function syncBucket(id, locals) {
  let bucket = await db.buckets.get(id)
  if (!bucket?.shared || bucket.gone) return
  const secret = await bucketSecret(bucket)
  if (!secret) return // someone's share hasn't come yet
  if (secret !== bucket.shared.secret) {
    await db.buckets.where('id').equals(id).modify((b) => {
      if (b.shared.secret && b.shared.secret !== secret) b.shared.past = [...(b.shared.past ?? []), b.shared.secret]
      b.shared.secret = secret
    })
    bucket = await db.buckets.get(id)
  }
  // Older blobs (before someone joined): whatever was written there since.
  for (const old of bucket.shared.past ?? []) {
    const keys = await keysOf(old)
    const st = blobState(keys.id)
    const { data, version } = await fetchBlob(keys, BUCKET_APP, st.version ?? '')
    if (data) await mergeIn(id, data, locals)
    if (data !== undefined) setBlobState(keys.id, { version, ids: (data?.money ?? []).map((e) => e.id) })
  }
  const keys = await keysOf(secret)
  const keyOfUser = new Map([...locals].map(([k, u]) => [u, k]))
  for (let tries = 0; tries < 3; tries++) {
    const st = blobState(keys.id)
    const { data, version } = await fetchBlob(keys, BUCKET_APP, st.version ?? '')
    let known = st
    if (data !== undefined) {
      if (data) await mergeIn(id, data, locals)
      known = { version, ids: (data?.money ?? []).map((e) => e.id), updatedAt: data?.bucket?.updatedAt ?? '' }
      setBlobState(keys.id, known)
    }
    const local = await wireOf(await db.buckets.get(id), keyOfUser)
    const ids = new Set(known.ids ?? [])
    const behind = local.money.some((e) => !ids.has(e.id)) || (local.bucket.updatedAt ?? '') > (known.updatedAt ?? '') || !version
    if (!behind) break
    try {
      const next = await putBlob(secret, local, version ?? '')
      setBlobState(keys.id, { version: next, ids: local.money.map((e) => e.id), updatedAt: local.bucket.updatedAt ?? '' })
      break
    } catch (e) {
      if (e.status !== 409) throw e // another side put theirs up in between: merge again
      setBlobState(keys.id, { ...known, version: undefined })
    }
  }
  await deleteIfAgreed(id)
}

/** Has anyone else (another device, another person) had a chance to see this entry? */
export async function seen(entry) {
  if (await inBackup(entry.id)) return true
  const b = await db.buckets.get(entry.bucketId)
  for (const s of [b?.shared?.secret, ...(b?.shared?.past ?? [])].filter(Boolean)) {
    if ((blobState((await keysOf(s)).id).ids ?? []).includes(entry.id)) return true
  }
  return false
}

// --- Running it ----------------------------------------------------------------------

let running = null, again = false
/** Syncs the channels, then every shared bucket here (one run at a time). The errors, as texts. */
export function syncShared() {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    const errors = []
    do {
      again = false
      if (!getState()?.secret) break
      const hasShared = (await db.buckets.toArray()).some((b) => b.shared && !b.gone)
      if (!hasShared && !(await db.people.count())) break
      await syncChannels(errors)
      const locals = await localKeys()
      for (const b of await db.buckets.toArray()) {
        if (b.shared && !b.gone) await syncBucket(b.id, locals).catch((e) => errors.push(`${b.name}: ${t(e.message)}`))
      }
    } while (again)
    return errors
  })().finally(() => { running = null })
  return running
}

// A change goes out shortly after (several in a row: once).
let timer = null
export function syncSoon() {
  clearTimeout(timer)
  timer = setTimeout(() => syncShared().catch(() => {}), 800)
}

/** Whether a bucket is shared with someone not of this app. */
export const isShared = (bucket) => !!bucket?.shared?.members?.some((m) => !m.userId)

/** Whether a shared bucket is waiting for someone's share (its secret can't be made yet). */
export async function waiting(bucket) {
  return !!bucket?.shared && !(await bucketSecret(bucket))
}
