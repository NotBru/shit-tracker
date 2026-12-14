#!/usr/bin/env node
// The log-shit skill's tool: syncs with the user's backup like one more device of theirs (app/src/backup.js), looks
// foods and exercises up, and applies batches of changes (consumptions, foods and recipes, body measurements, money,
// exercise sets and sessions, temp notes, targets; deletions) to its copy, which the next sync uploads. Crypto and the three-way merge are the app's (app/src/backup-crypto.js, sync.js).
//
//   shit.mjs secret <secret or link>     save the backup secret (.secrets/backup, git-ignored)
//   shit.mjs sync                        merge in the backup's changes, upload this copy's, and a summary (also: pull)
//   shit.mjs find <words…>               search own foods, CIQUAL and USDA
//   shit.mjs show <id>                   one row in full (own:<id>, log:<id>, ciqual:<code>, fdc:<id>)
//   shit.mjs day <YYYY-MM-DD> [±HH:MM]   a day's consumptions (from the day start), body measurements, sessions, sets
//                                        and money, with their ids
//   shit.mjs notes [--all] [±HH:MM]      sync, then the temp notes not done yet (--all: the done ones too, in
//                                        full), their pictures saved to .secrets/notes/; done ones as one line each
//   shit.mjs money [<days>] [±HH:MM]   the buckets and their balances, the last days' money entries (default 7)
//   shit.mjs exercises <words…>        exercises (own and reference) with their fields
//   shit.mjs push <batch.json> [--dry-run]   sync, check a batch, print it with nominal kcal, apply it, sync
//   shit.mjs conflicts                   rows changed differently here and in the backup
//   shit.mjs resolve <n> here|backup     keep this copy's version of conflict n, or the backup's
//   shit.mjs copies [<id>]               the conflict copies devices sent (newest 2), saved to .secrets/conflict-copies/
//
// Files (.secrets/): backup.json, this copy of the data (export format); base.json, the backup as last synced (the
// merge's base) and its version; conflicts.json, conflicts waiting for a pick; notes/<file id>.jpg, temp notes' pictures;
// conflict-copies/<id>.json, what a device merged when it hit a conflict (its base, its data, the backup).
//
// Env: SHIT_TRACKER_URL (default https://track-shit.notbru.xyz), SHIT_TRACKER_SECRET (instead of .secrets/backup).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { decrypt, decryptFile, encrypt, hex, keysOf, request, SECRET_RE, sha256 } from '../../../../app/src/backup-crypto.js'
import { changes, differingFields, merge } from '../../../../app/src/sync.js'
import { upgradeTables } from '../../../../app/src/upgrade.js'
import { referenceExercises } from '../../../../app/src/exerciseDbs.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const SECRETS = path.join(ROOT, '.secrets')
const SECRET_FILE = path.join(SECRETS, 'backup')
const LOCAL_FILE = path.join(SECRETS, 'backup.json')
const BASE_FILE = path.join(SECRETS, 'base.json')
const CONFLICTS_FILE = path.join(SECRETS, 'conflicts.json')
const NOTES_DIR = path.join(SECRETS, 'notes')
const COPIES_DIR = path.join(SECRETS, 'conflict-copies')
const BASE = (process.env.SHIT_TRACKER_URL ?? 'https://track-shit.notbru.xyz').replace(/\/$/, '')

const die = (msg) => {
  console.error(msg)
  process.exit(1)
}
const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const fmt = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '?')
const rel = (f) => path.relative(process.cwd(), f)
const readJson = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback)
const writeJson = (f, v) => {
  fs.mkdirSync(SECRETS, { recursive: true, mode: 0o700 })
  fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v, null, 2), { mode: 0o600 })
}

function secret() {
  const s = (process.env.SHIT_TRACKER_SECRET ?? (fs.existsSync(SECRET_FILE) ? fs.readFileSync(SECRET_FILE, 'utf8') : '')).trim()
  if (!SECRET_RE.test(s)) die(`No backup secret. Ask the user for it (Config → Backup → Show secret), then: shit.mjs secret <secret or link>`)
  return s
}

// --- The app's code read as text (its modules import without extensions, which Node can't load) ------------------

