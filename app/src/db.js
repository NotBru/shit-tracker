import Dexie from 'dexie'
import { deltaFromInput, isCountUnit } from './nutrients'
import { formatDateTime } from './time'
import { bodyValues, fieldsToExtra } from './body'
import { t } from './i18n'
import { upgradeItem, upgradeTarget, upgradeTables } from './upgrade'

export const db = new Dexie('shit-tracker')

// The schema's versions, recorded so they apply to `db` and to the database of the app's old name (moveOldDatabase).
const versions = []
function version(n) {
  const v = { n }
  versions.push(v)
  const api = { stores: (s) => ((v.stores = s), api), upgrade: (f) => ((v.upgrade = f), api) }
  return api
}
function defineSchema(d) {
  for (const { n, stores, upgrade } of versions) {
    const v = d.version(n).stores(stores)
    if (upgrade) v.upgrade(upgrade)
  }
  return d
}

// v1 had separate ingredients / recipes / concoctions tables.
version(1).stores({
  ingredients: '++id, name',
  recipes: '++id, name',
  concoctions: '++id, name, madeAt',
  conversions: '++id, itemKey',
  logs: '++id, datetime',
  config: 'key',
})

// v2 merges them into one `items` table (see docs/execution/2026-10-15-unified-items.md).
version(2)
  .stores({ items: '++id, name' })
  .upgrade(async (tx) => {
    const old = {}
    for (const t of ['ingredients', 'recipes', 'concoctions', 'conversions', 'logs']) old[t] = await tx.table(t).toArray()
    const { items, logs, conversions } = migrateV1(old)
    await tx.table('items').bulkAdd(items)
    await tx.table('logs').clear()
    await tx.table('logs').bulkAdd(logs)
    await tx.table('conversions').clear()
    await tx.table('conversions').bulkAdd(conversions)
  })

version(3).stores({ ingredients: null, recipes: null, concoctions: null })

// v4: automatic Δ changed from half a unit of the last digit to one unit (see docs/execution).
version(4).stores({}).upgrade((tx) => tx.table('items').toCollection().modify(refreshAutoDeltas))

/** Recompute automatic Δs from the typed text (keeps old data and old exports in line with deltaFromInput). */
export function refreshAutoDeltas(item) {
  for (const n of Object.values(item.nutrients ?? {})) {
    if (n.deltaAuto && n.text) n.delta = deltaFromInput(n.text)
  }
  return item
}

// v5: unit conversions move into each food (`item.units`); conversions for "any item" are dropped.
version(5).stores({}).upgrade(async (tx) => {
  const conversions = await tx.table('conversions').toArray()
  const items = moveConversions(await tx.table('items').toArray(), conversions)
  await tx.table('items').bulkPut(items)
})

version(6).stores({ conversions: null })

/** Attach each food-specific conversion to its food as a unit; generic ones are dropped. */
export function moveConversions(items, conversions = []) {
  return items.map((item) => {
    const key = itemKey(item)
    const own = conversions
      .filter((c) => (c.itemId != null ? c.itemId === item.id : c.itemKey && c.itemKey === key))
      .map(({ fromAmount, fromUnit, toAmount, toUnit }) => ({ fromAmount, fromUnit, toAmount, toUnit }))
    return { ...item, units: [...(item.units ?? []), ...own] }
  })
}

// v7: targets get their own table, each valid from its timestamp until the next one (design.md: Targets screen).
version(7)
  .stores({ targets: '++id, validFrom' })
  .upgrade(async (tx) => {
    const row = await tx.table('config').get('main')
    const first = await tx.table('logs').orderBy('datetime').first()
    const target = targetFromOldConfig(row?.value, first?.datetime)
    if (target) await tx.table('targets').add(target)
    if (row?.value?.targets) {
      const { targets, ...rest } = row.value
      await tx.table('config').put({ key: 'main', value: rest })
    }
  })

/** Old config `targets: {energy, proteins, …}` -> a target valid since the first consumption (or now). */
export function targetFromOldConfig(config, firstDatetime) {
  const values = Object.fromEntries(
    Object.entries(config?.targets ?? {}).filter(([, v]) => v != null && Number.isFinite(v)),
  )
  if (!Object.keys(values).length) return null
  return { validFrom: firstDatetime ?? new Date().toISOString(), values }
}

// v8: a target value becomes a range {min?, max?}. An old single value v becomes 0.9v–1.1v, which is what the
// dashboard used to count as "on target".
version(8).stores({}).upgrade((tx) => tx.table('targets').toCollection().modify(targetToRange))

export function targetToRange(target) {
  const r = (x) => Math.round(x * 1000) / 1000
  for (const [k, v] of Object.entries(target.values ?? {})) {
    if (typeof v === 'number') target.values[k] = { min: r(v * 0.9), max: r(v * 1.1) }
  }
  return target
}

// v9: every amount's error defaults from its digits, like nutrient values. Amounts also keep their typed text
// (precision) and an "auto" flag. An explicit Δ > 0 stays; 0/none becomes the digits default, except where the
// amount is divided by (per amount, units) and ±digits would reach 0 ("1 slice"): those stay exact.
version(9).stores({}).upgrade(async (tx) => {
  await tx.table('items').toCollection().modify(itemAmountDeltas)
  await tx.table('logs').toCollection().modify(logAmountDeltas)
})

