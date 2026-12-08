// The money tracker (design.md, Homescreen: money; Bucket screen): buckets of money in any currencies the user names,
// owned by one or more of the app's users, and their history. See docs/execution/2026-12-08-money.md.
//
// A bucket's balance in a currency is the sum of its history's amounts in it. History is only ever added to: + or −
// (an amount in, or out, maybe of a food bought), a move (out of one bucket, into another, maybe another currency), or
// the cancelling of one of those (its amounts reversed). An entry nobody else can have seen yet (not in the backup, not
// sent to a shared bucket's other side) is deleted instead.
//
// Shared buckets: synced with other people too, each under a secret of its own, derived from the backup's (HKDF), so
// holding it opens that bucket and nothing else. Its blob on the backup server (a key this backup registers) holds the
// bucket's name, currencies and history, and nothing about other buckets: a move's other side and a food's id stay
// here. Each side merges the other's history in (entries are kept by id; the newer name and currencies win) and puts
// the union back (compare-and-swap on the blob's version).

import Dexie from 'dexie'
import { db, getCurrentUser } from './db'
import { decrypt, encrypt, keysOf, request as signedRequest } from './backup-crypto'
import { derivedSecret, inBackup, sponsorKey } from './backup'
import { getLang, t } from './i18n'

const request = (method, path, opts) => signedRequest('', method, path, opts)

// --- Amounts ---------------------------------------------------------------------

/**
 * A typed amount as a number, NaN if it isn't one. Both separators: the last is the decimal one. One kind: repeated,
 * or once with exactly three digits after it (and not after a lone 0), it groups thousands ("1.500", "1,500": 1500,
 * in either language: money rarely has three decimals); else it's the decimal one ("18.5", "18,5", "0.125").
 */
export function parseAmount(text) {
  let s = String(text ?? '').replace(/\s/g, '')
  if (!s) return NaN
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',')
  if (dot >= 0 && comma >= 0) {
    const dec = dot > comma ? '.' : ','
    s = s.split(dec === '.' ? ',' : '.').join('').replace(dec, '.')
  } else if (dot >= 0 || comma >= 0) {
    const parts = s.split(dot >= 0 ? '.' : ',')
    const thousands = parts.length > 2 || (parts[1].length === 3 && /^[+-]?[1-9]\d{0,2}$/.test(parts[0]))
    s = thousands ? parts.join('') : parts.join('.')
  }
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN
}

/** "1.500,5" (Spanish) or "1,500.5": up to two decimals. */
export const money = (x) => new Intl.NumberFormat(getLang() === 'es' ? 'es-AR' : 'en-US', { maximumFractionDigits: 2 }).format(x)
/** "+1.500 ARS", "−20 USD". */
export const signedMoney = (amount, currency) => `${amount < 0 ? '−' : '+'}${money(Math.abs(amount))} ${currency}`