const appSource = (f) => fs.readFileSync(path.join(ROOT, 'app/src', f), 'utf8')
// app/src/nutrients.js NUTRIENTS
// The app's deltaFromInput (nutrients.js, which node can't import): the last digit's place; a 0 is exact.
function deltaFromInput(text) {
  const s = /^[+-]?\d+\.$/.test(text) ? `${text}0` : text
  if (Number(s) === 0) return 0
  const decimals = s.includes('.') ? s.split('.')[1].length : 0
  return Number((10 ** -decimals).toFixed(decimals))
}
const NUTRIENT_KEYS =[...appSource('nutrients.js').split(/export const NUTRIENTS = (?:translated\()?\[/)[1].split(']')[0].matchAll(/key: '(\w+)'/g)].map((m) => m[1])
// app/src/db.js FORMAT: the export format this copy is in, as the app's; FORMAT_BEFORE_MONEY, the same less the money
// tables and people (written in the oldest format that holds the data, so older apps keep syncing; see db.js formatFor).
const FORMAT = Number(appSource('db.js').match(/export const FORMAT = (\d+)/)[1])
const FORMAT_BEFORE_MONEY = Number(appSource('db.js').match(/export const FORMAT_BEFORE_MONEY = (\d+)/)[1])
const formatFor = (tables) => (tables.people?.length ? FORMAT : tables.buckets?.length || tables.money?.length ? 11 : FORMAT_BEFORE_MONEY)

/** A random row id that sorts by creation, as app/src/db.js makeId. */
const makeId = (order = Date.now()) =>
  order.toString(36).padStart(9, '0') + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => (b % 36).toString(36)).join('')

// --- Reference tables (app/public, as app/src/external.js reads them) ------------------------------------------

const tables = {}
function table(db) {
  tables[db] ??= JSON.parse(fs.readFileSync(path.join(ROOT, 'app/public', `${db}.json`), 'utf8'))
  return tables[db]
}
const num = (v) => (v === '' || v == null ? NaN : Number(Array.isArray(v) ? v[0] : v))

/** A reference food as { id, name, nameFr, nameEs, group, per100: {key: value}, units: [[amount, unit, grams]] }, or null. */
function reference(id) {
  const [db, code] = String(id).split(':')
  if (db === 'ciqual') {
    const t = table('ciqual')
    const f = t.foods.find((f) => String(f[0]) === code)
    const per100 = f && Object.fromEntries(t.keys.map((k, i) => [k, num(f[4][i])]))
    const ml = f && mlGrams(f[1], f[3], per100)
    return f && { id, name: f[1], nameFr: f[2], nameEs: f[5] || undefined, group: t.groups[f[3]] ?? f[3], subgroup: f[3], per100, units: ml ? [[100, 'ml', ml]] : [] }
  }
  if (db === 'fdc') {
    const t = table('fdc')
    const f = t.foods.find((f) => String(f[0]) === code)
    return f && { id, name: f[1], nameEs: f[7] || undefined, group: t.groups[f[4]] ?? '', subgroup: f[3], per100: Object.fromEntries(t.keys.map((k, i) => [k, num(f[5][i])])), units: f[6] ?? [] }
  }
  return null
}

// CIQUAL liquids take "100 ml = X g", X from their composition (app/src/external.js mlUnit, which says why).
const LIQUID_GROUPS = new Set(['0102', '0501', '0504', '0601', '0602', '0603', '0902', '0904', '1101'])
const OILS = new Set(['0902', '0904'])
const DENSITY = { water: 1, fat: 0.925, proteins: 1.33, carbohydrates: 1.6, fibers: 1.31, alcohol: 0.789 }
function mlGrams(name, group, per100) {
  if (!(LIQUID_GROUPS.has(group) || /\b(drink|beverage)/i.test(name))
    || /powder|dehydrated(?! and reconstituted)|granul|freeze-dried|ground|leaf|leaves/i.test(name)) return null
  const w = {}
  for (const k in DENSITY) if (Number.isFinite(per100[k])) w[k] = per100[k]
  const sum = () => Object.values(w).reduce((a, b) => a + b, 0)
  const main = OILS.has(group) ? 'fat' : 'water'
  const guessed = !(main in w)
  if (guessed) w[main] = Math.max(0, 100 - sum())
  if (guessed && main === 'water' && w.water < 50) return null
  const rest = Math.max(0, 100 - sum())
  return Number((100 * 100 / (Object.entries(w).reduce((a, [k, x]) => a + x / DENSITY[k], 0) + rest / DENSITY.carbohydrates)).toFixed(1))
}

// --- Units (app/src/calc.js unitFactor) ------------------------------------------------------------------------------

const BUILTIN = {
  g: ['mass', 1], kg: ['mass', 1000], mg: ['mass', 0.001], oz: ['mass', 28.349523125], lb: ['mass', 453.59237],
  ml: ['volume', 1], l: ['volume', 1000], cl: ['volume', 10], dl: ['volume', 100],
  tsp: ['volume', 4.92892], tbsp: ['volume', 14.7868], cup: ['volume', 236.588], 'fl oz': ['volume', 29.5735],
}
const norm = (u) => String(u ?? '').trim().toLowerCase()

/** `amount from` = `amount * factor to`, through built-ins and the food's units ({fromAmount, fromUnit, toAmount, toUnit}). */
function factor(from, to, units = []) {
  ;[from, to] = [norm(from), norm(to)]
  if (from === to) return 1
  const builtin = (a, b) => (BUILTIN[a] && BUILTIN[b] && BUILTIN[a][0] === BUILTIN[b][0] ? BUILTIN[a][1] / BUILTIN[b][1] : NaN)
  if (Number.isFinite(builtin(from, to))) return builtin(from, to)
  const hop = (a, b) => (a === b ? 1 : builtin(a, b))
  for (const c of units) {
    if (!(c.fromAmount > 0 && c.toAmount > 0)) continue
    for (const [a, b, f] of [[norm(c.fromUnit), norm(c.toUnit), c.toAmount / c.fromAmount], [norm(c.toUnit), norm(c.fromUnit), c.fromAmount / c.toAmount]]) {
      const k = hop(from, a) * hop(b, to)
      if (Number.isFinite(k)) return k * f
    }
  }
  return NaN
}

// --- Foods: own (rows of the data) and reference ---------------------------------------------------------------------

const label = (it) => [it.name, it.brand, ...(it.attributes ?? []).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join(' · ')
const kcalOf = (n) => (Number.isFinite(n.energy) ? n.energy
  : ['proteins', 'carbohydrates', 'fat', 'alcohol'].reduce((a, k, i) => a + (n[k] || 0) * [4, 4, 9, 7][i], 0))
const macros = (n) => `${fmt(kcalOf(n))} kcal, P ${fmt(n.proteins, 1)} F ${fmt(n.fat, 1)} C ${fmt(n.carbohydrates, 1)}`

/** Any food as { name, unit, amount, units, per, components }: an own food by its row id, or a reference food. */
function foodOf(itemId, data) {
  const it = data.tables.items.find((i) => i.id === itemId)
  if (it) {
    return {
      name: label(it), ...(it.amount > 0 && it.unit ? { unit: it.unit, amount: it.amount } : { unit: 'portion', amount: 1 }),
      units: it.units ?? [], components: it.components ?? [], item: it,
      per: Object.fromEntries(Object.entries(it.nutrients ?? {}).map(([k, v]) => [k, v?.value ?? NaN])),
    }
  }
  const r = reference(itemId)
  return r && {
    name: r.name, unit: 'g', amount: 100, components: [], per: r.per100,
    units: r.units.map(([a, u, g]) => ({ fromAmount: a, fromUnit: u, toAmount: g, toUnit: 'g' })),
  }
}

/** Nominal nutrients of `amount unit` of a food, a recipe's from its components; undefined if a unit doesn't convert. */
function nominal(itemId, amount, unit, data, seen = new Set()) {
  const food = foodOf(itemId, data)
  if (!food || seen.has(itemId)) return undefined
  const f = (factor(unit, food.unit, food.units) * amount) / food.amount
  if (!Number.isFinite(f)) return undefined
  if (!food.components.length) return Object.fromEntries(Object.entries(food.per).map(([k, v]) => [k, v * f]))
  const out = {}
  for (const c of food.components) {
    const n = nominal(c.itemId, c.amount, c.unit, data, new Set(seen).add(itemId))
    if (!n) return undefined
    for (const [k, v] of Object.entries(n)) out[k] = (out[k] ?? 0) + (Number.isFinite(v) ? v * f : 0)
  }
  return out
}

/** The units a food takes, for error messages. */
const unitsOf = (food) => [food.unit, ...food.units.flatMap((u) => [u.fromUnit, u.toUnit])].filter((u, i, a) => a.indexOf(u) === i).join(', ')

// --- Search ----------------------------------------------------------------------------------------------------------

/** Folded words, plurals and -ed/-ing cut: "Roasted/baked" -> roast, bak. */
const words = (s) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  .map((w) => (w.length > 4 ? w.replace(/(?<!s)s$/, '').replace(/(ed|ing)$/, '') : w))
// A query word matches a word it starts ("roast" finds "roasted"), or one a letter or two shorter ("tomatoes", "tomato").
const matches = (q, w) => w.startsWith(q) || (w.length >= 4 && q.startsWith(w) && q.length - w.length <= 2)
// Brands that name a generic food the tables list under its own name.
const ALIASES = [[['coca', 'cola'], ['cola']], [['coke'], ['cola']], [['pepsi'], ['cola']]]

/** The query, and its versions with an alias's words replaced. */
function queries(q) {
  const out = [q]
  for (const [from, to] of ALIASES) {
    const i = q.findIndex((_, i) => from.every((w, j) => q[i + j] === w))
    if (i >= 0) out.push([...q.slice(0, i), ...to, ...q.slice(i + from.length)])
  }
  return out
}

/**
 * How well some names match: { hit (share of the query's weight found), extra (other words in the name), all }, the
 * best over names and queries. `weight` per query word: rarer words count more ("spinach" over "raw").
 */
function score(qs, names, weight) {
  let best = { hit: 0, extra: Infinity, all: false }
  for (const q of qs) {
    const total = q.reduce((a, x) => a + weight(x), 0)
    for (const ws of names) {
      const found = q.filter((x) => ws.some((w) => matches(x, w)))
      const s = { hit: found.reduce((a, x) => a + weight(x), 0) / total, extra: ws.length - found.length, all: found.length === q.length }
      if (s.hit > best.hit || (s.hit === best.hit && s.extra < best.extra)) best = s
    }
  }
  return best
}
const byScore = (a, b) => b.s.hit - a.s.hit || a.s.extra - b.s.extra

function find(args) {
  const qs = queries(words(args.join(' ')))
  if (!qs[0].length) die('find: give some words')
  const c = table('ciqual')
  const u = table('fdc')
  const refs = [
    // English, French and (app/scripts/es/) Spanish names.
    ...c.foods.map((f) => ({ id: `ciqual:${f[0]}`, names: [words(f[1]), words(f[2]), ...(f[5] ? [words(f[5])] : [])] })),
    ...u.foods.map((f) => ({ id: `fdc:${f[0]}`, names: [words(f[1]), ...(f[7] ? [words(f[7])] : [])] })),
  ]
  const df = new Map()
  for (const x of qs.flat()) df.set(x, refs.filter((r) => r.names.some((ws) => ws.some((w) => matches(x, w)))).length)
  const weight = (x) => Math.log((refs.length + 1) / (df.get(x) + 1)) + 0.1
  if (fs.existsSync(LOCAL_FILE)) {
    const data = localData()
    const used = new Map()
    for (const l of data.tables.logs) used.set(l.itemId, (used.get(l.itemId) ?? 0) + 1)
    const own = data.tables.items.map((it) => ({ it, s: score(qs, [words(label(it))], weight) })).filter((r) => r.s.all).sort(byScore)
    for (const { it } of own.slice(0, 20)) {
      const f = foodOf(it.id, data)
      const n = nominal(it.id, f.amount, f.unit, data)
      const what = f.components.length ? `recipe of ${f.components.length}${it.madeAt ? `, made ${it.madeAt}` : ''}, per ${fmt(f.amount)} ${f.unit}: ${n ? macros(n) : '?'}`
        : `per ${f.amount} ${f.unit}: ${macros(f.per)}`
      console.log(`own:${it.id}  ${label(it)}  (${what}; eaten ${used.get(it.id) ?? 0}×)`)
    }
    if (own.length > 20) console.log(`… ${own.length - 20} more own foods: add words.`)
  }
  for (const r of refs) r.s = score(qs, r.names, weight)
  refs.sort(byScore)
  const all = refs.filter((r) => r.s.all)
  const print = (r) => {
    const f = reference(r.id)
    const units = f.units.map(([a, u, g]) => `${a} ${u} = ${g} g`).join('; ')
    console.log(`${r.id}  ${f.name}  [${f.group}]  per 100 g: ${macros(f.per100)}${units ? `  units: ${units}` : ''}`)
  }
  all.slice(0, 25).forEach(print)
  if (all.length > 25) console.log(`… ${all.length - 25} more reference foods: add words.`)
  // Few with every word: the closest ones with most of them (a word the tables spell another way, or don't have).
  const some = refs.filter((r) => !r.s.all && r.s.hit >= 0.5)
  if (all.length < 10 && some.length) {
    console.log(`With some of the words:`)
    some.slice(0, 10).forEach(print)
  }
}

// --- This copy, its base, and syncing (app/src/backup.js syncRound) ----------------------------------------------

// Rows written before a change of a field's meaning come up to date as they're read (app/src/upgrade.js).
const upgraded = (data) => data && { ...data, tables: upgradeTables(data.tables) }
const tablesOf = (text) => upgradeTables(JSON.parse(text).tables)
const localData = () => upgraded(readJson(LOCAL_FILE)) ?? die('Nothing synced yet: shit.mjs sync')
const pendingConflicts = () => readJson(CONFLICTS_FILE, [])
const formatOf = (text) => JSON.parse(text).version ?? 1
const keyOf = (t, r) => (t === 'config' ? r.key : r.id)

/** The backup on the server: { text, version, updated }, or null if nothing was backed up under the key yet. */
async function download(keys) {
  try {
    const res = await request(BASE, 'GET', `/backup/${keys.id}`, { keys })
    const text = await decrypt(keys.aesKey, new Uint8Array(await res.arrayBuffer()))
    return { text, version: res.headers.get('X-Version'), updated: res.headers.get('X-Updated') }
  } catch (e) {
    if (e.status === 404 && e.json?.error?.startsWith('Nothing')) return null
    throw e
  }
}

/** The merge's writes [{t, key, row}] (row null: delete) into `data`'s tables. */
function applyWrites(data, writes) {
  for (const { t, key, row } of writes) {
    const rows = (data.tables[t] ??= [])
    const i = rows.findIndex((r) => keyOf(t, r) === key)
    if (row && i >= 0) rows[i] = row
    else if (row) rows.push(row)
    else if (i >= 0) rows.splice(i, 1)
  }
}

/** One round: merge in what changed there, upload what changed here. False if another device uploaded meanwhile. */
async function syncRound(keys, said) {
  const cloud = await download(keys)
  let base = readJson(BASE_FILE)
  const local = upgraded(readJson(LOCAL_FILE))
  if (cloud && formatOf(cloud.text) > FORMAT) throw new Error('The backup was made by a newer version of the app: update this repository (git pull).')
  if (cloud && formatOf(cloud.text) < FORMAT_BEFORE_MONEY) throw new Error('A device backed up with an older version of the app: reload the app there to update it.')
  if (!base || !local) {
    // First sync here: this copy is the backup as it is.
    if (!cloud) throw new Error('Nothing has been backed up with this secret yet: start the backup on the phone first.')
    writeJson(LOCAL_FILE, cloud.text)
    writeJson(BASE_FILE, { version: cloud.version, text: cloud.text })
    said.push(`Took the backup as it is (first sync here).`)
    return true
  }
  if (cloud && cloud.version !== base.version) {
    const { writes, conflicts } = merge(tablesOf(base.text), local.tables, tablesOf(cloud.text))
    const before = conflicts.length ? structuredClone(local.tables) : null // for the conflict copy
    applyWrites(local, writes)
    writeJson(LOCAL_FILE, local)
    writeJson(BASE_FILE, { version: cloud.version, text: cloud.text })
    if (writes.length) said.push(`Merged in ${writes.length} row(s) changed in the backup.`)
    if (conflicts.length) {
      writeJson(CONFLICTS_FILE, conflicts)
      await sendConflictCopy(keys, {
        app: 'shit-tracker-conflict', at: new Date().toISOString(), device: 'log-shit tool', conflicts,
        base: { version: base.version, tables: tablesOf(base.text) },
        local: { tables: before }, cloud: { version: cloud.version, tables: tablesOf(cloud.text) },
      })
      said.push(`${conflicts.length} merge conflict(s): shit.mjs conflicts`)
      return true
    }
    base = { version: cloud.version, text: cloud.text }
  } else if (!cloud) base = { version: '' } // nothing there (lost on the server): this copy goes up
  const n = base.text ? changes(tablesOf(base.text), local.tables) : Infinity
  if (!n) return true
  const text = JSON.stringify({ ...local, version: formatFor(local.tables), exportedAt: new Date().toISOString() }, null, 2)
  try {
    const res = await request(BASE, 'PUT', `/backup/${keys.id}`, { keys, body: await encrypt(keys.aesKey, text), prev: base.version })
    writeJson(LOCAL_FILE, text)
    writeJson(BASE_FILE, { version: (await res.json()).version, text })
    said.push(Number.isFinite(n) ? `Uploaded ${n} changed row(s).` : 'Uploaded this copy.')
    return true
  } catch (e) {
    if (e.status === 409) return false
    throw e
  }
}

/** Syncs; not while conflicts wait for a pick. Prints what happened and a summary of the data. */
async function sync({ summary = true } = {}) {
  const waiting = pendingConflicts()
  if (waiting.length) die(`${waiting.length} merge conflict(s) wait for a pick: shit.mjs conflicts`)
  const keys = await keysOf(secret())
  const said = []
  for (let round = 1; !(await syncRound(keys, said)); round++) {
    if (round === 5) throw new Error('Other devices keep changing the backup. Try again in a moment.')
  }
  for (const s of said) console.log(s)
  if (pendingConflicts().length) process.exit(2)
  if (!said.length) console.log('In sync: nothing changed on either side.')
  if (!summary) return
  const data = localData()
  const t = data.tables
  const main = t.config.find((r) => r.key === 'main')?.value ?? {}
  console.log(`Data in ${rel(LOCAL_FILE)}. Day starts at ${main.dayStart ?? '05:00'}. ${t.items.length} own foods.`)
  for (const u of t.users) {
    const logs = t.logs.filter((l) => l.userId === u.id).sort((a, b) => a.datetime.localeCompare(b.datetime))
    console.log(`User "${u.name}": ${logs.length} consumptions, last ${logs.at(-1)?.datetime ?? 'never'}`)
  }
}

function conflictsCmd() {
  const list = pendingConflicts()
  if (!list.length) return console.log('No merge conflicts.')
  const data = localData()
  const name = (c) => {
    const row = c.local ?? c.cloud
    if (c.t === 'items') return label(row)
    if (c.t === 'logs') return `${row.datetime} ${foodOf(row.itemId, data)?.name ?? row.itemId}`
    return ''
  }
  const short = (v) => (JSON.stringify(v) ?? 'none').slice(0, 120)
  list.forEach((c, i) => {
    console.log(`${i + 1}. ${c.t} ${c.key}  ${name(c)}`)
    if (!c.local) console.log('   here: deleted')
    if (!c.cloud) console.log('   backup: deleted')
    if (c.local && c.cloud) {
      for (const f of differingFields(c.local, c.cloud)) console.log(`   ${f}: here ${short(c.local[f])}, backup ${short(c.cloud[f])}`)
    }
  })
  console.log('Pick each: shit.mjs resolve <n> here|backup')
}

async function resolve(n, side) {
  const list = pendingConflicts()
  const c = list[n - 1]
  if (!c || !['here', 'backup'].includes(side)) die('Usage: shit.mjs resolve <n> here|backup (shit.mjs conflicts lists them)')
  if (side === 'backup') {
    const data = localData()
    applyWrites(data, [{ t: c.t, key: c.key, row: c.cloud }])
    writeJson(LOCAL_FILE, data)
  }
  list.splice(n - 1, 1)
  if (list.length) {
    writeJson(CONFLICTS_FILE, list)
    return console.log(`Kept ${side === 'here' ? "this copy's" : "the backup's"}. ${list.length} left: shit.mjs conflicts (numbers moved up)`)
  }
  fs.rmSync(CONFLICTS_FILE)
  console.log(`Kept ${side === 'here' ? "this copy's" : "the backup's"}. No conflicts left; syncing.`)
  await sync({ summary: false })
}

// --- Looking at the data ---------------------------------------------------------------------------------------------

function show(id) {
  const data = fs.existsSync(LOCAL_FILE) ? localData() : { tables: { items: [], logs: [] } }
  if (id.startsWith('log:')) {
    const l = data.tables.logs.find((l) => l.id === id.slice(4)) ?? die(`No consumption ${id}`)
    const n = nominal(l.itemId, l.amount, l.unit, data)
    return console.log(JSON.stringify(l, null, 1), `\n${foodOf(l.itemId, data)?.name ?? '(missing food)'}: ${n ? macros(n) : '?'}`)
  }
  const f = foodOf(id.replace(/^own:/, ''), data) ?? die(`No food ${id}`)
  console.log(JSON.stringify(f.item ?? reference(id), null, 1))
  if (f.components.length) {
    for (const c of f.components) {
      const n = nominal(c.itemId, c.amount, c.unit, data)
      console.log(`  ${c.itemId.includes(':') ? c.itemId : `own:${c.itemId}`}  ${foodOf(c.itemId, data)?.name ?? '(missing)'}  ${c.amount} ± ${c.amountDelta} ${c.unit}: ${n ? macros(n) : '?'}`)
    }
    const n = nominal(id.replace(/^own:/, ''), f.amount, f.unit, data)
    console.log(`  per ${fmt(f.amount)} ${f.unit}: ${n ? macros(n) : '?'}`)
  }
}

/** A UTC offset (±HH:MM) in minutes. */
const offsetOf = (s) => {
  const m = String(s).match(/^([+-])(\d\d):(\d\d)$/)
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : null
}
const atOffset = (iso, min) => new Date(Date.parse(iso) + min * 60e3).toISOString().slice(0, 16).replace('T', ' ')

function day(date, offset) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date ?? '')) die('Usage: shit.mjs day <YYYY-MM-DD> [±HH:MM]')
  const min = offset != null ? offsetOf(offset) ?? die('The offset is ±HH:MM, e.g. -03:00') : -new Date().getTimezoneOffset()
  const data = localData()
  const t = data.tables
  const [h, m] = (t.config.find((r) => r.key === 'main')?.value?.dayStart ?? '05:00').split(':').map(Number)
  const start = Date.parse(`${date}T00:00:00Z`) + (h * 60 + m - min) * 60e3
  const logs = t.logs.filter((l) => Date.parse(l.datetime) >= start && Date.parse(l.datetime) < start + 864e5)
    .sort((a, b) => a.datetime.localeCompare(b.datetime))
  const users = new Map(t.users.map((u) => [u.id, u.name]))
  const totals = new Map()
  for (const l of logs) {
    const n = nominal(l.itemId, l.amount, l.unit, data)
    const who = users.size > 1 ? `${users.get(l.userId)}  ` : ''
    console.log(`log:${l.id}  ${atOffset(l.datetime, min)}  ${who}${foodOf(l.itemId, data)?.name ?? '(missing food)'}  ` +
      `${l.amount} ± ${l.amountDelta} ${l.unit}  ε ${Number.isFinite(l.entryError) ? `${Math.round(l.entryError * 100)}%` : 'default'}  ` +
      `${n ? `~${macros(n)}` : '?'}${l.groupId ? `  [${l.groupName ?? l.groupId}]` : ''}`)
    totals.set(l.userId, (totals.get(l.userId) ?? 0) + (n ? kcalOf(n) : 0))
  }
  for (const r of (t.weights ?? []).filter((r) => Date.parse(r.datetime) >= start && Date.parse(r.datetime) < start + 864e5)
    .sort((a, b) => a.datetime.localeCompare(b.datetime))) {
    console.log(`body:${r.id}  ${atOffset(r.datetime, min)}  ${users.size > 1 ? `${users.get(r.userId)}  ` : ''}${bodyText(r)}`)
  }
  const inDay = (at) => Date.parse(at) >= start && Date.parse(at) < start + 864e5
  for (const r of (t.sessions ?? []).filter((r) => inDay(r.start)).sort((a, b) => a.start.localeCompare(b.start))) {
    console.log(`session:${r.id}  ${atOffset(r.start, min)} – ${r.end ? atOffset(r.end, min).slice(11) : 'running'}  ${users.size > 1 ? `${users.get(r.userId)}  ` : ''}"${r.name}"${r.effort ? `  RPE ${r.effort.text}` : ''}`)
  }
  for (const r of (t.sets ?? []).filter((r) => inDay(r.datetime)).sort((a, b) => a.datetime.localeCompare(b.datetime))) {
    const ex = exerciseOf(r.exerciseId, t)
    console.log(`set:${r.id}  ${atOffset(r.datetime, min)}  ${users.size > 1 ? `${users.get(r.userId)}  ` : ''}${ex?.name ?? r.exerciseId}  ${setText(r, ex)}`)
  }
  for (const e of (t.money ?? []).filter((e) => e.amount && inDay(e.datetime)).sort((a, b) => a.datetime.localeCompare(b.datetime))) {
    console.log(`money:${e.id}  ${atOffset(e.datetime, min)}  ${moneyLineOf(e, t)}`)
  }
  if (!logs.length) console.log(`No consumptions on ${date} (day from ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}, UTC${offset ?? ''}).`)
  for (const [u, kcal] of totals) console.log(`${users.get(u)}: ~${fmt(kcal)} kcal nominal`)
}