function autoAmount(o, val, delta, auto, text, divisor) {
  if (!o || !Number.isFinite(o[val]) || o[auto] != null) return
  o[text] = String(o[val])
  if (o[delta] > 0) {
    o[auto] = false
    return
  }
  const d = deltaFromInput(o[text]) || 0
  if (divisor && d >= o[val]) Object.assign(o, { [delta]: 0, [auto]: false })
  else Object.assign(o, { [delta]: d, [auto]: true })
}

export function itemAmountDeltas(item) {
  autoAmount(item, 'amount', 'amountDelta', 'amountDeltaAuto', 'amountText', true)
  for (const u of item.units ?? []) {
    autoAmount(u, 'fromAmount', 'fromDelta', 'fromDeltaAuto', 'fromText', true)
    autoAmount(u, 'toAmount', 'toDelta', 'toDeltaAuto', 'toText', true)
  }
  for (const c of item.components ?? []) autoAmount(c, 'amount', 'amountDelta', 'amountDeltaAuto', 'amountText', false)
  return item
}

export function logAmountDeltas(log) {
  autoAmount(log, 'amount', 'amountDelta', 'amountDeltaAuto', 'amountText', false)
  return log
}

// v10: users. Consumptions and targets belong to a user; foods and config are shared. Existing data goes to a
// default user (see docs/execution/2026-10-15-users.md).
export const DEFAULT_USER = { id: 1, name: 'Default' }
version(10)
  .stores({ users: '++id, name', logs: '++id, datetime, [userId+datetime]', targets: '++id, validFrom, userId' })
  .upgrade(async (tx) => {
    await tx.table('users').add({ ...DEFAULT_USER })
    await tx.table('logs').toCollection().modify((l) => { l.userId = DEFAULT_USER.id })
    await tx.table('targets').toCollection().modify((t) => { t.userId = DEFAULT_USER.id })
  })
// A new database starts with the default user too.
db.on('populate', (tx) => tx.table('users').add({ ...DEFAULT_USER, id: makeId(DEFAULT_USER.id) }))

// v11: amounts in counted units ("u") default to an exact count: their automatic Δ becomes 0. Explicit Δs stay.
version(11).stores({}).upgrade(async (tx) => {
  await tx.table('items').toCollection().modify(countUnitDeltas)
  await tx.table('logs').toCollection().modify(countUnitDeltas)
})

/** Zero the automatic Δ of every amount in a counted unit (an item's amount, units and components, or a log). Idempotent. */
export function countUnitDeltas(row) {
  const zero = (o, unit, delta, auto) => { if (o && o[auto] && isCountUnit(o[unit])) o[delta] = 0 }
  zero(row, 'unit', 'amountDelta', 'amountDeltaAuto')
  for (const u of row.units ?? []) {
    zero(u, 'fromUnit', 'fromDelta', 'fromDeltaAuto')
    zero(u, 'toUnit', 'toDelta', 'toDeltaAuto')
  }
  for (const c of row.components ?? []) zero(c, 'unit', 'amountDelta', 'amountDeltaAuto')
  return row
}

// v12: foods that are exact repeats (same ID, same values) merge into the oldest one (see
// docs/execution/2026-10-17-duplicate-foods.md).
version(12).stores({}).upgrade(async (tx) => {
  const merged = mergeEqualFoods(await tx.table('items').toArray(), await tx.table('logs').toArray())
  if (!merged.removed.length) return
  await tx.table('items').bulkDelete(merged.removed)
  await tx.table('items').bulkPut(merged.items)
  await tx.table('logs').bulkPut(merged.logs)
})

// v13: body measurements (weight, body fat, waist), per user like consumptions (see
// docs/execution/2026-10-24-body-measurements.md). Named `weights` from when it held only weight.
version(13).stores({ weights: '++id, [userId+datetime]' })

// v14: each body measurement keeps its ± Δ: {values: {field: {value, text, delta, auto}}}, Δ from the digits for the
// old ones (see docs/execution/2026-10-24-body-errors.md).
version(14).stores({}).upgrade((tx) => tx.table('weights').toCollection().modify(bodyValues))

// v15: extra body measurements are named per entry, like attributes, instead of shared fields in config (see
// docs/execution/2026-10-24-body-extra.md).
version(15).stores({}).upgrade(async (tx) => {
  const fields = (await tx.table('config').get('bodyFields'))?.value
  if (!fields) return
  await tx.table('weights').toCollection().modify((r) => fieldsToExtra(r, fields))
  await tx.table('config').delete('bodyFields')
})

// The tables v16 gave random ids to (its upgrade can only reach those).
const V16_TABLES = ['users', 'items', 'logs', 'targets', 'weights', 'config']

