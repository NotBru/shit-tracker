// Encrypted backup to the server (backup/server.mjs), synced between the devices that share its secret; keys,
// encryption and requests in backup-crypto.js.
//
// One random secret per backup, kept on the device (localStorage, outside the database, so imports and restores
// don't touch it) and moved to other devices as a QR link or text. The server only ever sees the public key and
// ciphertext.
//
// Sync: the database keeps the backup as this device last synced it (the base, table `sync`), with the server's
// version of it. This device's changes are its data minus the base. If the server's version is still the base's,
// they're uploaded; if not, the backup's changes since the base are merged in first (sync.js). Uploads are
// compare-and-swap on the version: another device's upload in between means merging again.
//
// Temp notes' pictures aren't in the backup's data (they'd outgrow it): each is a file of its own on the server,
// encrypted under the same secret, uploaded before the notes that name them and fetched after (Files, below).
//
// A merge conflict also sends the server a copy of what was merged (this device's base, its data, the backup it got),
// for debugging; the server keeps the newest 2 (Conflict copies, below).
import { upgradeTables } from './upgrade'
import { db, dropUnusedFiles, exportAll, FORMAT, FORMAT_BEFORE_MONEY, importAll, makeId, onDataChange, quietly, readImport, revive, TABLES } from './db'
import { decrypt, decryptFile, deriveSecret, encrypt, encryptFile, keysOf, newSecret, personKeys, request as signedRequest, SECRET_RE } from './backup-crypto'
import { changes, merge } from './sync'

const STORE = 'backup'
const request = (method, path, opts) => signedRequest('', method, path, opts)

// --- State on this device ---------------------------------------------------
// { secret, at (last sync or check that reached the backup), syncing, pending (changes here not in the backup yet),
//   unreachable (the server didn't answer twice in a row),
//   conflicts (how many rows wait for the user), error }

const listeners = new Set()
export function getState() {
  try {
    return JSON.parse(localStorage.getItem(STORE)) ?? null
  } catch {
    return null
  }
}
function setState(s) {
  if (s) localStorage.setItem(STORE, JSON.stringify(s))
  else localStorage.removeItem(STORE)
  for (const f of listeners) f(s)
}
const patchState = (p) => getState() && setState({ ...getState(), ...p })
export function onState(f) {
  listeners.add(f)
  return () => listeners.delete(f)
}
export async function forget() {
  await db.sync.clear()
  setState(null)
}

/** off | conflict | syncing | error | unreachable | waiting | synced: what the homescreen's sync icon shows. */
export function status(s) {
  if (!s) return 'off'
  if (s.conflicts) return 'conflict'
  if (s.syncing) return 'syncing'
  if (s.error) return 'error'
  if (s.unreachable) return 'unreachable'
  if (s.pending || !s.at) return 'waiting'
  return 'synced'
}

// The "Merge conflict" label beside the icon; once hidden, only the colour tells.
const LABEL = 'backup-conflict-label'
export const conflictLabelShown = () => localStorage.getItem(LABEL) !== 'hidden'
export function showConflictLabel(on) {
  if (on) localStorage.removeItem(LABEL)
  else localStorage.setItem(LABEL, 'hidden')
  for (const f of listeners) f(getState())
}

// --- Secret -------------------------------------------------------------------

/** The link a phone's camera opens straight into the restore screen. The hash never reaches the server. */
export const backupLink = (secret) => `${location.origin}${location.pathname}#/backup?secret=${secret}`

/** A pasted or scanned secret, bare or inside the link; null if it isn't one. */
export function parseSecret(text) {
  const s = text.trim().match(/(?:secret=)?([A-Za-z0-9_-]{43})$/)?.[1]
  return s && SECRET_RE.test(s) ? s : null
}

// --- The backup and its base --------------------------------------------------