// --- Temp notes (the app's Notes screen; pictures are files of their own on the server, app/src/backup.js) -----------

async function notes(args) {
  const all = args.includes('--all')
  const offset = args.find((a) => a !== '--all')
  const min = offset != null ? offsetOf(offset) ?? die('The offset is ±HH:MM, e.g. -03:00') : -new Date().getTimezoneOffset()
  await sync({ summary: false })
  const t = localData().tables
  // Food's notes only: other trackers' (exercise's) carry `tracker`.
  const list = [...(t.notes ?? [])].filter((n) => (n.tracker ?? 'food') === 'food').sort((a, b) => b.datetime.localeCompare(a.datetime))
  const keys = await keysOf(secret())
  fs.mkdirSync(NOTES_DIR, { recursive: true, mode: 0o700 })
  // Pictures of notes that are gone (expired, deleted) go too.
  const used = new Set((t.notes ?? []).flatMap((n) => n.pictures ?? []))
  for (const f of fs.readdirSync(NOTES_DIR)) if (!used.has(f.replace(/\.jpg$/, ''))) fs.rmSync(path.join(NOTES_DIR, f))
  if (!list.length) return console.log('No temp notes.')
  const users = new Map(t.users.map((u) => [u.id, u.name]))
  const head = (n) => `note:${n.id}  ${atOffset(n.datetime, min)} (UTC${offset ?? fmtOffset(min)})${users.size > 1 ? `  ${users.get(n.userId) ?? '?'}` : ''}`
  // Done (taken care of, in the app or by a batch's `notes`): one line each, unless --all.
  const done = all ? [] : list.filter((n) => n.done)
  const pending = list.filter((n) => !done.includes(n))
  if (!pending.length) console.log('No temp notes left to take care of.')
  for (const n of pending) {
    console.log(`${head(n)}${n.done ? '  [done]' : ''}`)
    if (n.text) console.log(n.text.replace(/^/gm, '  '))
    for (const id of n.pictures ?? []) {
      // The file's name as picked on the phone (a gallery's often holds when it was taken).
      const name = n.pictureNames?.[id] ? `  (${n.pictureNames[id]})` : ''
      const f = path.join(NOTES_DIR, `${id}.jpg`)
      if (!fs.existsSync(f)) {
        try {
          const res = await request(BASE, 'GET', `/backup/${keys.id}/files/${id}`, { keys })
          fs.writeFileSync(f, await decryptFile(keys.aesKey, id, new Uint8Array(await res.arrayBuffer())), { mode: 0o600 })
        } catch (e) {
          if (e.status !== 404) throw e
          console.log(`  picture ${id}${name}: not on the server (not uploaded yet by the phone, or deleted)`)
          continue
        }
      }
      console.log(`  picture: ${rel(f)}${name}`)
    }
  }
  if (done.length) {
    console.log(`\nDone already (${done.length}; notes --all shows them in full):`)
    for (const n of done) {
      const pics = n.pictures?.length ? `  [${n.pictures.length} picture${n.pictures.length > 1 ? 's' : ''}]` : ''
      console.log(`${head(n)}  ${(n.text ?? '').split('\n')[0].slice(0, 60)}${pics}`)
    }
  }
}
const fmtOffset = (min) => `${min < 0 ? '-' : '+'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}`

// --- Batches (SKILL.md) ----------------------------------------------------------------------------------------------