// v16: random ids, so the devices of one backup can add rows without clashing (see docs/execution/2026-10-28-sync.md),
// and `sync`, the backup's last synced copy (backup.js).
version(16).stores({ sync: 'key' }).upgrade(async (tx) => {
  const tables = Object.fromEntries(await Promise.all(V16_TABLES.map(async (t) => [t, await tx.table(t).toArray()])))
  const next = randomIds(tables)
  for (const t of V16_TABLES) {
    await tx.table(t).clear()
    await tx.table(t).bulkAdd(next[t])
  }
})

// v17: temp notes, per user like consumptions: { userId, datetime (when the note was made), text, pictures: [file id],
// pictureNames: { [file id]: the picked file's name }, done: true once taken care of (else absent) } (see
// docs/execution/2026-11-02-temp-notes.md, 2026-11-02-note-picture-names.md and 2026-11-03-note-done.md). Their pictures are in `files` ({ id, blob, uploaded }), which stays on
// this device: the backup syncs them as files of their own (backup.js), not in its data.
version(17).stores({ notes: 'id, [userId+datetime], datetime', files: 'id' })

// v18: every unit but a measure (g, ml, cup…) counts, not only "u" ("1 potesito"): its automatic Δ becomes 0 too
// (see docs/execution/2026-11-06-count-units.md). Explicit Δs stay.
version(18).stores({}).upgrade(async (tx) => {
  await tx.table('items').toCollection().modify(countUnitDeltas)
  await tx.table('logs').toCollection().modify(countUnitDeltas)
})

// v19: the exercise tracker: exercises (shared, like foods), sets and their targets (per user) (exercise.js; see
// docs/execution/2026-12-04-exercise-tracker.md).
version(19).stores({ exercises: 'id, name', sets: 'id, [userId+datetime], exerciseId', exTargets: 'id, validFrom, userId' })

// v20: exercise sessions (per user): { id, userId, name, start, end } (ISO times; end null while running). A set is in
// the session whose start..end holds its time (exercise.js; see docs/execution/2026-12-08-exercise-sessions.md).
version(20).stores({ sessions: 'id, [userId+start]' })

// v21: the money tracker (money.js; see docs/execution/2026-12-08-money.md): buckets { id, name, currencies, owners
// (user ids), shared ({secret}: synced with others too), updatedAt } and money, their history { id, bucketId,
// datetime, currency, amount (+ in, − out), note, by (who: a name), transfer ({id, counterpart}), product ({itemId,
// label, amount, unit}), cancels (an entry's id) }. Rows are only ever added (a synced one is cancelled, not deleted).
// Since 2026-12-10 a − has a category ('food', or a name the user made: config row moneyCategories; no new version):
// product is its item (Food's a food: itemId), maybe with only a quantity. One with a product and no category is Food's.
version(21).stores({ buckets: 'id', money: 'id, [bucketId+datetime]' })

// v22: shared buckets by people's keys (docs/execution/2026-12-08-shared-buckets.md): people, each user's whitelist
// { id, userId, key (their public key), name }; buckets' shared becomes { members [{key, name, userId (one of ours)}],
// shares {key: share} (each other member's), past [secrets] } (a bucket shared the old way, by a link, stops being);
// buckets get archived and gone (deleted by everyone: kept so an invitation can't bring it back); money's by is a
// person (one of ours: a user id; else a key), and entries get kind ('give', 'pay', 'confirm', 'delete'; amount 0,
// value), to, of, among (whom it's split among) and pooled (given to the bucket).
version(22).stores({ people: 'id, userId' }).upgrade(async (tx) => {
  const ids = new Map((await tx.table('users').toArray()).map((u) => [u.name, u.id]))
  await tx.table('money').toCollection().modify((e) => { if (ids.has(e.by)) e.by = ids.get(e.by) })
  await tx.table('buckets').toCollection().modify((b) => { if (b.shared?.secret) b.shared = null })
})

// v23: omega-3 in mg, under `omega3Mg` (upgrade.js; docs/execution/2026-12-09-omega3-mg-epa-dha.md).
version(23).stores({}).upgrade(async (tx) => {
  await tx.table('items').toCollection().modify((item) => { Object.assign(item, upgradeItem(item)) })
  await tx.table('targets').toCollection().modify((t) => { Object.assign(t, upgradeTarget(t)) })
})

defineSchema(db)

// Until 2026-12-03 the app was food-tracker, and so was its database (docs/execution/2026-12-03-rename-stored-names.md):
// on the first launch after, it's brought up to this version, copied into this one in one go and deleted, before
// anything else reads the database. A copy that committed is marked, so a deletion that didn't finish (another tab
// still had it open) never copies it over newer data.
const OLD_NAME = 'food-tracker'
const MOVED = 'db-moved-from-food-tracker'
db.on('ready', async () => {
  if (!(await Dexie.exists(OLD_NAME))) return
  if (!localStorage.getItem(MOVED)) {
    const old = defineSchema(new Dexie(OLD_NAME))
    await old.open()
    const rows = Object.fromEntries(await Promise.all(old.tables.map(async (t) => [t.name, await t.toArray()])))
    old.close()
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) {
        await t.clear()
        await t.bulkAdd(rows[t.name] ?? [])
      }
    })
    localStorage.setItem(MOVED, '1')
  }
  Dexie.delete(OLD_NAME).catch(() => {})
})

