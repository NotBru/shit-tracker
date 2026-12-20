// What the web app's modules expect of a browser, in Node: IndexedDB (fake-indexeddb, kept in a file between runs),
// localStorage (a JSON file), location (the production origin, so the backup's requests and links are its), a
// document that's always shown, and fetch for the app's relative URLs. Imported before any of the app's modules, which
// read some of these as they load (Dexie finds indexedDB then).
import 'fake-indexeddb/auto'
import { IDBDatabase } from 'fake-indexeddb'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import v8 from 'node:v8'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

export const ORIGIN = (process.env.SHIT_TRACKER_SERVER ?? 'https://track-shit.notbru.xyz').replace(/\/$/, '')
export const HOME = process.env.SHIT_TRACKER_HOME
  ?? path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), '.local', 'share'), 'shit-tracker')
fs.mkdirSync(HOME, { recursive: true, mode: 0o700 })
// Where files go (an export, a label) and are read from (an import): where the TUI was started (run.sh says).
export const SAVE_DIR = process.env.SHIT_TRACKER_CWD || process.cwd()

const DB_FILE = path.join(HOME, 'indexeddb.v8')
const STORAGE_FILE = path.join(HOME, 'local-storage.json')
const LOCK_FILE = path.join(HOME, 'lock')
// The app's static files (CIQUAL, USDA), from the checkout this was built in; else from the server.
const PUBLIC = fileURLToPath(new URL('../../app/public/', import.meta.url))

function writeAtomic(file, data) {
  fs.writeFileSync(`${file}.tmp`, data, { mode: 0o600 })
  fs.renameSync(`${file}.tmp`, file)
}

// --- One process per data folder: two would each write their own copy of the database over the other's. ---------

export function takeLock() {
  try {
    const pid = Number(fs.readFileSync(LOCK_FILE, 'utf8'))
    if (pid && pid !== process.pid) {
      try {
        process.kill(pid, 0)
        return pid
      } catch {}
    }
  } catch {}
  fs.writeFileSync(LOCK_FILE, String(process.pid))
  return null
}
export function dropLock() {
  try {
    if (Number(fs.readFileSync(LOCK_FILE, 'utf8')) === process.pid) fs.unlinkSync(LOCK_FILE)
  } catch {}
}

// --- localStorage ----------------------------------------------------------------------------------------------

let stored = {}
try {
  stored = JSON.parse(fs.readFileSync(STORAGE_FILE, 'utf8'))
} catch {}
const persistStorage = () => writeAtomic(STORAGE_FILE, JSON.stringify(stored))
globalThis.localStorage = {
  getItem: (k) => (Object.hasOwn(stored, k) ? stored[k] : null),
  setItem(k, v) {
    stored[k] = String(v)
    persistStorage()
  },
  removeItem(k) {
    delete stored[k]
    persistStorage()
  },
  clear() {
    stored = {}
    persistStorage()
  },
  key: (i) => Object.keys(stored)[i] ?? null,
  get length() {
    return Object.keys(stored).length
  },
}

// --- location, document --------------------------------------------------------------------------------------------

globalThis.location = { origin: ORIGIN, pathname: '/', hash: '', href: `${ORIGIN}/`, protocol: new URL(ORIGIN).protocol }
const noop = () => {}
// A canvas is @napi-rs/canvas's (label.js draws the nutrition label on one); loaded the first time one is made.
const require = createRequire(import.meta.url)
// Shown while the terminal has focus (term.js reads the terminal's focus reports): leaving it hides the page as
// switching apps does, so the app's own listeners run (Money locks, moneyLock.js; the backup syncs, backup.js).
const page = new EventTarget()
globalThis.document = {
  visibilityState: 'visible',
  hidden: false,
  addEventListener: (...a) => page.addEventListener(...a),
  removeEventListener: (...a) => page.removeEventListener(...a),
  documentElement: { lang: 'en', style: { setProperty: noop } },
  createElement(tag) {
    if (tag !== 'canvas') throw new Error(`document.createElement('${tag}'): not in the TUI`)
    return require('@napi-rs/canvas').createCanvas(300, 150)
  },
}
/** The terminal got (true) or lost focus: the page shown or hidden, and `visibilitychange` if that changed. */
export function setVisible(visible) {
  if (document.hidden === !visible) return
  document.hidden = !visible
  document.visibilityState = visible ? 'visible' : 'hidden'
  page.dispatchEvent(new Event('visibilitychange'))
}