const BODY_FIELDS = [...appSource('body.js').split(/export const BUILTIN_FIELDS = (?:translated\()?\[/)[1].split(']')[0].matchAll(/key: '(\w+)'/g)].map((m) => m[1])
/** A body measurement's values, as "kg 75.2 ± 0.1 · bodyFat 19.9 ± 5". */
const bodyText = (r) => [...Object.entries(r.values ?? {}).map(([k, v]) => `${k} ${v.text} ± ${v.delta}`),
  ...(r.extra ?? []).map((x) => `${x.label} ${x.text}${x.unit ? ` ${x.unit}` : ''} ± ${x.delta}`)].join(' · ')

// Rows compared without their ids, object keys in any order: a repeat of a row already there.
const sameRow = ({ id, ...row }) => JSON.stringify(row, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v)
const amountOf = (amount, delta) => ({ amount, amountText: String(amount), amountDelta: delta, amountDeltaAuto: false })
/**
 * An amount as the app's forms take it (nutrients.js `measure`): a number, or text keeping its digits ("170.0", a comma
 * read as a point), and its ± typed (a number) or left blank (undefined or null: from the digits, 0 for a counted
 * unit). {value, text, delta, auto}, or {error}.
 */
function measured(v, delta, unit) {
  const text = String(v ?? '').trim().replace(',', '.').replace(/^([+-]?\d+)\.$/, '$1.0')
  if (text === '' || !Number.isFinite(Number(text))) return { error: `"${v}" isn't a number` }
  if (delta != null && !(Number(delta) >= 0)) return { error: `the ± (${delta}) must be a number, 0 or more` }
  const count = norm(unit) !== '' && !Object.hasOwn(BUILTIN, norm(unit))
  return delta == null
    ? { value: Number(text), text, delta: count ? 0 : deltaFromInput(text), auto: true }
    : { value: Number(text), text, delta: Number(delta), auto: false }
}
/** `measured` as an amount's stored fields, or {error}. */
function amountFields(v, delta, unit) {
  const m = measured(v, delta, unit)
  return m.error ? m : { amount: m.value, amountText: m.text, amountDelta: m.delta, amountDeltaAuto: m.auto }
}
// --- Money and exercise helpers (app/src/money.js, exercise.js, exerciseDbs.js) -----------------------------------

const FOOD_CATEGORY = 'food' // money.js FOOD: the old one, shown, never offered
const FOOD_OUT = 'food:out', FOOD_HOME = 'food:home' // money.js FOOD_OUT, FOOD_HOME
const isFoodCategory = (c) => c === FOOD_CATEGORY || String(c).startsWith(`${FOOD_CATEGORY}:`) // money.js isFood
/**
 * A spend category as a batch names it ("food:out", "outside", "Comida (casera)", "Food (luxuroid)", "food:luxuroid"…):
 * money.js FOOD_OUT, FOOD_HOME or another Food (`food:<kind>`, money.js addCategory), else null.
 */
function foodCategoryOf(name) {
  const f = fold(String(name)).replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
  if (['food:out', 'food out', 'food outside', 'outside', 'comida afuera', 'afuera'].includes(f)) return FOOD_OUT
  if (['food:home', 'food home', 'food homemade', 'homemade', 'comida casera', 'casera'].includes(f)) return FOOD_HOME
  const kind = String(name).trim().match(/^(?:food|comida)\s*(?::|\()\s*([^()]+?)\s*\)?$/i)?.[1]
  return kind ? `${FOOD_CATEGORY}:${kind}` : null
}
/** money.js memberIds: a bucket's people (more than one: shared). */
const memberIds = (b) => [...new Set([...(b.owners ?? []), ...(b.shared?.members ?? []).map((m) => m.userId ?? m.key)])]
/** The label the app's money sheet gives a food bought (db.js itemLabel, in English). */
function moneyLabel(itemId, data) {
  const it = data.tables.items.find((i) => i.id === itemId)
  if (it) {
    const attrs = (it.attributes ?? []).filter(([k]) => k).map(([k, v]) => `${k}: ${v}`)
    return [it.name, it.brand && `· ${it.brand}`, attrs.length && `(${attrs.join(', ')})`].filter(Boolean).join(' ')
  }
  const r = reference(itemId)
  return r ? `${r.name} (database: ${itemId.startsWith('fdc:') ? 'USDA' : 'CIQUAL'})` : ''
}
const moneyLineOf = (e, t) => `${e.amount < 0 ? '−' : '+'}${Math.abs(e.amount)} ${e.currency}  ${t.buckets.find((b) => b.id === e.bucketId)?.name ?? '?'}` +
  `${e.category || e.product ? `  ${e.category ?? FOOD_CATEGORY}${e.product ? `: ${e.product.label}${e.product.amount ? ` · ${e.product.amount}${e.product.unit ? ` ${e.product.unit}` : ''}` : ''}` : ''}` : ''}` +
  `${e.transfer ? `  (move ${e.amount < 0 ? 'to' : 'from'} ${e.transfer.counterpart})` : ''}${e.cancels ? `  (cancels money:${e.cancels})` : ''}${e.opening ? '  (opening balance)' : ''}${e.note ? `  "${e.note}"` : ''}`
/** An exercise: the user's own (by id, `ex:<id>` or name) or a reference database's (by id, "gym:…", or name). */
function exerciseOf(s, t) {
  if (s == null) return null
  const id = String(s).replace(/^ex:/, '')
  const all = [...(t.exercises ?? []), ...referenceExercises('en'), ...referenceExercises('es')]
  return all.find((e) => e.id === id) ?? all.find((e) => fold(e.name) === fold(s)) ?? null
}
// exercise.js MEASURES: their default Δ comes from the digits; any other unit counts (reps), exact by default.
const EX_MEASURES = new Set([...Object.keys(BUILTIN), 's', 'sec', 'min', 'h', 'ms', 'm', 'km', 'cm', 'mm', 'mi', 'ft',
  'in', 'yd', '%', 'bpm', 'kcal', 'kj', 'w', 'km/h', 'm/s', 'mph', 'rpm', '°'])
/** exercise.js setRows: an exercise's fields, then its effort. */
const setRowsOf = (ex) => [
  ...ex.fields.map((f) => ({ key: f.key, label: f.name, unit: f.unit, ...(f.default != null && { default: f.default }) })),
  ...(ex.effort ? [{ key: 'effort', label: 'effort', unit: '', measure: true, effort: ex.effort }] : []),
]
/** exercise.js reading: {value, text, delta, auto} (Δ from the digits for measures and effort, 0 for counts; failure exact), or {error}. */
function setValue(v, delta, row) {
  const text = String(v ?? '').trim().replace(',', '.')
  if (text === '' || !Number.isFinite(Number(text))) return { error: `"${v}" isn't a number` }
  if (delta != null) return Number(delta) >= 0 ? { value: Number(text), text, delta: Number(delta), auto: false } : { error: `the ± (${delta}) must be 0 or more` }
  const failure = row.effort && Number(text) === { rir: 0, rpe: 10 }[row.effort]
  const d = failure ? 0 : row.measure || EX_MEASURES.has(String(row.unit ?? '').trim().toLowerCase()) ? deltaFromInput(text) : 0
  return { value: Number(text), text, delta: d, auto: true }
}
const setText = (row, ex) => Object.entries(row.values ?? {}).map(([k, x]) => {
  const r = ex && setRowsOf(ex).find((y) => y.key === k)
  return `${r?.label ?? k} ${x.text}${r?.unit ? ` ${r.unit}` : ''}${x.delta ? ` ± ${x.delta}` : ''}`
}).join(' · ')

// No amount and unit: a recipe counted in portions, its components making one (calc.js baseAmount).
const PORTIONS = { amount: null, amountText: '', amountDelta: 0, amountDeltaAuto: false, unit: '' }
const iso = (at) => (/(Z|[+-]\d\d:\d\d)$/.test(at ?? '') && !Number.isNaN(Date.parse(at)) ? new Date(at).toISOString() : null)

/**
 * A batch applied to a copy of `data`: { data, lines (what changed, for printing), errors }. New rows get random ids;
 * new foods and consumptions that repeat a row already there exactly are skipped, so a batch applied twice adds nothing.
 */
async function applyBatch(batch, data) {
  data = structuredClone(data)
  const t = data.tables
  const errors = []
  const lines = []
  const userNamed = (name) => t.users.find((u) => u.name === name)
  const batchUser = batch.user != null ? userNamed(batch.user) : null
  if (batch.user != null && !batchUser) errors.push(`No user "${batch.user}" in the data: ${t.users.map((u) => `"${u.name}"`).join(', ')}`)

  // Foods: `ref`s of new ones first, so components and consumptions can use them in any order.
  const refs = new Map()
  for (const f of batch.foods ?? []) {
    if (f.id) continue
    if (!f.ref || /^(own|ciqual|fdc|log):/.test(f.ref)) errors.push(`A new food needs a "ref" of its own (not own:/ciqual:/fdc:): ${f.name}`)
    else if (refs.has(f.ref)) errors.push(`Two new foods with the ref "${f.ref}"`)
    else refs.set(f.ref, makeId())
  }
  /** A batch's food reference -> an item id of the data (or a reference food's id), or undefined. */
  const itemIdOf = (s) => {
    if (refs.has(s)) return refs.get(s)
    if (/^own:/.test(s)) return t.items.some((i) => i.id === s.slice(4)) ? s.slice(4) : undefined
    if (/^(ciqual|fdc):/.test(s)) return reference(s) ? s : undefined
    return undefined
  }
  const unitError = (where, itemId, unit) => {
    const food = foodOf(itemId, data)
    if (food && !Number.isFinite(factor(unit, food.unit, food.units))) errors.push(`${where}: "${unit}" doesn't convert for ${food.name} (it takes: ${unitsOf(food)})`)
  }

  const touched = [] // [item, isNew, f]
  for (const f of batch.foods ?? []) {
    const where = f.id ? `food ${f.id}` : `food ${f.ref}`
    let it
    if (f.id) {
      it = t.items.find((i) => `own:${i.id}` === f.id)
      if (!it) {
        errors.push(`${where}: no such own food (reference foods can't be changed: make a new food)`)
        continue
      }
    } else {
      if (!f.name) errors.push(`${where}: needs a name`)
      if (!refs.has(f.ref)) continue
      it = {
        id: refs.get(f.ref), name: '', brand: '', attributes: [], ...amountFields(100, null, 'g'), unit: 'g',
        units: [], components: [], madeAt: null,
        nutrients: Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, { value: null, delta: null, text: '', deltaAuto: true }])),
      }
      t.items.push(it)
    }
    if (f.name != null) it.name = f.name
    if (f.brand != null) it.brand = f.brand
    if (f.attributes) it.attributes = f.attributes
    if (f.madeAt !== undefined) {
      it.madeAt = f.madeAt === null ? null : iso(f.madeAt)
      if (f.madeAt !== null && !it.madeAt) errors.push(`${where}: "madeAt" needs a date, time and UTC offset`)
    }
    if (f.expiresAfterDays !== undefined) {
      if (f.expiresAfterDays > 0) it.expiresAfterDays = f.expiresAfterDays
      else delete it.expiresAfterDays
    }
    for (const [k, v] of Object.entries(f.nutrients ?? {})) {
      if (!NUTRIENT_KEYS.includes(k)) errors.push(`${where}: unknown nutrient "${k}" (known: ${NUTRIENT_KEYS.join(', ')})`)
      else if (v === null) it.nutrients[k] = { value: null, delta: null, text: '', deltaAuto: true }
      else {
        // As the app's form: a number, or text keeping its digits ("3.0"), its ± from the digits; or
        // { value, delta }, a typed ± (foodForm.js: `deltaTyped`, read instead of the digits; the category's spread
        // still adds on top).
        const typed = typeof v === 'object'
        const m = typed ? measured(v.value, v.delta ?? null) : measured(v)
        if (m.error) errors.push(`${where}: nutrient ${k}: ${m.error}`)
        else if (typed && v.delta != null) it.nutrients[k] = { value: m.value, text: m.text, delta: m.delta, deltaAuto: false, deltaTyped: true }
        else it.nutrients[k] = { value: m.value, text: m.text, delta: m.delta, deltaAuto: true }
      }
    }
    if (f.units) {
      // `amount` `unit` (± `fromDelta`) = `grams` g, or `to` `toUnit` (± `delta`). A ± left out is the app's blank:
      // from the digits, 0 for a counted unit.
      it.units = f.units.map((u, j) => {
        const toUnit = u.grams !== undefined ? 'g' : u.toUnit
        const a = measured(u.amount, u.fromDelta, u.unit)
        const b = measured(u.grams ?? u.to, u.delta, toUnit)
        const w = `${where}, unit ${j + 1}`
        if (!u.unit || !toUnit) errors.push(`${w}: needs "unit" and "grams" (or "to" and "toUnit")`)
        if (a.error || b.error) errors.push(`${w}: ${a.error ?? b.error}`)
        else if (!(a.value > 0 && b.value > 0)) errors.push(`${w}: amounts must be above 0`)
        return {
          fromAmount: a.value, fromText: a.text, fromDelta: a.delta, fromDeltaAuto: a.auto, fromUnit: u.unit,
          toAmount: b.value, toText: b.text, toDelta: b.delta, toDeltaAuto: b.auto, toUnit,
        }
      })
    }
    if (f.components) {
      it.components = f.components.map((c, j) => {
        const itemId = itemIdOf(c.food)
        const w = `${where}, component ${j + 1} (${c.food})`
        if (!itemId) errors.push(`${w}: unknown food`)
        if (itemId === it.id) errors.push(`${w}: a recipe can't contain itself`)
        const m = amountFields(c.amount, c.delta, c.unit ?? 'g')
        if (m.error) errors.push(`${w}: amount: ${m.error}`)
        else if (!(m.amount > 0)) errors.push(`${w}: amount must be above 0`)
        if (c.delta === undefined) errors.push(`${w}: "delta" (± amount, a hard bound) is required (null: from the digits)`)
        if (c.entryError === undefined) errors.push(`${w}: "entryError" (a fraction, 0.1 = 10%) is required (null: the app's default)`)
        else if (c.entryError !== null && !(c.entryError >= 0 && c.entryError <= 1)) errors.push(`${w}: entryError is a fraction (0.1 = 10%)`)
        const { error, ...amount } = m
        return { itemId, ...amount, unit: c.unit ?? 'g', entryError: c.entryError ?? undefined }
      })
    }
    if (f.per === null) Object.assign(it, PORTIONS)
    else if (f.per !== 'auto' && (f.per !== undefined || f.unit !== undefined || f.perDelta !== undefined)) {
      // A new "per" comes with its ± (`perDelta`; left out: from the digits, as the form's blank).
      if (f.unit !== undefined) it.unit = f.unit
      const m = f.per !== undefined ? amountFields(f.per, f.perDelta, it.unit)
        : amountFields(it.amountText ?? it.amount, f.perDelta !== undefined ? f.perDelta : it.amountDeltaAuto ? null : it.amountDelta, it.unit)
      if (m.error) errors.push(`${where}: per: ${m.error}`)
      else Object.assign(it, m)
    }
    if (f.category !== undefined) {
      if (f.category) it.category = f.category
      else delete it.category
    }
    // Its default spend category (foodForm.js spendCategory): "food:out" or "food:home"; null takes it off.
    if (f.spendCategory !== undefined) {
      const sc = f.spendCategory === null ? null : foodCategoryOf(f.spendCategory)
      if (f.spendCategory !== null && !sc) errors.push(`${where}: "spendCategory" is "food:out", "food:home", another Food ("food:luxuroid") or null`)
      if (sc) it.spendCategory = sc
      else delete it.spendCategory
    }
    touched.push([it, !f.id, f])
  }
  // After every food is in: a new recipe's amount ("per"), when not given, is its components' sum (the food editor's
  // Auto), and so is a changed one's with "per": "auto"; components and units are checked.
  for (const [it, isNew, f] of touched) {
    const where = f.id ? `food ${f.id}` : `food ${f.ref}`
    if (it.components.length) {
      delete it.category // a recipe's error comes from its components
      for (const [j, c] of it.components.entries()) if (c.itemId) unitError(`${where}, component ${j + 1}`, c.itemId, c.unit)
      if (f.per === 'auto' || (f.per === undefined && isNew)) {
        const unit = f.unit ?? (it.unit || 'g')
        let [value, delta] = [0, 0]
        for (const c of it.components) {
          const food = c.itemId && foodOf(c.itemId, data)
          const k = food ? factor(c.unit, unit, food.units) : NaN
          ;[value, delta] = [value + c.amount * k, delta + c.amountDelta * k]
        }
        if (Number.isFinite(value) && value > 0) Object.assign(it, amountOf(+value.toPrecision(6), +delta.toPrecision(3)), { unit })
        else Object.assign(it, PORTIONS)
      }
    } else {
      if (isNew) for (const k of ['energy', 'proteins', 'carbohydrates', 'fat']) if (it.nutrients[k].value == null) errors.push(`${where}: needs ${k}`)
      if (!(it.amount > 0) || !it.unit) errors.push(`${where}: "per" and "unit" (what the nutrients are for) are required for a food without components`)
    }
  }
  // New foods that repeat one already there: that one instead.
  const newIds = new Set(refs.values())
  const repeatOf = new Map()
  for (const [it, isNew] of touched) {
    const same = isNew && t.items.find((o) => !newIds.has(o.id) && sameRow(o) === sameRow(it))
    if (same) repeatOf.set(it.id, same.id)
  }
  if (repeatOf.size) {
    t.items = t.items.filter((i) => !repeatOf.has(i.id))
    for (const [ref, id] of refs) if (repeatOf.has(id)) refs.set(ref, repeatOf.get(id))
    for (const i of t.items) for (const c of i.components ?? []) if (repeatOf.has(c.itemId)) c.itemId = repeatOf.get(c.itemId)
  }
  for (const [it, isNew, f] of touched) {
    if (repeatOf.has(it.id)) {
      lines.push(`food own:${repeatOf.get(it.id)}  ${label(it)}: already there, not added again`)
      continue
    }
    const food = foodOf(it.id, data)
    const n = nominal(it.id, food.amount, food.unit, data)
    const what = it.components.length ? `recipe of ${it.components.length}${it.madeAt ? `, made ${it.madeAt}` : ''}, ` : ''
    lines.push(`${isNew ? 'new' : 'changed'} food own:${it.id}  ${label(it)}  (${what}per ${fmt(food.amount, 1)} ${food.unit}: ${n ? macros(n) : '?'})`)
  }

  // Consumptions: new ones, and changes to ones there (`id: "log:…"`).
  const before = new Map()
  for (const l of t.logs) before.set(sameRow(l), (before.get(sameRow(l)) ?? 0) + 1)
  const grouped = new Map() // group name -> [log]
  const logged = [] // [log, isNew, c]
  for (const [i, c] of (batch.consumptions ?? []).entries()) {
    const where = c.id ? `consumption ${c.id}` : `consumption ${i + 1} (${c.food})`
    let log
    if (c.id) {
      log = t.logs.find((l) => `log:${l.id}` === c.id)
      if (!log) {
        errors.push(`${where}: no such consumption (shit.mjs day <date> lists them)`)
        continue
      }
    } else {
      for (const k of ['at', 'food', 'amount', 'delta', 'entryError']) if (c[k] === undefined) errors.push(`${where}: needs "${k}"${k === 'delta' ? ' (null: from the digits)' : k === 'entryError' ? " (null: the app's default)" : ''}`)
      log = { id: makeId(), unit: 'g' }
      t.logs.push(log)
    }
    if (c.user != null || !c.id) {
      const u = c.user != null ? userNamed(c.user) : batchUser
      if (!u) errors.push(`${where}: ${c.user != null ? `no user "${c.user}"` : 'needs the batch\'s "user"'}`)
      else log.userId = u.id
    }
    if (c.at !== undefined) log.datetime = iso(c.at) ?? (errors.push(`${where}: "at" needs a date, time and UTC offset, e.g. 2026-10-27T13:30:00-03:00`), log.datetime)
    if (c.food !== undefined) log.itemId = itemIdOf(c.food) ?? (errors.push(`${where}: unknown food ${c.food}`), log.itemId)
    if (c.amount !== undefined || c.delta !== undefined || c.unit !== undefined) {
      // A changed amount comes with its ± and unit: the old ones were for another amount.
      if (c.id && !(c.amount !== undefined && c.delta !== undefined && c.unit !== undefined)) errors.push(`${where}: changing the amount takes "amount", "delta" and "unit" together`)
      if (c.unit !== undefined) log.unit = c.unit
      const m = amountFields(c.amount ?? log.amountText ?? log.amount, c.delta !== undefined ? c.delta : log.amountDeltaAuto ? null : log.amountDelta, log.unit)
      if (m.error) errors.push(`${where}: amount: ${m.error}`)
      else Object.assign(log, m)
      if (!(log.amount > 0)) errors.push(`${where}: amount must be above 0`)
    }
    if (c.unit !== undefined) log.unit = c.unit
    if (c.entryError === null) delete log.entryError
    else if (c.entryError !== undefined) {
      log.entryError = c.entryError
      if (!(c.entryError >= 0 && c.entryError <= 1)) errors.push(`${where}: entryError is a fraction (0.1 = 10%)`)
    }
    // Spend category (consumptionForm.js): "food:out" or "food:home", null none; a new one left out takes its own food's,
    // else the last consumption of it's, else a reference food's, as the form's pick.
    if (c.spendCategory !== undefined) {
      const sc = c.spendCategory === null ? null : foodCategoryOf(c.spendCategory)
      if (c.spendCategory !== null && !sc) errors.push(`${where}: "spendCategory" is "food:out", "food:home", another Food ("food:luxuroid") or null`)
      if (sc) log.spendCategory = sc
      else delete log.spendCategory
    } else if (!c.id && log.itemId) {
      const own = t.items.find((i) => i.id === log.itemId)?.spendCategory
      const last = t.logs.filter((l) => l !== log && l.itemId === log.itemId && l.userId === log.userId).sort((a, b) => b.datetime.localeCompare(a.datetime))[0]?.spendCategory
      // A reference food's: homemade unless a dish, pastry or ice cream (external.js referenceSpendCategory).
      const sub = reference(log.itemId)?.subgroup
      const ref = sub && !/^(01|08|0000$|0705$|0709$)/.test(String(sub)) ? FOOD_HOME : undefined
      const sc = own ?? last ?? ref
      if (sc) log.spendCategory = sc
    }
    if (c.group === null) {
      delete log.groupId
      delete log.groupName
    } else if (c.group) grouped.set(c.group, [...(grouped.get(c.group) ?? []), log])
    if (log.itemId) unitError(where, log.itemId, log.unit)
    logged.push([log, !c.id, c])
  }
  // A group: one dish, counted as one in the breakdown. It joins a group of that name the user already has within 12 h
  // (or one a changed consumption is in); else its id follows from its name and first time.
  for (const [name, logs] of grouped) {
    const first = logs.map((l) => l.datetime).sort()[0]
    const there = logs.find((l) => l.groupId && l.groupName === name) ?? t.logs.find((l) => !logs.includes(l) && l.groupId &&
      l.groupName === name && l.userId === logs[0].userId && Math.abs(Date.parse(l.datetime) - Date.parse(first)) < 12 * 3600e3)
    const groupId = there?.groupId ?? `claude-${hex(await sha256(`${logs[0].userId}\n${name}\n${first}`)).slice(0, 12)}`
    for (const l of logs) Object.assign(l, { groupId, groupName: name })
  }
  // New consumptions repeating one already there: skipped (each there cancels one repeat; twice in the batch stays twice).
  for (const [log, isNew, c] of logged) {
    const n = isNew && before.get(sameRow(log))
    if (n) {
      before.set(sameRow(log), n - 1)
      t.logs.splice(t.logs.indexOf(log), 1)
      lines.push(`consumption ${c.at} ${c.food}: already there, not added again`)
      continue
    }
    const food = log.itemId && foodOf(log.itemId, data)
    const nut = food && nominal(log.itemId, log.amount, log.unit, data)
    const kcal = nut ? kcalOf(nut) : NaN
    const r = log.amountDelta / log.amount
    lines.push(`${isNew ? 'new' : 'changed'} log:${log.id}  ${log.datetime}  ${food?.name ?? '?'}  ${log.amount} ± ${log.amountDelta} ${log.unit}  ` +
      `ε ${Number.isFinite(log.entryError) ? `${Math.round(log.entryError * 100)}%` : 'default'}  ` +
      (nut ? `~${fmt(kcal)} kcal (amount alone: ${fmt(kcal * Math.max(0, 1 - r))}–${fmt(kcal * (1 + r))}), P ${fmt(nut.proteins, 1)} F ${fmt(nut.fat, 1)} C ${fmt(nut.carbohydrates, 1)}` : '?') +
      (log.groupId ? `  [${log.groupName ?? ''}]` : '') + (log.spendCategory ? `  spend ${log.spendCategory}` : ''))
  }

  // Body measurements (table `weights`, app/src/body.js): new ones, and changes to ones there (`id: "body:…"`). A value
  // is a number or its text ("20.0"), its ± from the digits as the app's form does, or {value, delta} with a typed ±.
  t.weights ??= []
  const bodyBefore = new Set(t.weights.map(sameRow))
  for (const [i, b] of (batch.body ?? []).entries()) {
    const where = b.id ? `body ${b.id}` : `body ${i + 1} (${b.at})`
    let row
    if (b.id) {
      row = t.weights.find((r) => `body:${r.id}` === b.id)
      if (!row) {
        errors.push(`${where}: no such body measurement (shit.mjs day <date> lists them)`)
        continue
      }
    } else {
      if (b.at === undefined || !b.values) errors.push(`${where}: needs "at" and "values"`)
      row = { id: makeId(), values: {} }
      t.weights.push(row)
    }
    if (b.user != null || !b.id) {
      const u = b.user != null ? userNamed(b.user) : batchUser
      if (!u) errors.push(`${where}: ${b.user != null ? `no user "${b.user}"` : 'needs the batch\'s "user"'}`)
      else row.userId = u.id
    }
    if (b.at !== undefined) row.datetime = iso(b.at) ?? (errors.push(`${where}: "at" needs a date, time and UTC offset`), row.datetime)
    for (const [k, v] of Object.entries(b.values ?? {})) {
      if (!BODY_FIELDS.includes(k)) errors.push(`${where}: unknown field "${k}" (known: ${BODY_FIELDS.join(', ')})`)
      else if (v === null) delete row.values[k]
      else {
        const m = typeof v === 'object' ? measured(v.value, v.delta) : measured(v)
        if (m.error) errors.push(`${where}: ${k}: ${m.error}`)
        else row.values[k] = m
      }
    }
    // Other measurements (`extra`, named per entry like a food's attributes): [{label, unit, value, delta}], the whole
    // list replaced; a ± left out is from the digits.
    if (b.extra !== undefined) {
      row.extra = (b.extra ?? []).map((x, j) => {
        const m = measured(x.value, x.delta)
        if (!String(x.label ?? '').trim()) errors.push(`${where}, extra ${j + 1}: needs a "label"`)
        if (m.error) errors.push(`${where}, extra ${j + 1}: ${m.error}`)
        return { label: String(x.label ?? '').trim(), unit: String(x.unit ?? '').trim(), ...m }
      })
      if (!row.extra.length) delete row.extra
    }
    if (!b.id && bodyBefore.has(sameRow(row))) {
      t.weights.splice(t.weights.indexOf(row), 1)
      lines.push(`body ${b.at}: already there, not added again`)
      continue
    }
    lines.push(`${b.id ? 'changed' : 'new'} body:${row.id}  ${row.datetime}  ${bodyText(row)}`)
  }

  // Temp notes marked done (taken care of) or not: `notes: [{ id: "note:…", done: true }]`.
  // Its `text` can change too, as on the Notes screen.
  for (const m of batch.notes ?? []) {
    const n = (t.notes ?? []).find((x) => `note:${x.id}` === m.id)
    if (!n) errors.push(`notes ${m.id}: no such temp note (shit.mjs notes lists them)`)
    else if (m.done !== undefined && typeof m.done !== 'boolean') errors.push(`notes ${m.id}: "done" is true or false`)
    else if (m.text !== undefined && typeof m.text !== 'string') errors.push(`notes ${m.id}: "text" is a string`)
    else {
      if (m.done) n.done = true
      else if (m.done === false) delete n.done
      if (m.text !== undefined) n.text = m.text.trim()
      lines.push(`note:${n.id}  ${n.datetime}  ${n.done ? 'done' : 'not done'}${m.text !== undefined ? `  text: ${JSON.stringify(n.text)}` : ''}`)
    }
  }

  // Users added or renamed (`users: [{ name }]`, `[{ id: "user:…", name }]`), as the Users screen.
  for (const m of batch.users ?? []) {
    const name = String(m.name ?? '').trim()
    if (!name) errors.push(`users ${m.id ?? '(new)'}: needs a "name"`)
    else if (t.users.some((u) => u.name === name && `user:${u.id}` !== m.id)) errors.push(`users: "${name}" is taken`)
    else if (m.id) {
      const u = t.users.find((x) => `user:${x.id}` === m.id)
      if (!u) errors.push(`users ${m.id}: no such user`)
      else lines.push(`user:${u.id}  "${u.name}" -> "${(u.name = name)}"`)
    } else {
      const u = { id: makeId(), name }
      t.users.push(u)
      lines.push(`new user:${u.id}  "${name}"`)
    }
  }

  // Settings (`config: { dayStart: "05:00", … }`, the Config screen's; the keys there are listed by
  // jq '.tables.config'): each given replaces its value, null removes it (back to the app's default).
  if (batch.config) {
    let row = t.config.find((r) => r.key === 'main')
    if (!row) t.config.push((row = { key: 'main', value: {} }))
    for (const [k, v] of Object.entries(batch.config)) {
      if (v !== null && typeof v !== 'string') errors.push(`config ${k}: a setting is stored as text ("true", "0.99")`)
      else {
        lines.push(`config ${k}: ${JSON.stringify(row.value[k] ?? null)} -> ${JSON.stringify(v)}`)
        if (v === null) delete row.value[k]
        else row.value[k] = v
      }
    }
  }

  // Money budgets (`budgets`; config row moneyBudgets, app/src/money.js saveBudget): a limit on money out in one
  // currency between two days, both included. `{ id: "budget:…", … }` changes the fields given.
  if (batch.budgets?.length) {
    let row = t.config.find((r) => r.key === 'moneyBudgets')
    if (!row) t.config.push((row = { key: 'moneyBudgets', value: [] }))
    const list = [...row.value]
    for (const m of batch.budgets) {
      let b
      if (m.id) {
        b = list.find((x) => `budget:${x.id}` === m.id)
        if (!b) {
          errors.push(`budgets ${m.id}: no such budget (shit.mjs money lists them)`)
          continue
        }
      } else {
        const u = m.user != null ? userNamed(m.user) : batchUser
        if (!u) errors.push(`budgets (new): ${m.user != null ? `no user "${m.user}"` : 'needs the batch\'s "user"'}`)
        list.push((b = { id: crypto.randomUUID(), userId: u?.id }))
      }
      const where = `budget:${b.id}`
      if (m.currency !== undefined || !m.id) b.currency = String(m.currency ?? '').trim().toUpperCase()
      if (m.limit !== undefined || !m.id) b.limit = Number(m.limit)
      if (m.from !== undefined || !m.id) b.from = m.from
      if (m.to !== undefined || !m.id) b.to = m.to
      if (!b.currency) errors.push(`${where}: needs a "currency"`)
      if (!(b.limit > 0)) errors.push(`${where}: "limit" is a number above 0`)
      if (!/^\d{4}-\d\d-\d\d$/.test(b.from ?? '') || !/^\d{4}-\d\d-\d\d$/.test(b.to ?? '') || b.to < b.from) errors.push(`${where}: "from" and "to" are days (YYYY-MM-DD), to not before from`)
      lines.push(`${m.id ? 'changed' : 'new'} ${where}  ${b.limit} ${b.currency}  ${b.from} – ${b.to}`)
    }
    row.value = list
  }

  // Targets changed (`targets: [{ id: "target:…", values: { caffeine: { max: 260 } } }]`): each nutrient's bounds
  // given replace its own (`null` removes the nutrient, a bound `null` removes that bound); the rest stays.
  t.targets ??= []
  for (const m of batch.targets ?? []) {
    let row
    if (m.id) {
      row = t.targets.find((x) => `target:${x.id}` === m.id)
      if (!row) {
        errors.push(`targets ${m.id}: no such target (jq '.tables.targets' lists them)`)
        continue
      }
    } else {
      // A new target, valid from `from` until the next one (the Targets screen's "new target").
      const u = m.user != null ? userNamed(m.user) : batchUser
      const validFrom = iso(m.from)
      if (!u) errors.push(`targets (new): ${m.user != null ? `no user "${m.user}"` : 'needs the batch\'s "user"'}`)
      if (!validFrom) errors.push(`targets (new): "from" needs a date, time and UTC offset`)
      row = { id: makeId(), userId: u?.id, validFrom, values: {} }
      t.targets.push(row)
    }
    if (m.id && m.from !== undefined) row.validFrom = iso(m.from) ?? (errors.push(`targets ${m.id}: "from" needs a date, time and UTC offset`), row.validFrom)
    const before = JSON.stringify(row.values)
    for (const [k, v] of Object.entries(m.values ?? {})) {
      if (v === null) delete row.values[k]
      else if (typeof v !== 'object' || Object.keys(v).some((b) => b !== 'min' && b !== 'max')) errors.push(`targets ${m.id}: ${k} needs { min, max }`)
      else {
        const range = { ...row.values[k] }
        for (const [b, n] of Object.entries(v)) {
          if (n === null) delete range[b]
          else if (!Number.isFinite(n)) errors.push(`targets ${m.id}: ${k}.${b} needs a number`)
          else range[b] = n
        }
        row.values[k] = range
      }
    }
    lines.push(`${m.id ? '' : 'new '}target:${row.id}  from ${row.validFrom}  ${m.id ? `${before} -> ` : ''}${JSON.stringify(row.values)}`)
  }

  // --- Money (app/src/money.js): a + or − of a bucket nobody else is in changes in place (money.js canEdit); a move,
  // or anything of a shared bucket, is cancelled (`cancel`) instead. ---
  t.buckets ??= []
  t.money ??= []
  const bucketOf = (s, where) => {
    const b = t.buckets.find((x) => `bucket:${x.id}` === s || fold(x.name) === fold(s))
    if (!b) errors.push(`${where}: no bucket "${s}" (${t.buckets.filter((x) => !x.gone).map((x) => `"${x.name}"`).join(', ')})`)
    else if (memberIds(b).length > 1) errors.push(`${where}: "${b.name}" is shared; enter its money in the app`)
    return b
  }
  const currencyIn = (b, c, where) => {
    const cur = String(c ?? '').trim().toUpperCase()
    if (b && !(b.currencies ?? []).includes(cur)) errors.push(`${where}: "${b.name}" holds ${(b.currencies ?? []).join(', ')}, not "${c}"`)
    return cur
  }
  const moneyLine = (e) => moneyLineOf(e, t)
  const addMoney = (row, where) => {
    if (t.money.some((e) => sameRow({ ...e, transfer: e.transfer && { counterpart: e.transfer.counterpart } }) ===
      sameRow({ ...row, transfer: row.transfer && { counterpart: row.transfer.counterpart } }))) {
      lines.push(`skipped (already there) ${where}`)
      return false
    }
    t.money.push(row)
    lines.push(`new money:${row.id}  ${row.datetime}  ${moneyLine(row)}`)
    return true
  }
  // What money went out on (`category`, `item`), or money in paid back (counted off that category's spending):
  // {category, product}, as the app's sheet makes them.
  function boughtOf(m, amount, where) {
    if (m.category == null && m.item == null) return { category: null, product: null }
    // Food is two built-in categories now (money.js FOOD_OUT, FOOD_HOME): plain "food" is the old one, kept on old
    // entries only, so a batch says which.
    const plain = m.category == null || ['food', 'alimento', 'comida'].includes(fold(m.category))
    if (plain) errors.push(`${where}: "category" is "food:out" (eaten outside) or "food:home" (homemade, groceries), or one of the user's`)
    const category = plain ? FOOD_OUT : foodCategoryOf(m.category) ?? String(m.category).trim()
    const it = m.item ?? {}
    const q = it.amount == null ? null : Number(it.amount)
    if (q != null && !(q > 0)) errors.push(`${where}: the item's "amount" is a number above 0`)
    if (isFoodCategory(category)) {
      const itemId = it.food != null ? itemIdOf(it.food) : null
      if (it.food != null && !itemId) errors.push(`${where}: no food "${it.food}"`)
      const label = itemId ? moneyLabel(itemId, data) : String(it.label ?? '').trim()
      if (m.item != null && !label) errors.push(`${where}: Food's item needs a "food" (or a "label")`)
      return { category, product: label ? { itemId: itemId ?? null, label, amount: q, unit: String(it.unit ?? (q != null ? 'g' : '')).trim() } : null }
    }
    const label = String(it.label ?? '').trim()
    return { category, product: label || q != null ? { itemId: null, label, amount: q, unit: String(it.unit ?? '').trim() } : null }
  }
  // A change (`id`: "money:…"): the fields given; `category: null` takes its category and item off.
  function changeMoney(m) {
    const where = `money ${m.id}`
    const e = t.money.find((x) => `money:${x.id}` === m.id)
    if (!e) return errors.push(`${where}: no such money entry (shit.mjs money lists them)`)
    if (e.transfer || e.kind || e.cancels || t.money.some((x) => x.cancels === e.id)) {
      return errors.push(`${where}: only a + or −, neither cancelled nor cancelling, changes; a move is cancelled and made again`)
    }
    const was = t.buckets.find((x) => x.id === e.bucketId)
    if (was && memberIds(was).length > 1) return errors.push(`${where}: "${was.name}" is shared: its entries are cancelled, not changed`)
    const row = { ...e }
    const b = m.bucket != null ? bucketOf(m.bucket, where) : was
    if (b) row.bucketId = b.id
    if (m.at != null) {
      const d = iso(m.at)
      if (!d) errors.push(`${where}: "at" needs a date, time and UTC offset`)
      else row.datetime = d
    }
    if (m.amount != null) {
      const a = Number(m.amount)
      if (!Number.isFinite(a) || a === 0) errors.push(`${where}: "amount" is a number, − out, + in`)
      else row.amount = a
    }
    if (m.currency != null || m.bucket != null) row.currency = currencyIn(b, m.currency ?? row.currency, where)
    if (m.note != null) row.note = String(m.note).trim()
    if (m.opening != null) {
      if (m.opening) row.opening = true
      else delete row.opening
    }
    if ('category' in m || 'item' in m) {
      delete row.category
      row.product = null
      if (m.category !== null) Object.assign(row, Object.fromEntries(Object.entries(boughtOf(m, row.amount, where)).filter(([k, v]) => k === 'product' || v)))
      // Between two Foods the food stays, as the app's sheet keeps it, unless the batch gives another.
      const was = e.category ?? (e.product ? FOOD_CATEGORY : null)
      if (!('item' in m) && row.category && isFoodCategory(row.category) && was && isFoodCategory(was)) row.product = e.product
    }
    if (row.opening) { delete row.category; row.product = null; delete row.among }
    if (row.amount > 0) delete row.among
    if (row.opening && ('category' in m || 'item' in m) && m.category !== null) errors.push(`${where}: an opening balance has no category or item`)
    t.money[t.money.indexOf(e)] = row
    lines.push(`changed money:${e.id}  ${moneyLine(e)}  ->  ${moneyLine(row)}`)
  }
  for (const m of batch.money ?? []) {
    if (m.id != null) { changeMoney(m); continue }
    const where = `money ${m.at ?? '(no time)'} ${m.bucket ?? '(no bucket)'}`
    const u = m.user != null ? userNamed(m.user) : batchUser
    if (!u) errors.push(`${where}: ${m.user != null ? `no user "${m.user}"` : 'needs the batch\'s "user"'}`)
    const datetime = iso(m.at)
    if (!datetime) errors.push(`${where}: "at" needs a date, time and UTC offset`)
    const b = bucketOf(m.bucket, where)
    const amount = Number(m.amount)
    if (!Number.isFinite(amount) || amount === 0) errors.push(`${where}: "amount" is a number, − out, + in`)
    const currency = currencyIn(b, m.currency, where)
    const { category, product } = boughtOf(m, amount, where)
    const opening = !!m.opening
    if (opening && category) errors.push(`${where}: an opening balance has no category or item`)
    if (u && datetime && b && Number.isFinite(amount)) {
      addMoney({ id: makeId(), bucketId: b.id, datetime, currency, amount, note: String(m.note ?? '').trim(),
        by: u.id, ...(category && { category }), product, ...(opening && { opening }) }, where)
    }
  }
  // A Food made by a batch ("food:luxuroid") is kept with the categories made (config row moneyCategories, money.js
  // addCategory), so the app's pickers offer it.
  {
    const used = new Set([...t.money.map((e) => e.category), ...t.logs.map((l) => l.spendCategory), ...t.items.map((i) => i.spendCategory)]
      .filter((c) => c && isFoodCategory(c) && ![FOOD_CATEGORY, FOOD_OUT, FOOD_HOME].includes(c)))
    let row = t.config.find((r) => r.key === 'moneyCategories')
    const made = row?.value ?? []
    const add = [...used].filter((c) => !made.some((x) => x.toLowerCase() === c.toLowerCase()))
    if (add.length) {
      if (!row) t.config.push((row = { key: 'moneyCategories', value: [] }))
      row.value = [...made, ...add]
      lines.push(`categories made: ${add.join(', ')}`)
    }
  }
  // Moves (`moves`): out of one bucket, into another or the same one (an exchange), as the app's move sheet.
  for (const m of batch.moves ?? []) {
    const where = `move ${m.at ?? '(no time)'} ${m.from} -> ${m.to}`
    const u = m.user != null ? userNamed(m.user) : batchUser
    if (!u) errors.push(`${where}: ${m.user != null ? `no user "${m.user}"` : 'needs the batch\'s "user"'}`)
    const datetime = iso(m.at)
    if (!datetime) errors.push(`${where}: "at" needs a date, time and UTC offset`)
    const a = bucketOf(m.from, where), b = bucketOf(m.to, where)
    const out = Number(m.out?.amount), inn = Number(m.in?.amount ?? m.out?.amount)
    if (!(out > 0) || !(inn > 0)) errors.push(`${where}: "out" and "in" are { amount (above 0), currency }`)
    const oc = currencyIn(a, m.out?.currency, where), ic = currencyIn(b, m.in?.currency ?? m.out?.currency, where)
    if (a && a === b && oc === ic) errors.push(`${where}: within one bucket, two different currencies`)
    if (u && datetime && a && b && out > 0 && inn > 0) {
      const id = crypto.randomUUID(), base = { datetime, note: String(m.note ?? '').trim(), by: u.id }
      if (addMoney({ id: makeId(), ...base, bucketId: a.id, currency: oc, amount: -out, transfer: { id, counterpart: b.name } }, where)) {
        t.money.push({ id: makeId(), ...base, bucketId: b.id, currency: ic, amount: inn, transfer: { id, counterpart: a.name } })
        lines.push(`new money:${t.money.at(-1).id}  ${datetime}  ${moneyLine(t.money.at(-1))}`)
      }
    }
  }
  // Cancelled (`cancel: ["money:…"]`): an entry reversing it (a move: both sides), as the app's cancelEntry.
  for (const id of batch.cancel ?? []) {
    const e = t.money.find((x) => `money:${x.id}` === id)
    if (!e) errors.push(`cancel ${id}: no such money entry (shit.mjs money lists them)`)
    else if (e.cancels || t.money.some((x) => x.cancels === e.id)) errors.push(`cancel ${id}: already a cancellation, or cancelled`)
    else if (!e.amount) errors.push(`cancel ${id}: a shared bucket's mark; use the app`)
    else {
      const by = batchUser?.id ?? e.by
      for (const s of e.transfer ? t.money.filter((x) => x.transfer?.id === e.transfer.id && !x.cancels) : [e]) {
        const row = { id: makeId(), bucketId: s.bucketId, datetime: new Date().toISOString(), currency: s.currency, amount: -s.amount,
          note: '', by, cancels: s.id, ...(s.transfer && { transfer: { id: s.transfer.id, counterpart: s.transfer.counterpart } }) }
        t.money.push(row)
        lines.push(`cancelled money:${s.id} with money:${row.id}  ${moneyLine(s)}`)
      }
    }
  }

  // --- Exercise (app/src/exercise.js): sets, by exercise (own or a reference database's), and sessions. ---
  t.sets ??= []
  t.sessions ??= []
  for (const s of batch.sets ?? []) {
    const where = s.id ? `set ${s.id}` : `set ${s.at ?? '(no time)'} ${s.exercise ?? ''}`
    let row
    if (s.id) {
      row = t.sets.find((x) => `set:${x.id}` === s.id)
      if (!row) {
        errors.push(`${where}: no such set`)
        continue
      }
    } else {
      const u = s.user != null ? userNamed(s.user) : batchUser
      if (!u) errors.push(`${where}: ${s.user != null ? `no user "${s.user}"` : 'needs the batch\'s "user"'}`)
      row = { id: null, userId: u?.id, exerciseId: null, datetime: null, values: {} }
    }
    if (s.at !== undefined || !s.id) row.datetime = iso(s.at) ?? (errors.push(`${where}: "at" needs a date, time and UTC offset`), row.datetime)
    if (s.exercise !== undefined || !s.id) {
      const ex = exerciseOf(s.exercise, t)
      if (!ex) errors.push(`${where}: no exercise "${s.exercise}" (shit.mjs exercises <words> finds them)`)
      else row.exerciseId = ex.id
    }
    const ex = exerciseOf(row.exerciseId, t)
    if (ex && s.values) {
      const rows = setRowsOf(ex)
      const values = s.id ? { ...row.values } : {}
      for (const [k, v] of Object.entries(s.values)) {
        const r = rows.find((x) => x.key === k || fold(x.label) === fold(k))
        if (!r) errors.push(`${where}: ${ex.name} has no "${k}" (it has: ${rows.map((x) => x.label).join(', ')})`)
        else if (v === null) delete values[r.key]
        else {
          const typed = v && typeof v === 'object'
          const x = setValue(typed ? v.value : v, typed ? v.delta : null, r)
          if (x.error) errors.push(`${where}: ${r.label}: ${x.error}`)
          else values[r.key] = x
        }
      }
      // A field left out takes its default, as the app's editor (a reference exercise's added weight: 0).
      for (const r of rows) if (!s.id && r.default != null && !values[r.key]) values[r.key] = setValue(r.default, null, r)
      if (!Object.keys(values).length) errors.push(`${where}: give at least one value`)
      row.values = values
    } else if (!s.id) errors.push(`${where}: needs "values"`)
    if (!s.id && row.userId && row.exerciseId && row.datetime) {
      if (t.sets.some((x) => sameRow(x) === sameRow({ ...row, id: undefined }))) {
        lines.push(`skipped (already there) ${where}`)
        continue
      }
      row.id = makeId()
      t.sets.push(row)
    }
    if (row.id) lines.push(`${s.id ? 'changed' : 'new'} set:${row.id}  ${row.datetime}  ${ex?.name ?? '?'}  ${setText(row, ex)}`)
  }
  for (const s of batch.sessions ?? []) {
    const where = s.id ? `session ${s.id}` : `session ${s.start ?? '(no start)'}`
    let row
    if (s.id) {
      row = t.sessions.find((x) => `session:${x.id}` === s.id)
      if (!row) {
        errors.push(`${where}: no such session`)
        continue
      }
    } else {
      const u = s.user != null ? userNamed(s.user) : batchUser
      if (!u) errors.push(`${where}: ${s.user != null ? `no user "${s.user}"` : 'needs the batch\'s "user"'}`)
      row = { id: null, userId: u?.id, name: '', start: null, end: null, effort: null }
    }
    if (s.name !== undefined) row.name = String(s.name ?? '').trim()
    if (s.start !== undefined || !s.id) row.start = iso(s.start) ?? (errors.push(`${where}: "start" needs a date, time and UTC offset`), row.start)
    if (s.end !== undefined) row.end = s.end === null ? null : iso(s.end) ?? (errors.push(`${where}: "end" needs a date, time and UTC offset, or null (running)`), row.end)
    if (s.effort !== undefined) {
      if (s.effort === null) row.effort = null
      else {
        const x = setValue(s.effort, null, { label: 'effort', effort: 'rpe', measure: true })
        if (x.error || x.value < 0 || x.value > 10) errors.push(`${where}: "effort" is a session RPE, 0–10`)
        else row.effort = { value: x.value, text: x.text, delta: x.delta }
      }
    }
    if (row.end && row.start && row.end <= row.start) errors.push(`${where}: the end must be after the start`)
    const others = t.sessions.filter((x) => x !== row && x.userId === row.userId)
    if (!row.end && others.some((x) => !x.end)) errors.push(`${where}: another session is running`)
    const clash = row.start && others.find((x) => (!row.end || x.start < row.end) && (!x.end || x.end > row.start))
    if (clash) errors.push(`${where}: overlaps session:${clash.id} "${clash.name}" ${clash.start} – ${clash.end ?? 'running'}`)
    if (!s.id && row.userId && row.start) {
      row.id = makeId()
      t.sessions.push(row)
    }
    if (row.id) lines.push(`${s.id ? 'changed' : 'new'} session:${row.id}  ${row.start} – ${row.end ?? 'running'}  "${row.name}"${row.effort ? `  RPE ${row.effort.text}` : ''}`)
  }

  // Deletions, after the rest: a food still used (by a consumption or a recipe, after this batch) stays.
  for (const id of batch.delete ?? []) {
    if (id.startsWith('body:')) {
      const i = t.weights.findIndex((r) => `body:${r.id}` === id)
      if (i < 0) errors.push(`delete ${id}: no such body measurement`)
      else lines.push(`deleted ${id}  ${t.weights[i].datetime}  ${bodyText(t.weights[i])}`)
      if (i >= 0) t.weights.splice(i, 1)
    } else if (id.startsWith('log:')) {
      const i = t.logs.findIndex((l) => `log:${l.id}` === id)
      if (i < 0) errors.push(`delete ${id}: no such consumption`)
      else lines.push(`deleted ${id}  ${t.logs[i].datetime}  ${foodOf(t.logs[i].itemId, data)?.name ?? '?'}  ${t.logs[i].amount} ${t.logs[i].unit}`)
      if (i >= 0) t.logs.splice(i, 1)
    } else if (id.startsWith('own:')) {
      const it = t.items.find((i) => `own:${i.id}` === id)
      const users = it && [...t.logs.filter((l) => l.itemId === it.id).map((l) => `log:${l.id}`),
        ...t.items.filter((o) => o.components?.some((c) => c.itemId === it.id)).map((o) => `own:${o.id}`)]
      if (!it) errors.push(`delete ${id}: no such own food`)
      else if (users.length) errors.push(`delete ${id}: still used by ${users.slice(0, 5).join(', ')}${users.length > 5 ? ` and ${users.length - 5} more` : ''}`)
      else {
        t.items.splice(t.items.indexOf(it), 1)
        lines.push(`deleted ${id}  ${label(it)}`)
      }
    } else if (id.startsWith('note:')) {
      const i = (t.notes ?? []).findIndex((r) => `note:${r.id}` === id)
      if (i < 0) errors.push(`delete ${id}: no such temp note`)
      else lines.push(`deleted ${id}  ${t.notes[i].datetime}  ${JSON.stringify(t.notes[i].text)}`)
      if (i >= 0) t.notes.splice(i, 1)
    } else if (id.startsWith('target:')) {
      const i = (t.targets ?? []).findIndex((r) => `target:${r.id}` === id)
      if (i < 0) errors.push(`delete ${id}: no such target`)
      else lines.push(`deleted ${id}  from ${t.targets[i].validFrom}  ${JSON.stringify(t.targets[i].values)}`)
      if (i >= 0) t.targets.splice(i, 1)
    } else if (id.startsWith('set:')) {
      const i = t.sets.findIndex((r) => `set:${r.id}` === id)
      if (i < 0) errors.push(`delete ${id}: no such set`)
      else lines.push(`deleted ${id}  ${t.sets[i].datetime}  ${exerciseOf(t.sets[i].exerciseId, t)?.name ?? '?'}`)
      if (i >= 0) t.sets.splice(i, 1)
    } else if (id.startsWith('session:')) {
      const i = t.sessions.findIndex((r) => `session:${r.id}` === id)
      if (i < 0) errors.push(`delete ${id}: no such session`)
      else lines.push(`deleted ${id}  ${t.sessions[i].start}  "${t.sessions[i].name}" (its sets stay, in no session)`)
      if (i >= 0) t.sessions.splice(i, 1)
    } else if (id.startsWith('budget:')) {
      const row = t.config.find((r) => r.key === 'moneyBudgets')
      const i = row?.value.findIndex((b) => `budget:${b.id}` === id) ?? -1
      if (i < 0) errors.push(`delete ${id}: no such budget`)
      else {
        lines.push(`deleted ${id}  ${row.value[i].limit} ${row.value[i].currency}  ${row.value[i].from} – ${row.value[i].to}`)
        row.value = row.value.filter((_, j) => j !== i)
      }
    } else if (id.startsWith('money:')) errors.push(`delete ${id}: money is cancelled, not deleted: "cancel": ["${id}"]`)
    else errors.push(`delete ${id}: give own:<id>, log:<id>, body:<id>, target:<id>, note:<id>, set:<id> or session:<id>`)
  }
  return { data, lines, errors }
}