// The synced tables: exported, backed up, merged.
export const TABLES = [...V16_TABLES, 'notes', 'exercises', 'sets', 'exTargets', 'sessions', 'buckets', 'money', 'people']
// Tables whose rows have an `id` (config's are keyed by name).
const ID_TABLES = TABLES.filter((t) => t !== 'config')

/**
 * A random row id that sorts by creation: base-36 time, then randomness. `order` stands in for the time (an old
 * numeric id, so migrated rows keep their order, before any new one).
 */
export function makeId(order = Date.now()) {
  const rand = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => (b % 36).toString(36)).join('')
  return order.toString(36).padStart(9, '0') + rand
}

/** Ids in creation order (numbers, from before v16, too). */
export const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Numeric ids become random ones (makeId), and the references to them follow. String ids stay. */
export function randomIds(tables) {
  const ids = Object.fromEntries(ID_TABLES.map((t) => [t, new Map((tables[t] ?? [])
    .filter((r) => typeof r.id === 'number').map((r) => [r.id, makeId(r.id)]))]))
  const ref = (t, id) => ids[t].get(id) ?? id
  const rows = (t, more = () => ({})) => (tables[t] ?? []).map((r) => ({ ...r, id: ref(t, r.id), ...more(r) }))
  const user = (r) => ({ userId: ref('users', r.userId) })
  return {
    ...tables,
    users: rows('users'),
    items: rows('items', (it) => it.components && { components: it.components.map((c) => ({ ...c, itemId: ref('items', c.itemId) })) }),
    logs: rows('logs', (l) => ({ ...user(l), itemId: ref('items', l.itemId) })),
    targets: rows('targets', user),
    weights: rows('weights', user),
    notes: rows('notes', user),
    exercises: rows('exercises'),
    sets: rows('sets', user),
    exTargets: rows('exTargets', user),
    sessions: rows('sessions', user),
    buckets: rows('buckets', (b) => ({ owners: (b.owners ?? []).map((u) => ref('users', u)) })),
    people: rows('people', user),
    config: (tables.config ?? []).map((r) => (r.key === 'currentUser' ? { ...r, value: ref('users', r.value) } : r)),
  }
}

// New rows get a random id.
for (const t of ID_TABLES) {
  db[t].hook('creating', (_, obj) => {
    if (obj.id != null) return undefined
    obj.id = makeId()
    return obj.id
  })
}

// Changes to the data, for the backup to sync them (backup.js); not while `quietly` runs.
const changeListeners = new Set()
let quiet = 0
export function onDataChange(f) {
  changeListeners.add(f)
  return () => changeListeners.delete(f)
}
export async function quietly(f) {
  quiet++
  try {
    return await f()
  } finally {
    quiet--
  }
}
const changed = () => {
  if (!quiet) for (const f of changeListeners) f()
}
for (const t of TABLES) {
  db[t].hook('creating', changed)
  db[t].hook('updating', changed)
  db[t].hook('deleting', changed)
}

/** v1 rows -> v2 rows. Refs `{type, id}` become plain item ids. */
export function migrateV1({ ingredients = [], recipes = [], concoctions = [], conversions = [], logs = [] }) {
  const newId = new Map()
  let next = 1
  for (const [type, rows] of [['ingredient', ingredients], ['recipe', recipes], ['concoction', concoctions]]) {
    for (const r of rows) newId.set(`${type}:${r.id}`, next++)
  }
  const map = (ref) => (ref ? newId.get(`${ref.type}:${ref.id}`) ?? null : null)
  const items = []
  for (const [type, rows] of [['ingredient', ingredients], ['recipe', recipes], ['concoction', concoctions]]) {
    for (const { id, components, ...r } of rows) {
      items.push({
        ...r,
        id: newId.get(`${type}:${id}`),
        components: (components ?? []).map(({ ref, ...c }) => ({ ...c, itemId: map(ref) })),
      })
    }
  }
  return {
    items,
    logs: logs.map(({ item, ...l }) => ({ ...l, itemId: map(item) })),
    conversions: conversions.map(({ ref, ...c }) => ({ ...c, itemId: map(ref) })),
  }
}

export const DEFAULT_CONFIG = {
  dayStart: '05:00',
  dashboard: 'gauges', // 'gauges' (2-column tiles) or 'bars' (one row per nutrient)
  pie: false, // dashboard: the energy pie (calories and macros in one pie, pie.js) as its first tile
  pieSquare: false, // the energy pie square: calories up, the macros' shares across
  showVersion: false, // homescreen: the app version's build date, YYYYMMDDHHmm
  onlyTargets: false, // dashboard: only the nutrients a target mentions (else calories, protein, fat and carbs always too)
  coverage: 0.9, // share of the probability the error intervals hold
  ciqual: true, // CIQUAL's generic foods listed in the food database
  usda: true, // USDA's (FoodData Central) likewise
  searchKcal: true, // food searches: each food's kcal per 100 g
  exGym: true, // the exercise reference databases (exerciseDbs.js) listed with the user's exercises: gym's,
  exCalisthenics: true, // calisthenics',
  exCardio: false, // cardio's
  adjCap: { min: 500, max: 500 }, // kcal: how far the 7-day correction may move each bound of the daily calorie target
  adjGhost: false, // dashboard: the calorie bar/gauge the uncapped correction would give, a faint grey ghost over the real one
}