/** The backup on the server: { text, version, updated }, or null if nothing was backed up under the key yet. */
async function download(keys) {
  try {
    const res = await request('GET', `/backup/${keys.id}`, { keys })
    const text = await decrypt(keys.aesKey, new Uint8Array(await res.arrayBuffer()))
    return { text, version: res.headers.get('X-Version'), updated: res.headers.get('X-Updated') }
  } catch (e) {
    if (e.status === 404 && e.json?.error?.startsWith('Nothing')) return null
    throw e
  }
}

const formatOf = (text) => JSON.parse(text).version ?? 1
// An export's tables in export form (JSON: NaN as null), brought up to this app's format.
const exported = (tables) => JSON.parse(JSON.stringify(tables, (_, v) => (typeof v === 'number' && Number.isNaN(v) ? null : v)))
// v10 and v11 differ only in the money tables (db.js FORMAT_BEFORE_MONEY).
// Rows another device wrote before a change of a field's meaning come up to date too (upgrade.js).
const tablesOf = (text) => (formatOf(text) >= FORMAT_BEFORE_MONEY ? upgradeTables(JSON.parse(text).tables) : exported(readImport(text)))
const localTables = async () => JSON.parse(await exportAll()).tables

const getBase = () => db.sync.get('base')
const setBase = (version, text) => db.sync.put({ key: 'base', version, text })

/** How many rows here differ from the base (all of them before the first sync). */
async function pendingChanges() {
  const base = await getBase()
  return base ? changes(tablesOf(base.text), await localTables()) : Infinity
}

// --- For the money tracker's shared buckets (money.js) ---------------------------

/** Whether a row (by id) is in the backup as last synced: once it is, other devices may have it. */
export async function inBackup(id) {
  return !!(await getBase())?.text?.includes(JSON.stringify(id))
}

/** A secret for `info` derived from this device's backup secret (deriveSecret); null without a backup. */
export async function derivedSecret(info) {
  const s = getState()
  return s?.secret ? deriveSecret(s.secret, info) : null
}

const personCache = new Map()
/**
 * A user's key pair for sharing (backup-crypto.js personKeys), from the backup's secret: { key, privateKey }; null
 * without a backup. The same on every device of the backup; another secret (a key change) makes another.
 */
export async function personKeysOf(userId) {
  const s = getState()
  if (!s?.secret) return null
  const k = `${s.secret}|${userId}`
  if (!personCache.has(k)) personCache.set(k, deriveSecret(s.secret, `person ${userId}`).then(personKeys))
  return personCache.get(k)
}

/** Has the server take another secret's key, this backup's key vouching for it (server.mjs, sponsored keys). */
export async function sponsorKey(secret) {
  const s = getState()
  if (!s?.secret) throw new Error('Set up the backup first: sharing goes through it.')
  const [mine, keys] = await Promise.all([keysOf(s.secret), keysOf(secret)])
  const body = new TextEncoder().encode(JSON.stringify({ key: keys.id, sponsor: mine.id }))
  await request('POST', '/backup/keys', { keys, newKeys: mine, body })
}

// --- Sync -----------------------------------------------------------------------

/** Starts backing up this device under a new secret; the invite code lets the server take the new key. */
export async function start(invite) {
  const secret = newSecret()
  const keys = await keysOf(secret)
  const body = new TextEncoder().encode(JSON.stringify({ invite: invite.trim(), key: keys.id }))
  await request('POST', '/backup/keys', { keys, body })
  await db.sync.clear()
  setState({ secret })
  await sync()
}

/**
 * The backup's changes since the base, into this device's data, in one transaction (so nothing edited meanwhile is
 * lost); the backup becomes the base. Rows changed on both sides stay this device's and are returned as conflicts,
 * with a copy of the merge's three sides (null without conflicts).
 */