async function push(file, dryRun) {
  const batch = JSON.parse(fs.readFileSync(file, 'utf8'))
  await sync({ summary: false })
  const { data, lines, errors } = await applyBatch(batch, localData())
  if (errors.length) die(`Not applied:\n${errors.map((e) => `- ${e}`).join('\n')}`)
  for (const l of lines) console.log(l)
  const days = new Map()
  for (const l of data.tables.logs) {
    if (!lines.some((x) => x.includes(`log:${l.id}`))) continue
    const n = nominal(l.itemId, l.amount, l.unit, data)
    days.set(l.datetime.slice(0, 10), (days.get(l.datetime.slice(0, 10)) ?? 0) + (n ? kcalOf(n) : 0))
  }
  for (const [d, kcal] of days) console.log(`${d}: ~${fmt(kcal)} kcal nominal in this batch (UTC date; the app's day starts at its day-start time)`)
  if (dryRun) return console.log('(dry run: nothing applied)')
  writeJson(LOCAL_FILE, data)
  try {
    await sync({ summary: false })
  } catch (e) {
    die(`Applied to ${rel(LOCAL_FILE)} but not uploaded: ${e.message}\nshit.mjs sync uploads it (don't push the batch again).`)
  }
  console.log("The app gets it at its next sync (a few seconds after it's opened, or within 15 minutes while open).")
}