export async function getConfig() {
  const row = await db.config.get('main')
  const c = { ...DEFAULT_CONFIG, ...(row?.value ?? {}) }
  // The pie was a dashboard style ('pie', with bars for the rest) before it was a switch.
  if (c.dashboard === 'pie') Object.assign(c, { dashboard: 'bars', pie: row.value.pie ?? true })
  // The app's language is this device's own (i18n.js): a row of its own, like the selected user.
  c.language = (await db.config.get('language'))?.value ?? 'en'
  // The tracker the homescreen shows (food, exercise, …): this device's own too.
  c.tracker = (await db.config.get('tracker'))?.value ?? 'food'
  // What the exercise dashboard compares (exerciseDash.js COMPARE): this device's own too.
  c.exerciseCompare = (await db.config.get('exerciseCompare'))?.value ?? 'session'
  return c
}

export function setTracker(tracker) {
  return db.config.put({ key: 'tracker', value: tracker })
}

export function setExerciseCompare(by) {
  return db.config.put({ key: 'exerciseCompare', value: by })
}

export function setLanguage(language) {
  return db.config.put({ key: 'language', value: language })
}

export function saveConfig(value) {
  return db.config.put({ key: 'main', value })
}

// --- Users -----------------------------------------------------------------
// The selected user is its own config row, so saving the Config screen doesn't touch it.

/** The selected user; falls back to the first one if the selection is missing or was deleted. */
export async function getCurrentUser() {
  const id = (await db.config.get('currentUser'))?.value
  return (id != null && (await db.users.get(id))) || (await db.users.orderBy('id').first())
}

export function setCurrentUser(id) {
  return db.config.put({ key: 'currentUser', value: id })
}

/**
 * Deletes a user with their consumptions, targets, weigh-ins, notes, sets, exercise targets and sessions, and their
 * share of money buckets (a bucket they alone own goes, with its history). The last user can't be deleted.
 */
export async function deleteUser(id) {
  await db.transaction('rw', [db.users, db.logs, db.targets, db.weights, db.notes, db.sets, db.exTargets, db.sessions, db.buckets, db.money, db.people, db.config], async () => {
    if ((await db.users.count()) <= 1) throw new Error(t("The last user can't be deleted."))
    await db.logs.where('userId').equals(id).delete()
    await db.targets.where('userId').equals(id).delete()
    await db.weights.where('[userId+datetime]').between([id, Dexie.minKey], [id, Dexie.maxKey]).delete()
    await db.notes.where('[userId+datetime]').between([id, Dexie.minKey], [id, Dexie.maxKey]).delete()
    await db.sets.where('[userId+datetime]').between([id, Dexie.minKey], [id, Dexie.maxKey]).delete()
    await db.exTargets.where('userId').equals(id).delete()
    await db.sessions.where('[userId+start]').between([id, Dexie.minKey], [id, Dexie.maxKey]).delete()
    await db.people.where('userId').equals(id).delete()
    for (const b of await db.buckets.toArray()) {
      if (!b.owners?.includes(id)) continue
      const owners = b.owners.filter((u) => u !== id)
      if (owners.length) await db.buckets.update(b.id, { owners })
      else {
        await db.money.where('[bucketId+datetime]').between([b.id, Dexie.minKey], [b.id, Dexie.maxKey]).delete()
        await db.buckets.delete(b.id)
      }
    }
    await db.users.delete(id)
    if ((await db.config.get('currentUser'))?.value === id) await db.config.delete('currentUser')
  })
}

// --- Items ---------------------------------------------------------------
// One kind of record. What it "is" follows from its fields, so it can change freely:
//   has madeAt -> concoction, has components -> recipe, otherwise -> ingredient.

export function kindOf(item) {
  if (item?.madeAt) return 'concoction'
  if (item?.components?.length) return 'recipe'
  return 'ingredient'
}

// Name + brand + attributes identify a product (design.md: attributes change the ID).
export function itemKey({ name = '', brand = '', attributes = [] }) {
  const attrs = [...attributes]
    .filter(([k]) => k)
    .map(([k, v]) => `${k.trim().toLowerCase()}=${String(v).trim().toLowerCase()}`)
    .sort()
  return [name.trim().toLowerCase(), brand.trim().toLowerCase(), ...attrs].join('|')
}

// A food's ID is its key plus, for a concoction, when it was made: two batches of the same soup are two foods.
export const foodId = (item) => `${itemKey(item)}|${item.madeAt ?? ''}`

// Everything but the record id and the ID fields themselves (which can differ in case/order and still match).
// NaN is kept apart from null, which JSON.stringify would merge.
// The spend category (Food (outside) / (homemade)) is a default for its consumptions, not one of its values.
function foodValues({ id, name, brand, attributes, madeAt, spendCategory, ...rest }) {
  return JSON.stringify(rest, (_, v) => (typeof v === 'number' && Number.isNaN(v) ? 'NaN' : v))
}