// Pictures (temp notes' shrink, notes.js): decoded by @napi-rs/canvas, which a canvas draws as a browser's would.
globalThis.createImageBitmap = async (blob) => {
  const img = await require('@napi-rs/canvas').loadImage(Buffer.from(await blob.arrayBuffer()))
  img.close = noop
  return img
}
// FileReader, as far as the app uses it: a Blob as a data: URL (core.js notePicture).
globalThis.FileReader = class FileReader {
  readAsDataURL(blob) {
    blob.arrayBuffer().then(
      (b) => {
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(b).toString('base64')}`
        this.onload?.()
      },
      (e) => {
        this.error = e
        this.onerror?.()
      },
    )
  }
}

// The app's colours (styles.css :root), for what reads them as CSS variables (pie.js piePalette).
const CSS_VARS = (() => {
  try {
    const root = fs.readFileSync(fileURLToPath(new URL('../../app/src/styles.css', import.meta.url)), 'utf8').match(/:root\s*{([^}]*)}/)?.[1] ?? ''
    return Object.fromEntries([...root.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]))
  } catch {
    return {}
  }
})()
globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => CSS_VARS[name] ?? '' })

// --- fetch: the app's relative URLs -------------------------------------------------------------------------------

const nodeFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  if (typeof input === 'string' && input.startsWith('/')) {
    const file = path.join(PUBLIC, input.split('?')[0])
    if (file.startsWith(PUBLIC) && fs.existsSync(file)) {
      return new Response(fs.readFileSync(file), { headers: { 'content-type': 'application/json' } })
    }
    input = ORIGIN + input
  }
  return nodeFetch(input, init)
}

// --- IndexedDB in a file --------------------------------------------------------------------------------------------
// Every database, its stores and indexes, and their rows, as v8 serializes them (Dates, typed arrays…); Blobs (temp
// notes' pictures) as their bytes. Written a moment after each write transaction, and on the way out.

const req = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})

/** Loads the saved databases into fake-indexeddb. Before any of the app's modules open one. */
export async function restoreDatabases() {
  if (!fs.existsSync(DB_FILE)) return
  const saved = v8.deserialize(fs.readFileSync(DB_FILE))
  for (const d of saved) {
    const open = indexedDB.open(d.name, d.version)
    open.onupgradeneeded = () => {
      for (const s of d.stores) {
        const store = open.result.createObjectStore(s.name, { keyPath: s.keyPath, autoIncrement: s.autoIncrement })
        for (const i of s.indexes) store.createIndex(i.name, i.keyPath, { unique: i.unique, multiEntry: i.multiEntry })
      }
    }
    const conn = await req(open)
    if (d.stores.length) {
      const tx = conn.transaction(d.stores.map((s) => s.name), 'readwrite')
      for (const s of d.stores) {
        const store = tx.objectStore(s.name)
        s.values.forEach((v, i) => {
          const row = fromSaved(v)
          if (s.keyPath == null) store.put(row, s.keys[i])
          else store.put(row)
        })
      }
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onerror = () => reject(tx.error)
      })
    }
    conn.close()
  }
}

const toSaved = async (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  let out = v
  for (const [k, x] of Object.entries(v)) {
    if (x instanceof Blob) {
      if (out === v) out = { ...v }
      out[k] = { __blob: new Uint8Array(await x.arrayBuffer()), type: x.type }
    }
  }
  return out
}
const fromSaved = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  let out = v
  for (const [k, x] of Object.entries(v)) {
    if (x && typeof x === 'object' && x.__blob instanceof Uint8Array) {
      if (out === v) out = { ...v }
      out[k] = new Blob([x.__blob], { type: x.type })
    }
  }
  return out
}

async function dumpDatabases() {
  const out = []
  for (const { name } of await indexedDB.databases()) {
    const conn = await req(indexedDB.open(name))
    const names = [...conn.objectStoreNames]
    const d = { name, version: conn.version, stores: [] }
    if (names.length) {
      // One transaction over every store: a consistent copy.
      const tx = conn.transaction(names, 'readonly')
      for (const n of names) {
        const store = tx.objectStore(n)
        const indexes = [...store.indexNames].map((i) => {
          const x = store.index(i)
          return { name: i, keyPath: x.keyPath, unique: x.unique, multiEntry: x.multiEntry }
        })
        const [values, keys] = await Promise.all([req(store.getAll()), store.keyPath == null ? req(store.getAllKeys()) : null])
        d.stores.push({ name: n, keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes, values, keys })
      }
    }
    conn.close()
    for (const s of d.stores) s.values = await Promise.all(s.values.map(toSaved))
    out.push(d)
  }
  writeAtomic(DB_FILE, v8.serialize(out))
}

let saving = Promise.resolve()
let timer = null
let dirty = false
/** Saves the databases now (after any save under way). */
export function saveDatabases() {
  clearTimeout(timer)
  timer = null
  if (!dirty) return saving
  dirty = false
  saving = saving.then(dumpDatabases).catch((e) => {
    dirty = true
    console.error('Saving the database failed:', e)
  })
  return saving
}
const saveSoon = () => {
  dirty = true
  timer ??= setTimeout(saveDatabases, 300)
}

const transaction = IDBDatabase.prototype.transaction
IDBDatabase.prototype.transaction = function (stores, mode, ...rest) {
  const tx = transaction.call(this, stores, mode, ...rest)
  if (mode && mode !== 'readonly') tx.addEventListener('complete', saveSoon)
  return tx
}
// A new or upgraded database (its first open) is a change too.
const open = indexedDB.open.bind(indexedDB)
indexedDB.open = (...args) => {
  const r = open(...args)
  r.addEventListener('upgradeneeded', () => r.transaction?.addEventListener('complete', saveSoon))
  return r
}
const deleteDatabase = indexedDB.deleteDatabase.bind(indexedDB)
indexedDB.deleteDatabase = (...args) => {
  const r = deleteDatabase(...args)
  r.addEventListener('success', saveSoon)
  return r
}

// --- console: the app's warnings would draw over the screen ------------------------------------------------------

const LOG_FILE = path.join(HOME, 'tui.log')
const log = (level) => (...args) => {
  const text = args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : (() => {
    try {
      return JSON.stringify(a)
    } catch {
      return String(a)
    }
  })())).join(' ')
  fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${level} ${text}\n`)
}
console.log = log('log')
console.info = log('info')
console.warn = log('warn')
console.error = log('error')
console.debug = noop