// --- Conflict copies (app/src/backup.js sendConflictCopy; the server keeps the newest 2) ---------------------------

/** Uploads a conflict's copy, best effort (a server without conflict copies answers 404). */
async function sendConflictCopy(keys, copy) {
  try {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    await request(BASE, 'PUT', `/backup/${keys.id}/conflicts/${id}`, { keys, body: await encrypt(keys.aesKey, JSON.stringify(copy)) })
  } catch (e) {
    console.error(`Conflict copy not uploaded: ${e.message}`)
  }
}

/** Lists the conflict copies on the server, saves them (or the one asked for) and says what each conflict was. */
async function copiesCmd([only]) {
  const keys = await keysOf(secret())
  const { copies } = await (await request(BASE, 'GET', `/backup/${keys.id}/conflicts`, { keys })).json()
  if (!copies.length) return console.log('No conflict copies on the server.')
  fs.mkdirSync(COPIES_DIR, { recursive: true, mode: 0o700 })
  for (const c of copies.filter((c) => !only || c.id === only)) {
    const res = await request(BASE, 'GET', `/backup/${keys.id}/conflicts/${c.id}`, { keys })
    const copy = JSON.parse(await decrypt(keys.aesKey, new Uint8Array(await res.arrayBuffer())))
    const file = path.join(COPIES_DIR, `${c.id}.json`)
    writeJson(file, copy)
    console.log(`${c.id}  uploaded ${c.uploaded}  from ${copy.device}  base ${copy.base.version} → backup ${copy.cloud.version}  saved to ${rel(file)}`)
    for (const k of copy.conflicts) {
      const what = k.local && k.cloud ? differingFields(k.local, k.cloud).join(', ') : k.local ? 'deleted in the backup' : 'deleted on the device'
      console.log(`  ${k.t}:${k.key}  ${what}`)
    }
  }
}