/** Same ID and same values: a repeat of the same entry. */
export const sameFood = (a, b) => foodId(a) === foodId(b) && foodValues(a) === foodValues(b)

/** The oldest food that `rec` repeats exactly, if any (`rec` itself excluded). */
export function findEqualFood(items, rec) {
  return items.filter((it) => it.id !== rec.id && sameFood(it, rec)).sort(byId)[0]
}

/** ids of foods sharing an ID with a food whose values differ -> the ids of those other foods. */
export function conflictingFoods(items) {
  const byId = new Map()
  for (const it of items) byId.set(foodId(it), [...(byId.get(foodId(it)) ?? []), it])
  const out = new Map()
  for (const group of byId.values()) {
    for (const it of group) {
      const others = group.filter((o) => foodValues(o) !== foodValues(it)).map((o) => o.id)
      if (others.length) out.set(it.id, others)
    }
  }
  return out
}

/**
 * Exact repeats are dropped; consumptions and components that used one point at the oldest copy instead.
 * Returns the rows that remain/changed and the ids removed. Components are compared after repointing, so recipes
 * that only differed by which copy they used become repeats too (hence the loop).
 */
export function mergeEqualFoods(items, logs) {
  let rows = items.map((it) => (it.components ? { ...it, components: it.components.map((c) => ({ ...c })) } : { ...it }))
  logs = logs.map((l) => ({ ...l }))
  const removed = []
  for (;;) {
    const keep = new Map() // foodId + values -> oldest record
    const into = new Map() // removed id -> kept id
    for (const it of [...rows].sort(byId)) {
      const k = `${foodId(it)}\n${foodValues(it)}`
      if (keep.has(k)) into.set(it.id, keep.get(k).id)
      else keep.set(k, it)
    }
    if (!into.size) break
    removed.push(...into.keys())
    rows = rows.filter((it) => !into.has(it.id))
    for (const it of rows) for (const c of it.components ?? []) if (into.has(c.itemId)) c.itemId = into.get(c.itemId)
    for (const l of logs) if (into.has(l.itemId)) l.itemId = into.get(l.itemId)
  }
  return { items: rows, logs, removed }
}

/** Merges exact repeats in the database (after a food is edited into a copy of another). */
export function mergeEqualFoodsInDb() {
  return db.transaction('rw', db.items, db.logs, async () => {
    const merged = mergeEqualFoods(await db.items.toArray(), await db.logs.toArray())
    if (!merged.removed.length) return
    await db.items.bulkDelete(merged.removed)
    await db.items.bulkPut(merged.items)
    await db.logs.bulkPut(merged.logs)
  })
}

export function itemLabel(item) {
  if (!item) return t('(missing item)')
  // `database` is the app's own key (external.js), so it's shown translated; the user's keys are shown as typed.
  const attrs = (item.attributes ?? []).filter(([k]) => k).map(([k, v]) => `${k === 'database' ? t('database') : k}: ${v}`)
  return [item.name || t('(unnamed)'), item.brand && `· ${item.brand}`, attrs.length && `(${attrs.join(', ')})`]
    .filter(Boolean)
    .join(' ')
}

/** A concoction's made-at time, shown as a tag beside its label (`MadeTag`), never as part of it. */
export const madeText = (item) => (item?.madeAt ? t('made {when}', { when: formatDateTime(item.madeAt) }) : '')

// A concoction keeps `expiresAfterDays` after it's made. Unset (every food from before it existed) is the default,
// read here rather than stored, so old databases and old exports follow it without a migration.
export const DEFAULT_EXPIRY_DAYS = 7

/** When a concoction expires (ISO time), or null for other foods. */
export function expiresAt(item) {
  if (!item?.madeAt) return null
  const days = item.expiresAfterDays > 0 ? item.expiresAfterDays : DEFAULT_EXPIRY_DAYS
  return new Date(new Date(item.madeAt).getTime() + days * 864e5).toISOString()
}

/**
 * Typed "expires after" days -> stored value: a number > 0, or undefined (blank or not a number: the default). Not
 * null, so the field is dropped (Dexie's update deletes it) and an unset food still matches older copies of itself.
 */
export function parseExpiryDays(text) {
  const d = Number(String(text ?? '').trim().replace(',', '.'))
  return String(text ?? '').trim() && d > 0 ? d : undefined
}

/** Lower case, without accents ("creme" finds "Crème"). */
export const fold = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** What food searches match (folded): the label, plus the made-at time so a batch can be found by its date, plus a
 * reference food's names in its other languages (CIQUAL's French, the English or Spanish not shown). Kept for read-only
 * foods, which don't change: there are ~11k of them to go through. */
const searchCache = new WeakMap()
export function searchText(item) {
  let s = item.readOnly && searchCache.get(item)
  if (s) return s
  s = fold(`${itemLabel(item)} ${madeText(item)} ${(item.otherNames ?? []).join(' ')}`)
  if (item.readOnly) searchCache.set(item, s)
  return s
}

// --- Import / export -----------------------------------------------------
// JSON has no NaN, so it is encoded as null and decoded back on import.