function mergeIn(base, cloud) {
  const [b, c] = [tablesOf(base.text), tablesOf(cloud.text)]
  return quietly(() => db.transaction('rw', [...TABLES, 'sync'].map((t) => db[t]), async () => {
    const local = await localTables()
    const { writes, conflicts } = merge(b, local, c)
    for (const w of writes) await (w.row ? db[w.t].put(revive(w.row)) : db[w.t].delete(w.key))
    await setBase(cloud.version, cloud.text)
    if (!conflicts.length) return null
    await db.sync.put({ key: 'conflicts', list: conflicts })
    return {
      app: 'shit-tracker-conflict', at: new Date().toISOString(), device: navigator.userAgent, conflicts,
      base: { version: base.version, tables: b }, local: { tables: local }, cloud: { version: cloud.version, tables: c },
    }
  }))
}

/** One round: merge in what changed there, upload what changed here. False if another device uploaded meanwhile. */
async function syncRound(keys) {
  const cloud = await download(keys)
  let base = await getBase()
  if (cloud && formatOf(cloud.text) > FORMAT) throw new Error('The backup was made by a newer version of the app: reload the app to update it.')
  if (cloud && base && cloud.version !== base.version) {
    if (formatOf(cloud.text) < FORMAT_BEFORE_MONEY) {
      throw new Error('Another device backed up with an older version of the app: reload the app there to update it.')
    }
    const copy = await mergeIn(base, cloud)
    if (copy) {
      await sendConflictCopy(keys, copy)
      return true // the user picks; then it syncs again
    }
    base = cloud
  } else if (cloud && !base) {
    // First sync on this device: what's here and what's there, put together like an import's Merge.
    await quietly(() => importAll(cloud.text, { merge: true }))
    base = { version: cloud.version }
  } else if (!cloud) base = { version: '' } // nothing there (new, or lost on the server): this device's data goes up
  const text = await exportAll()
  if (base.text && !changes(tablesOf(base.text), JSON.parse(text).tables)) return true
  try {
    const res = await request('PUT', `/backup/${keys.id}`, { keys, body: await encrypt(keys.aesKey, text), prev: base.version })
    // What changed here since `text` was taken stays a change, against the new base.
    await setBase((await res.json()).version, text)
    return true
  } catch (e) {
    if (e.status === 409) return false
    throw e
  }
}

let running = null
let again = false
let marked = false // `pending` set since the last sync
/** Syncs; not while conflicts wait for the user. One at a time; asked meanwhile, once more. */
export function sync() {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    const s = getState()
    if (!s || s.conflicts) return
    patchState({ syncing: true })
    try {
      const keys = await keysOf(s.secret)
      await pushFiles(keys)
      for (let round = 1; !(await syncRound(keys)); round++) {
        if (round === 5) throw new Error('Other devices keep changing the backup. Try again in a moment.')
      }
      await pullFiles(keys)
      misses = 0
      patchState({ at: new Date().toISOString(), error: null, unreachable: false })
    } catch (e) {
      // Out of reach: not an error, the checks every 5 s retry (and say so after two misses). (Neither if the secret
      // changed meanwhile: the old one's errors are over.)
      if (e.offline) missed()
      else if (getState()?.secret === s.secret) patchState({ error: e.message })
      throw e
    } finally {
      marked = false
      const conflicts = (await db.sync.get('conflicts'))?.list.length ?? 0
      const pending = (await pendingChanges()) > 0
      patchState({ syncing: false, pending, conflicts })
      // Changed while it ran: once more (out of reach, the checks retry).
      if (pending && !conflicts && !getState()?.error && !getState()?.unreachable && misses === 0) again = true
    }
  })().finally(() => {
    running = null
    if (again) {
      again = false
      syncSoon(0)
    }
  })
  return running
}

/**
 * Whether the backup changed since this device's last sync: the server answers 204, without the backup, while its
 * version (a hash of it) is still the base's. (A server without that answers 200: the version still tells.)
 */