// --- Money and exercises at a glance ----------------------------------------------------------------------------------

/** The buckets with their balances, then the last `days` days' entries (default 7), with their ids. */
function moneyCmd(args) {
  const days = Number(args.find((a) => /^\d+$/.test(a)) ?? 7)
  const min = offsetOf(args.find((a) => /^[+-]\d\d:\d\d$/.test(a)) ?? '') ?? -new Date().getTimezoneOffset()
  const t = localData().tables
  const cats = t.config.find((r) => r.key === 'moneyCategories')?.value ?? []
  for (const b of (t.buckets ?? []).filter((b) => !b.gone)) {
    const bal = {}
    for (const e of t.money.filter((e) => e.bucketId === b.id && e.amount)) bal[e.currency] = (bal[e.currency] ?? 0) + e.amount
    console.log(`bucket:${b.id}  "${b.name}"${b.archived ? ' (archived)' : ''}${memberIds(b).length > 1 ? ' (shared)' : ''}  ${b.currencies.map((c) => `${Math.round((bal[c] ?? 0) * 100) / 100} ${c}`).join(', ')}`)
  }
  console.log(`Categories: food (built in)${cats.length ? `, ${cats.join(', ')}` : ''}`)
  for (const b of t.config.find((r) => r.key === 'moneyBudgets')?.value ?? []) console.log(`budget:${b.id}  ${b.limit} ${b.currency}  ${b.from} – ${b.to}`)
  const since = Date.now() - days * 864e5
  for (const e of (t.money ?? []).filter((e) => e.amount && Date.parse(e.datetime) >= since).sort((a, b) => a.datetime.localeCompare(b.datetime))) {
    console.log(`money:${e.id}  ${atOffset(e.datetime, min)}  ${moneyLineOf(e, t)}`)
  }
}