// v8: random ids (randomIds). v9: temp notes, v10: the exercise tracker (older apps can't hold them, so they're told
// to update). v11: the money tracker's tables; v12: people (shared buckets' whitelist). A backup is written in the
// oldest format that holds it: without money rows, v10 (the same, less those tables), so apps from before them keep
// syncing; with some, v11, which those apps refuse rather than upload it without them (the others would read that as
// the money deleted); with people, v12, likewise.
export const FORMAT = 12
export const FORMAT_BEFORE_MONEY = 10
/** The format an export of `tables` is written in (the oldest that holds what's in it). */
export const formatFor = (tables) => (tables.people?.length ? FORMAT : tables.buckets?.length || tables.money?.length ? 11 : FORMAT_BEFORE_MONEY)

export async function exportAll() {
  const data = { app: 'shit-tracker', version: FORMAT, exportedAt: new Date().toISOString(), tables: {} }
  for (const t of TABLES) data.tables[t] = await db[t].toArray()
  data.version = formatFor(data.tables)
  return JSON.stringify(data, (_, v) => (typeof v === 'number' && Number.isNaN(v) ? null : v), 2)
}

// Only nutrient values/deltas use NaN; ids and refs keep null.
export function revive(v, key) {
  if (v === null) return key === 'value' || key === 'delta' || key === 'amount' ? NaN : null
  if (Array.isArray(v)) return v.map((x) => revive(x))
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, revive(x, k)]))
  return v
}

/** An export file's tables, brought up to the current format. */
export function readImport(text) {
  const data = JSON.parse(text)
  // 'food-tracker': the app's name until 2026-12-03
  if (data.app !== 'shit-tracker' && data.app !== 'food-tracker') throw new Error('Not a shit-tracker export file')
  let tables = revive(data.tables ?? {})
  if ((data.version ?? 1) < 2) tables = { ...tables, ...migrateV1(tables) }
  if ((data.version ?? 1) < 3) tables.items = moveConversions(tables.items ?? [], tables.conversions)
  if ((data.version ?? 1) < 4) {
    const main = (tables.config ?? []).find((r) => r.key === 'main')
    const first = [...(tables.logs ?? [])].sort((a, b) => a.datetime.localeCompare(b.datetime))[0]
    const target = targetFromOldConfig(main?.value, first?.datetime)
    tables.targets = target ? [target] : []
    if (main?.value) delete main.value.targets
  }
  if ((data.version ?? 1) < 5) tables.targets = (tables.targets ?? []).map(targetToRange)
  if ((data.version ?? 1) < 6) {
    tables.items = (tables.items ?? []).map(itemAmountDeltas)
    tables.logs = (tables.logs ?? []).map(logAmountDeltas)
  }
  if ((data.version ?? 1) < 7) {
    tables.users = [{ ...DEFAULT_USER }]
    for (const t of ['logs', 'targets']) tables[t] = (tables[t] ?? []).map((r) => ({ ...r, userId: DEFAULT_USER.id }))
  }
  if (!tables.users?.length) tables.users = [{ ...DEFAULT_USER }]
  tables.items = (tables.items ?? []).map(refreshAutoDeltas).map(countUnitDeltas)
  tables.logs = (tables.logs ?? []).map(countUnitDeltas)
  const bodyFields = (tables.config ?? []).find((r) => r.key === 'bodyFields')
  tables.weights = (tables.weights ?? []).map(bodyValues).map((r) => fieldsToExtra(r, bodyFields?.value))
  tables.config = (tables.config ?? []).filter((r) => r !== bodyFields)
  tables = upgradeTables(tables)
  const merged = mergeEqualFoods(tables.items, tables.logs)
  tables.items = merged.items
  tables.logs = merged.logs
  return randomIds(tables)
}

/** Replaces all data with an export file's, or (merge) adds the file's data to what's here (mergeTables). */
export async function importAll(text, { merge = false } = {}) {
  let tables = readImport(text)
  await db.transaction('rw', TABLES.map((t) => db[t]), async () => {
    if (merge) {
      const current = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db[t].toArray()])))
      tables = mergeTables(current, tables)
    }
    for (const t of TABLES) {
      await db[t].clear()
      await db[t].bulkAdd(tables[t] ?? [])
    }
  })
}

// Object keys sorted, NaN kept apart from null: two rows written in different orders still compare equal.
const rowKey = ({ id, ...row }) => JSON.stringify(row, (_, v) =>
  Number.isNaN(v) ? 'NaN' : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v)

/** `added` without the rows that repeat one in `kept` (each row of `kept` cancels one repeat: twice stays twice). */
function withoutRepeats(kept, added) {
  const left = new Map()
  for (const r of kept) left.set(rowKey(r), (left.get(rowKey(r)) ?? 0) + 1)
  return added.filter((r) => {
    const n = left.get(rowKey(r))
    if (n) left.set(rowKey(r), n - 1)
    return !n
  })
}

/** `cur` plus the rows of `inc` whose id isn't there. */
const byIdUnion = (cur = [], inc = []) => {
  const have = new Set(cur.map((r) => r.id))
  return [...cur, ...inc.filter((r) => !have.has(r.id))]
}