async function changedThere() {
  const s = getState()
  const base = await getBase()
  if (!s || !base?.version) return true
  const keys = await keysOf(s.secret)
  const res = await request('GET', `/backup/${keys.id}`, { keys, prev: base.version })
  return res.headers.get('X-Version') !== base.version
}

// Checks in a row that didn't reach the server: from the second, the icon says so (yellow).
let misses = 0
function missed() {
  if (++misses >= 2) patchState({ unreachable: true, syncing: false })
}

/**
 * The backup checked by its hash: a sync if it changed, or if changes here wait (unless a sync just failed: the
 * 15-minute one retries). `shown`: yellow until it's answered, and while out of reach until the next check (as the
 * app opens or comes back).
 */
async function check(shown) {
  const s = getState()
  if (!s || s.conflicts || running) return
  if (shown) patchState({ syncing: true })
  let changed
  try {
    changed = await changedThere()
  } catch (e) {
    if (e.offline) missed()
    else if (getState()?.syncing && !running) patchState({ syncing: false })
    return
  }
  misses = 0
  const now = getState()
  if (now?.unreachable) patchState({ unreachable: false })
  if (changed || (now?.pending && !now.error)) return sync().catch(() => {})
  if (now?.syncing && !running) patchState({ syncing: false, at: new Date().toISOString() })
  // Pictures still to fetch (after a restore, or one that failed): no sync needed for those.
  if ((await missingPictures()).length) pullFiles(await keysOf(now.secret)).catch(() => {})
}

let timer = null
/** Syncs once nothing has changed for `ms`. */
export function syncSoon(ms = 3000) {
  clearTimeout(timer)
  timer = setTimeout(() => sync().catch(() => {}), ms)
}

/**
 * Moves the backup to a new secret: this device's data, encrypted under it, once synced. The old secret stops working
 * everywhere (devices still on it are told so).
 */
export async function changeSecret() {
  // The backup's changes first: the move uploads this device's data.
  await sync()
  const s = getState()
  if (s.conflicts) throw new Error('Pick a side for each merge conflict first.')
  const base = await getBase()
  const keys = await keysOf(s.secret)
  const secret = newSecret()
  const newKeys = await keysOf(secret)
  const text = await exportAll()
  const res = await request('POST', `/backup/${keys.id}/${newKeys.id}`, {
    keys, newKeys, body: await encrypt(newKeys.aesKey, text), prev: base.version,
  }).catch((e) => {
    throw e.status === 409 ? new Error('Another device backed up just now: try again.') : e
  })
  await setBase((await res.json()).version, text)
  setState({ ...s, secret, at: new Date().toISOString(), error: null })
  // The server dropped the pictures with the old key: up again under the new one.
  await db.files.toCollection().modify({ uploaded: false })
  syncSoon(0)
}

/** Fetches the backup under a secret: { text, version, updated }. */
export async function fetchBackup(secret) {
  const backup = await download(await keysOf(secret))
  if (!backup) throw new Error('Nothing has been backed up with this secret yet.')
  return backup
}

/**
 * Replaces this device's data with the backup (changes here that weren't synced are lost), and syncs this device
 * under that secret from now on.
 */
export async function restore(secret, fetched) {
  const { text, version } = fetched ?? (await fetchBackup(secret))
  await quietly(() => importAll(text))
  await db.sync.clear()
  await setBase(version, text)
  setState({ ...(getState()?.secret === secret ? getState() : {}), secret, at: new Date().toISOString(), conflicts: 0, error: null })
  patchState({ pending: (await pendingChanges()) > 0 })
}

// --- Merge conflicts ------------------------------------------------------------

/** The rows changed differently on both sides: [{t, key, local, cloud}] (null: deleted on that side). */
export async function getConflicts() {
  return (await db.sync.get('conflicts'))?.list ?? []
}