/** Exercises (own and the reference databases') matching the words, with their fields. */
function exercisesCmd(args) {
  const t = localData().tables
  const qs = args.map(fold)
  const own = t.exercises ?? []
  const hits = [...own, ...referenceExercises('en')].filter((e) => qs.every((q) => fold(`${e.name} ${(e.attributes ?? []).map(([, v]) => v).join(' ')} ${e.id}`).includes(q)))
  const used = new Map()
  for (const s of t.sets ?? []) used.set(s.exerciseId, (used.get(s.exerciseId) ?? 0) + 1)
  hits.sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0))
  for (const e of hits.slice(0, 15)) {
    console.log(`${own.includes(e) ? `ex:${e.id}` : e.id}  ${moneyLabelOf(e)}  fields: ${setRowsOf(e).map((r) => `${r.label}${r.unit ? ` (${r.unit})` : ''}${r.default != null ? ` [default ${r.default}]` : ''}`).join(', ')}${used.get(e.id) ? `; ${used.get(e.id)} sets` : ''}`)
  }
  if (!hits.length) console.log('No exercise with all those words.')
}
const moneyLabelOf = (e) => [e.name, ...(e.attributes ?? []).map(([k, v]) => `${k}: ${v}`)].join(' · ')

const [cmd, ...args] = process.argv.slice(2)
try {
  if (cmd === 'secret') {
    const s = args[0]?.trim().match(/(?:secret=)?([A-Za-z0-9_-]{43})$/)?.[1]
    if (!s) die("That isn't a backup secret or link.")
    writeJson(SECRET_FILE, `${s}\n`)
    console.log(`Saved to ${rel(SECRET_FILE)}`)
  } else if (cmd === 'sync' || cmd === 'pull') await sync()
  else if (cmd === 'find' && args.length) find(args)
  else if (cmd === 'show' && args[0]) show(args[0])
  else if (cmd === 'day') day(args[0], args[1])
  else if (cmd === 'notes') await notes(args)
  else if (cmd === 'money') moneyCmd(args)
  else if (cmd === 'exercises') exercisesCmd(args)
  else if (cmd === 'push' && args[0]) await push(args[0], args.includes('--dry-run'))
  else if (cmd === 'conflicts') conflictsCmd()
  else if (cmd === 'resolve') await resolve(Number(args[0]), args[1])
  else if (cmd === 'copies') await copiesCmd(args)
  else die('Usage: shit.mjs secret <s> | sync | find <words…> | show <id> | day <date> [±HH:MM] | notes [--all] [±HH:MM] | money [<days>] [±HH:MM] | exercises <words…> | push <batch.json> [--dry-run] | conflicts | resolve <n> here|backup | copies [<id>]')
} catch (e) {
  die(e.message)
}