/**
 * This device's tables plus an import's. The import's rows keep their ids unless one is taken here (then they get a
 * new one, and the references follow); a user with the same name as one here is that user; foods that repeat one here
 * exactly are dropped (mergeEqualFoods), and so are consumptions, targets and body measurements that repeat one here.
 * Config stays this device's.
 */
export function mergeTables(cur, inc) {
  const taken = Object.fromEntries(ID_TABLES.map((t) => [t, new Set((cur[t] ?? []).map((r) => r.id))]))
  const freeId = (t, id) => (taken[t].has(id) ? makeId() : id)
  const users = [...cur.users]
  const userIds = new Map()
  for (const u of inc.users ?? []) {
    const same = users.find((x) => fold(x.name.trim()) === fold(u.name.trim()))
    if (same) userIds.set(u.id, same.id)
    else {
      userIds.set(u.id, freeId('users', u.id))
      users.push({ ...u, id: userIds.get(u.id) })
    }
  }
  const itemIds = new Map((inc.items ?? []).map((it) => [it.id, freeId('items', it.id)]))
  // Reference foods ("ciqual:…", "fdc:…") aren't in the tables and keep their ids.
  const itemRef = (id) => itemIds.get(id) ?? id
  const items = [...cur.items, ...(inc.items ?? []).map((it) => ({
    ...it, id: itemIds.get(it.id), ...(it.components && { components: it.components.map((c) => ({ ...c, itemId: itemRef(c.itemId) })) }),
  }))]
  const added = (t, more = () => ({})) =>
    (inc[t] ?? []).map((r) => ({ ...r, id: freeId(t, r.id), userId: userIds.get(r.userId) ?? r.userId, ...more(r) }))
  // Foods first, so a consumption of a repeated food points where this device's consumption of it does.
  const merged = mergeEqualFoods(items, [...cur.logs, ...added('logs', (r) => ({ itemId: itemRef(r.itemId) }))])
  const logs = merged.logs.slice(0, cur.logs.length)
  const mine = (t, more) => [...(cur[t] ?? []), ...withoutRepeats(cur[t] ?? [], added(t, more))]
  // Exercises: one with the same name and attributes as one here is that one; the rest are added.
  const exerciseIds = new Map()
  const exercises = [...(cur.exercises ?? [])]
  const exKey = (x) => `${fold(x.name.trim())}|${(x.attributes ?? []).map(([k, v]) => `${fold(k)}:${fold(v)}`).sort().join(',')}`
  for (const x of inc.exercises ?? []) {
    const same = exercises.find((y) => exKey(y) === exKey(x))
    if (same) exerciseIds.set(x.id, same.id)
    else {
      exerciseIds.set(x.id, freeId('exercises', x.id))
      exercises.push({ ...x, id: exerciseIds.get(x.id) })
    }
  }
  const exRef = (id) => exerciseIds.get(id) ?? id
  return {
    users,
    items: merged.items,
    logs: [...logs, ...withoutRepeats(logs, merged.logs.slice(cur.logs.length))],
    targets: mine('targets'),
    weights: mine('weights'),
    notes: mine('notes'),
    exercises,
    sets: mine('sets', (r) => ({ exerciseId: exRef(r.exerciseId) })),
    exTargets: mine('exTargets', (r) => ({ exercises: r.exercises.map((e) => ({ ...e, exerciseId: exRef(e.exerciseId) })) })),
    sessions: mine('sessions'),
    // Money: rows are only ever added, under ids made once: the same id is the same row (already here).
    buckets: byIdUnion(cur.buckets, (inc.buckets ?? []).map((b) => ({ ...b, owners: (b.owners ?? []).map((u) => userIds.get(u) ?? u) }))),
    money: byIdUnion(cur.money, inc.money),
    people: byIdUnion(cur.people, (inc.people ?? []).map((r) => ({ ...r, userId: userIds.get(r.userId) ?? r.userId }))),
    config: cur.config,
  }
}

// --- Temp notes ------------------------------------------------------------
// Notes last a week from when they were made; then any device deletes them (the deletion syncs like any other).

export const NOTE_DAYS = 7
export const noteExpiry = (note) => new Date(Date.parse(note.datetime) + NOTE_DAYS * 864e5)

/** Deletes the notes older than a week, and the pictures no note uses any more. */
export async function expireNotes() {
  const before = new Date(Date.now() - NOTE_DAYS * 864e5).toISOString()
  const old = await db.notes.where('datetime').below(before).primaryKeys()
  if (old.length) await db.notes.bulkDelete(old)
  await dropUnusedFiles()
}

/**
 * Pictures on this device that no note uses (deleted, expired, or taken out of one). In one transaction: a note saved
 * with a new picture between reading the notes and the pictures (a sync's clean-up, every few seconds) had that
 * picture taken for unused and deleted, the note left naming a picture no device had (2026-12-12).
 */
export async function dropUnusedFiles() {
  await db.transaction('rw', db.notes, db.files, async () => {
    const used = new Set((await db.notes.toArray()).flatMap((n) => n.pictures ?? []))
    const unused = (await db.files.toCollection().primaryKeys()).filter((id) => !used.has(id))
    if (unused.length) await db.files.bulkDelete(unused)
  })
}