/** Keeps this device's version of conflict `i` (side 'local'), or takes the backup's ('cloud'). */
export async function resolveConflict(i, side) {
  const left = await quietly(() => db.transaction('rw', [...TABLES, 'sync'].map((t) => db[t]), async () => {
    const list = await getConflicts()
    const [c] = list.splice(i, 1)
    if (side === 'cloud') await (c.cloud ? db[c.t].put(revive(c.cloud)) : db[c.t].delete(c.key))
    await (list.length ? db.sync.put({ key: 'conflicts', list }) : db.sync.delete('conflicts'))
    return list.length
  }))
  patchState({ conflicts: left })
  if (!left) syncSoon(0)
}

// --- Conflict copies ------------------------------------------------------------

/**
 * Uploads a merge conflict's copy (base, this device's data, the backup), encrypted like the backup, for debugging.
 * Best effort: a server without conflict copies, or one out of reach, doesn't stop the conflict being shown.
 */
async function sendConflictCopy(keys, copy) {
  try {
    const body = await encrypt(keys.aesKey, JSON.stringify(copy))
    await request('PUT', `/backup/${keys.id}/conflicts/${makeId()}`, { keys, body })
  } catch (e) {
    console.warn('Conflict copy not uploaded:', e)
  }
}

// --- Files (temp notes' pictures) --------------------------------------------------

// Pictures the server didn't have, this session: not asked for again until the app is reopened.
const unavailable = new Set()

/** Pictures that notes here name but this device doesn't have yet. */
async function missingPictures() {
  const have = new Set(await db.files.toCollection().primaryKeys())
  return [...new Set((await db.notes.toArray()).flatMap((n) => n.pictures ?? []))].filter((id) => !have.has(id) && !unavailable.has(id))
}

/** Uploads the pictures added here (before the notes naming them, so other devices find them). */
async function pushFiles(keys) {
  await dropUnusedFiles()
  for (const f of await db.files.filter((f) => !f.uploaded).toArray()) {
    const body = await encryptFile(keys.aesKey, f.id, new Uint8Array(await f.blob.arrayBuffer()))
    await request('PUT', `/backup/${keys.id}/files/${f.id}`, { keys, body })
    await db.files.update(f.id, { uploaded: true })
  }
}

let pulling = null
/** Fetches the pictures notes name that aren't here yet, and drops those no note uses. */
function pullFiles(keys) {
  pulling ??= (async () => {
    await dropUnusedFiles()
    for (const id of await missingPictures()) {
      try {
        const res = await request('GET', `/backup/${keys.id}/files/${id}`, { keys })
        const bytes = await decryptFile(keys.aesKey, id, new Uint8Array(await res.arrayBuffer()))
        await db.files.put({ id, blob: new Blob([bytes], { type: 'image/jpeg' }), uploaded: true })
      } catch (e) {
        if (e.status !== 404) throw e
        unavailable.add(id)
      }
    }
  })().finally(() => (pulling = null))
  return pulling
}

/** Deletes pictures from the server right away (a note deleted here); the server deletes them after 10 days anyway. */
export async function deleteFiles(ids) {
  const s = getState()
  if (!s || !ids.length) return
  const keys = await keysOf(s.secret)
  await Promise.all(ids.map((id) => request('DELETE', `/backup/${keys.id}/files/${id}`, { keys }).catch(() => {})))
}

/**
 * Syncs now and then: a few seconds after a change, when it's hidden, every 15 minutes, and when a check of the
 * backup's hash (as the app opens or comes back, then every 5 s while it's shown) finds it changed.
 */
export function startAutoSync() {
  // A sync cut short (the app closed mid-way) isn't syncing any more.
  patchState({ syncing: false })
  onDataChange(() => {
    if (!marked) patchState({ pending: (marked = true) })
    syncSoon()
  })
  check(true)
  setInterval(() => syncSoon(0), 15 * 60 * 1000)
  setInterval(() => document.visibilityState === 'visible' && check(false), 5000)
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? sync().catch(() => {}) : check(true)))
}