/** "ars, usd , ARS" -> ["ARS", "USD"]: currency codes, upper case, each once. */
export const currencyList = (text) => [...new Set(String(text).split(/[\s,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))]

// --- Buckets ---------------------------------------------------------------------

/** Per currency, the sum of the entries' amounts. */
export function balances(entries) {
  const out = {}
  for (const e of entries) out[e.currency] = (out[e.currency] ?? 0) + e.amount
  for (const [c, v] of Object.entries(out)) if (Math.abs(v) < 1e-9) out[c] = 0
  return out
}

/** The bucket's balances to show: its currencies, then any other it holds something in. [[currency, amount]]. */
export const shownBalances = (bucket, entries) => {
  const b = balances(entries)
  return [...new Set([...(bucket.currencies ?? []), ...Object.keys(b).filter((c) => b[c])])].map((c) => [c, b[c] ?? 0])
}

const entriesOf = (bucketId) => db.money.where('[bucketId+datetime]').between([bucketId, Dexie.minKey], [bucketId, Dexie.maxKey]).toArray()

/** The user's buckets, the last used first: [{bucket, entries, lastUsed}]. */
export async function loadBuckets(userId) {
  const buckets = (await db.buckets.toArray()).filter((b) => b.owners?.includes(userId))
  const out = await Promise.all(buckets.map(async (bucket) => {
    const entries = await entriesOf(bucket.id)
    // Last used: its newest entry's time or when it was made (ids sort by creation).
    const lastUsed = entries.reduce((m, e) => (e.datetime > m ? e.datetime : m), bucket.updatedAt ?? '')
    return { bucket, entries, lastUsed }
  }))
  return out.sort((a, b) => (a.lastUsed < b.lastUsed ? 1 : -1))
}

/** A bucket and its history, newest first, each entry with what cancelled it (`cancelledBy`). */
export async function loadBucket(id) {
  const bucket = await db.buckets.get(id)
  if (!bucket) return null
  const entries = await entriesOf(id)
  const cancelled = new Map(entries.filter((e) => e.cancels).map((e) => [e.cancels, e]))
  const history = entries.map((e) => ({ ...e, cancelledBy: cancelled.get(e.id) ?? null }))
    .sort((a, b) => (a.datetime < b.datetime ? 1 : a.datetime > b.datetime ? -1 : a.id < b.id ? 1 : -1))
  return { bucket, entries, history }
}

/** The editor's form for a bucket (null: a new one, owned by `userId`). */
export const bucketForm = (bucket, userId) => ({
  name: bucket?.name ?? '',
  currencies: (bucket?.currencies ?? []).join(', '),
  owners: bucket?.owners ?? [userId],
})

/** Saves a bucket: {alert} if it can't; else {id}. */
export async function saveBucket(bucket, form) {
  const name = form.name.trim()
  if (!name) return { alert: t('Name the bucket.') }
  if (!form.owners.length) return { alert: t('A bucket needs at least one owner.') }
  const rec = { name, currencies: currencyList(form.currencies), owners: form.owners, updatedAt: new Date().toISOString() }
  if (bucket?.id) {
    await db.buckets.update(bucket.id, rec)
    syncSoon(bucket.id)
    return { id: bucket.id }
  }
  return { id: await db.buckets.add({ ...rec, shared: null }) }
}

/** Deletes a bucket here and its history, once confirmed (a shared one stays with the others). Whether it did. */
export async function removeBucket(bucket) {
  const q = bucket.shared
    ? t('Delete “{name}” here? The others it is shared with keep it.', { name: bucket.name })
    : t('Delete “{name}” and its history?', { name: bucket.name })
  if (!confirm(q)) return false
  await db.transaction('rw', db.buckets, db.money, async () => {
    await db.money.where('[bucketId+datetime]').between([bucket.id, Dexie.minKey], [bucket.id, Dexie.maxKey]).delete()
    await db.buckets.delete(bucket.id)
  })
  localStorage.removeItem(stateKey(bucket.id))
  return true
}

// --- History ---------------------------------------------------------------------

const who = async () => (await getCurrentUser())?.name ?? ''

/**
 * + or −: `form` {bucketId, sign (1 | -1), amount (text), currency, datetime (local input), note, product
 * ({itemId, label, amount (text), unit}) | null}. {alert} if it can't.
 */
export async function addEntry(form) {
  const amount = parseAmount(form.amount)
  if (!form.bucketId) return { alert: t('Pick a bucket.') }
  if (!(amount > 0)) return { alert: t('The amount must be a number above 0.') }
  const currency = currencyList(form.currency)[0]
  if (!currency) return { alert: t('Name the currency (ARS, USD…).') }
  let product = null
  if (form.product?.label) {
    const q = parseAmount(form.product.amount)
    if (form.product.amount.trim() && !(q > 0)) return { alert: t('The quantity bought must be a number above 0.') }
    product = { itemId: form.product.itemId ?? null, label: form.product.label, amount: q > 0 ? q : null, unit: form.product.unit.trim() }
  }
  await db.money.add({
    bucketId: form.bucketId, datetime: new Date(form.datetime).toISOString(), currency, amount: form.sign * amount,
    note: form.note.trim(), by: await who(), product,
  })
  syncSoon(form.bucketId)
  return null
}

/**
 * A move: `form` {from, to (bucket ids), outAmount, outCurrency, inAmount, inCurrency (texts), datetime, note}. Out of
 * one, into the other; each side an entry, tied by a transfer id. {alert} if it can't.
 */
export async function addTransfer(form) {
  if (!form.from || !form.to) return { alert: t('Pick both buckets.') }
  if (form.from === form.to) return { alert: t('Pick two different buckets.') }
  const out = parseAmount(form.outAmount), inn = parseAmount(form.inAmount)
  const outCurrency = currencyList(form.outCurrency)[0], inCurrency = currencyList(form.inCurrency)[0]
  if (!(out > 0) || !(inn > 0)) return { alert: t('The amounts must be numbers above 0.') }
  if (!outCurrency || !inCurrency) return { alert: t('Name the currency (ARS, USD…).') }
  const [a, b] = await db.buckets.bulkGet([form.from, form.to])
  const base = { datetime: new Date(form.datetime).toISOString(), note: form.note.trim(), by: await who() }
  const id = crypto.randomUUID()
  await db.money.bulkAdd([
    { ...base, bucketId: a.id, currency: outCurrency, amount: -out, transfer: { id, counterpart: b.name } },
    { ...base, bucketId: b.id, currency: inCurrency, amount: inn, transfer: { id, counterpart: a.name } },
  ])
  syncSoon(a.id)
  syncSoon(b.id)
  return null
}

/** Whether anyone else may have the entry: it reached the backup or a shared bucket's other side. */
async function seen(entry) {
  return (await inBackup(entry.id)) || channelState(entry.bucketId).ids?.includes(entry.id)
}

/**
 * Cancels an entry (a move: both sides), once confirmed: one nobody else can have seen yet is deleted; else an entry
 * reversing it is added, and both stay in the history. Whether it did.
 */
export async function cancelEntry(entry) {
  if (!confirm(t('Cancel this entry?'))) return false
  const sides = entry.transfer ? (await db.money.toArray()).filter((e) => e.transfer?.id === entry.transfer.id && !e.cancels) : [entry]
  const by = await who()
  for (const e of sides) {
    if (await seen(e)) {
      await db.money.add({
        bucketId: e.bucketId, datetime: new Date().toISOString(), currency: e.currency, amount: -e.amount,
        note: '', by, cancels: e.id, ...(e.transfer && { transfer: { id: e.transfer.id, counterpart: e.transfer.counterpart } }),
      })
    } else await db.money.delete(e.id)
    syncSoon(e.bucketId)
  }
  return true
}

/** "per kg: 20.000 ARS": what a food bought cost per unit (a − entry linked to a food, with the quantity). */
export function unitPrice(entry) {
  const p = entry.product
  if (!p?.amount) return null
  return { per: p.unit || t('unit'), price: Math.abs(entry.amount) / p.amount, currency: entry.currency }
}

// --- Sharing ---------------------------------------------------------------------
// The other side's link: the app's address with the bucket's secret (as the backup's).

const CHANNEL = 'shit-tracker-bucket'
export const joinLink = (secret) => `${location.origin}${location.pathname}#/money-join?secret=${secret}`

/** Shares a bucket: its secret (from the backup's), its key registered, its history put up. */
export async function shareBucket(bucket) {
  const secret = bucket.shared?.secret ?? await derivedSecret(`bucket ${bucket.id}`)
  if (!secret) throw new Error('Set up the backup first: sharing goes through it.')
  await sponsorKey(secret)
  await db.buckets.update(bucket.id, { shared: { secret } })
  await syncBucket({ ...bucket, shared: { secret } })
  return secret
}

/** What goes up: the bucket and its history, without what's only this side's. */
async function channelOf(bucketId) {
  const bucket = await db.buckets.get(bucketId)
  const entries = await entriesOf(bucketId)
  return {
    app: CHANNEL, version: 1,
    bucket: { id: bucket.id, name: bucket.name, currencies: bucket.currencies, updatedAt: bucket.updatedAt },
    money: entries.map(({ product, transfer, ...e }) => ({
      ...e,
      ...(product && { product: { label: product.label, amount: product.amount, unit: product.unit } }),
      ...(transfer && { transfer: { id: transfer.id } }),
    })),
  }
}

// Per bucket, on this device: the blob's version as last seen, and the entries' ids in it.
const stateKey = (bucketId) => `money-sync:${bucketId}`
function channelState(bucketId) {
  try {
    return JSON.parse(localStorage.getItem(stateKey(bucketId))) ?? {}
  } catch {
    return {}
  }
}
const setChannelState = (bucketId, s) => localStorage.setItem(stateKey(bucketId), JSON.stringify(s))

/** The blob under a bucket's secret: {data, version}, or null if nothing's there. */
async function fetchChannel(keys, prev = '') {
  try {
    const res = await request('GET', `/backup/${keys.id}`, { keys, prev })
    const version = res.headers.get('X-Version')
    if (res.status === 204) return { data: null, version }
    const data = JSON.parse(await decrypt(keys.aesKey, new Uint8Array(await res.arrayBuffer())))
    if (data.app !== CHANNEL) throw new Error("That isn't a shared bucket.")
    return { data, version }
  } catch (e) {
    if (e.status === 404 && e.json?.error?.startsWith('Nothing')) return { data: null, version: '' }
    throw e
  }
}

/** The other side's into this one: new entries added, the newer name and currencies kept. */
async function mergeIn(bucketId, data) {
  await db.transaction('rw', db.buckets, db.money, async () => {
    const bucket = await db.buckets.get(bucketId)
    if (!bucket) return
    const b = data.bucket
    if (b?.updatedAt && b.updatedAt > (bucket.updatedAt ?? '')) await db.buckets.update(bucketId, { name: b.name, currencies: b.currencies, updatedAt: b.updatedAt })
    const have = new Set((await entriesOf(bucketId)).map((e) => e.id))
    const add = (data.money ?? []).filter((e) => !have.has(e.id)).map((e) => ({ ...e, bucketId }))
    if (add.length) await db.money.bulkAdd(add)
  })
}

const running = new Map()
/** Syncs one shared bucket with its other sides (one run at a time per bucket). */
export function syncBucket(bucket) {
  if (!bucket?.shared?.secret) return Promise.resolve()
  if (!running.has(bucket.id)) {
    running.set(bucket.id, runSync(bucket).finally(() => running.delete(bucket.id)))
  }
  return running.get(bucket.id)
}

async function runSync(bucket) {
  const keys = await keysOf(bucket.shared.secret)
  for (let tries = 0; tries < 3; tries++) {
    const st = channelState(bucket.id)
    const { data, version } = await fetchChannel(keys, st.version ?? '')
    let known = st
    if (data) {
      await mergeIn(bucket.id, data)
      known = { version, ids: data.money.map((e) => e.id), updatedAt: data.bucket?.updatedAt ?? '' }
      setChannelState(bucket.id, known)
    }
    const local = await channelOf(bucket.id)
    const ids = new Set(known.ids ?? [])
    const behind = local.money.some((e) => !ids.has(e.id)) || (local.bucket.updatedAt ?? '') > (known.updatedAt ?? '') || !version
    if (!behind) return
    try {
      const res = await request('PUT', `/backup/${keys.id}`, { keys, body: await encrypt(keys.aesKey, JSON.stringify(local)), prev: version ?? '' })
      const { version: next } = await res.json()
      setChannelState(bucket.id, { version: next, ids: local.money.map((e) => e.id), updatedAt: local.bucket.updatedAt ?? '' })
      return
    } catch (e) {
      if (e.status !== 409) throw e // another side put theirs up in between: merge again
      setChannelState(bucket.id, { ...known, version: undefined })
    }
  }
}

// A change to a shared bucket goes out shortly after (several in a row: once).
const timers = new Map()
function syncSoon(bucketId) {
  clearTimeout(timers.get(bucketId))
  timers.set(bucketId, setTimeout(async () => {
    timers.delete(bucketId)
    const bucket = await db.buckets.get(bucketId)
    syncBucket(bucket).catch(() => {})
  }, 800))
}

/** Syncs every shared bucket here; the errors, by bucket name. */
export async function syncShared() {
  const errors = []
  for (const b of await db.buckets.toArray()) {
    if (b.shared?.secret) await syncBucket(b).catch((e) => errors.push(`${b.name}: ${t(e.message)}`))
  }
  return errors
}

/** A shared bucket by its secret, to join: {bucket, count} (its name and history's size), or an Error's message. */
export async function peekShared(secret) {
  const { data } = await fetchChannel(await keysOf(secret))
  if (!data) throw new Error('Nothing has been shared with this secret yet.')
  return { bucket: data.bucket, count: data.money.length }
}

/** Joins a shared bucket: it becomes the current user's here, with its history. Its id. */
export async function joinShared(secret) {
  const keys = await keysOf(secret)
  const { data, version } = await fetchChannel(keys)
  if (!data) throw new Error('Nothing has been shared with this secret yet.')
  const user = await getCurrentUser()
  const b = data.bucket
  const here = await db.buckets.get(b.id)
  if (here) {
    if (!here.owners.includes(user.id)) await db.buckets.update(b.id, { owners: [...here.owners, user.id], shared: { secret } })
  } else {
    await db.buckets.add({ id: b.id, name: b.name, currencies: b.currencies ?? [], owners: [user.id], shared: { secret }, updatedAt: b.updatedAt ?? '' })
  }
  await mergeIn(b.id, data)
  setChannelState(b.id, { version, ids: data.money.map((e) => e.id), updatedAt: b.updatedAt ?? '' })
  return b.id
}
