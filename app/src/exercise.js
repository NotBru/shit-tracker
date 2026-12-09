// The exercise tracker's logic (screens Exercises, Sets, ExerciseTargets): exercises with their fields and formulas,
// sets, and targets' checks. See docs/instructions/design.md (Sets, Exercises, Exercise targets screens) and
// docs/execution/2026-12-04-exercise-tracker.md.
//
// An exercise: { id, name, attributes: [[k, v]], fields: [{ key, name, unit }], effort: '' | 'rir' | 'rpe',
//   formulas: [{ key, name, unit, formula }] }. Formulas are stored with keys ({@key}), shown with names ({reps}).
// A set: { id, userId, exerciseId, datetime, values: { [field key | 'effort']: {value, text, delta, auto} } }.
// A target: { id, userId, validFrom, exercises: [{ exerciseId, checks: [{ formula, window: 'day' | 'week' }] }] }.
// The reference databases' exercises (exerciseDbs.js: "gym:…", "calisthenics:…", "cardio:…") aren't in the tables:
// they're read-only, listed with the user's own while their database is switched on, and found by id always.
import Dexie from 'dexie'
import { db, fold, getConfig, itemLabel } from './db'
import { exerciseDbOf, referenceExercises } from './exerciseDbs'
import { BUILTIN_UNITS, deltaFromInput, fmt, normalizeNumber } from './nutrients'
import { addDays, dayBounds, toLocalInput, today } from './time'
import { FormulaError, evaluate, holds, parse, renameRefs } from './formula'
import { getLang, t } from './i18n'

export const exerciseLabel = itemLabel

// --- Values -------------------------------------------------------------------

// Measures: their default Δ comes from the digits. Any other unit counts (reps), exact by default, as foods' units.
const MEASURES = new Set([...Object.keys(BUILTIN_UNITS), 's', 'sec', 'min', 'h', 'ms', 'm', 'km', 'cm', 'mm', 'mi', 'ft',
  'in', 'yd', '%', 'bpm', 'kcal', 'kj', 'w', 'km/h', 'm/s', 'mph', 'rpm', '°'])
export const isMeasure = (unit) => MEASURES.has(String(unit ?? '').trim().toLowerCase())

/**
 * The default Δ of a set editor's row (setRows) typed as `text` (blank Δ box): from the digits for measures and effort,
 * else 0. An effort at failure (RIR 0, RPE 10: no reps left) is exact.
 */
export function autoDelta(text, row) {
  const s = normalizeNumber(text)
  if (s !== '' && row.effort && Number(s) === FAILURE[row.effort]) return 0
  return row.measure || isMeasure(row.unit) ? deltaFromInput(text) : (s === '' ? NaN : 0)
}
const FAILURE = { rir: 0, rpe: 10 }

/** A value as typed: {value, text, delta, auto}; null when blank. Throws on what isn't a number. */
function reading(text, deltaText, row) {
  const label = row.label
  const s = normalizeNumber(String(text ?? '').replace(',', '.'))
  if (s === '') return null
  if (!Number.isFinite(Number(s))) throw new Error(t('{name}: not a number.', { name: label }))
  const auto = String(deltaText ?? '').trim() === ''
  const delta = auto ? autoDelta(s, row) || 0 : Math.abs(Number(String(deltaText).replace(',', '.')))
  if (!Number.isFinite(delta)) throw new Error(t('{name}: the ± isn\'t a number.', { name: label }))
  return { value: Number(s), text: s, delta, auto }
}

const interval = (r) => r && { value: r.value, lo: r.value - r.delta, hi: r.value + r.delta }

// --- Names in formulas ------------------------------------------------------------

export const EFFORTS = { rir: 'RIR', rpe: 'RPE' }
// What effort and bodyweight are called in formulas, in either language.
const EFFORT_NAMES = ['effort', 'esfuerzo']
const BODYWEIGHT_NAMES = ['bodyweight', 'peso corporal']
const RESERVED = new Set([...EFFORT_NAMES, ...BODYWEIGHT_NAMES])
const effortName = () => t('effort')
const bodyweightName = () => t('bodyweight')

/**
 * Resolves a name in braces for an exercise (as typed, or stored as @key): its fields, its formulas before `upTo`
 * (all if not given), its effort, bodyweight.
 */
function resolver(ex, upTo = Infinity) {
  const named = [...ex.fields, ...ex.formulas.slice(0, upTo)]
  const keys = new Set(named.map((f) => f.key))
  return (name) => {
    if (name.startsWith('@')) {
      const k = name.slice(1)
      if (k === 'bodyweight' || (k === 'effort' && ex.effort) || keys.has(k)) return k
      return null
    }
    const f = fold(name)
    if (BODYWEIGHT_NAMES.includes(f)) return 'bodyweight'
    if (EFFORT_NAMES.includes(f)) return ex.effort ? 'effort' : null
    return named.find((x) => fold(x.name.trim()) === f)?.key ?? null
  }
}

/** A stored formula ({@key}) as shown: {name}. */
export function shownFormula(ex, formula) {
  const names = new Map([...ex.fields, ...ex.formulas].map((f) => [f.key, f.name]))
  return renameRefs(formula, (n) => {
    if (!n.startsWith('@')) return null
    const k = n.slice(1)
    return k === 'bodyweight' ? bodyweightName() : k === 'effort' ? effortName() : names.get(k) ?? '?'
  })
}

/** A formula as typed ({name}) as stored: {@key}, once it parses. */
function storedFormula(text, resolve) {
  return renameRefs(text, (n) => {
    const k = resolve(n)
    return k == null ? null : `@${k}`
  })
}

/** A formula error's message, translated. */
export const formulaError = (e) => (e instanceof FormulaError ? t(e.text, e.params) : e.message)

/** What's wrong with `text` as the formula of an exercise's check (or formula `upTo`), or null. */
export function formulaProblem(ex, text, mode = 'check', upTo) {
  try {
    parse(text, { mode, resolve: resolver(ex, upTo) })
    return null
  } catch (e) {
    return formulaError(e)
  }
}

// --- Exercises ----------------------------------------------------------------------

/**
 * The exercises to pick from: the user's own, then the reference databases' switched on in the config (`list`); and
 * every exercise by id (`byId`), the switched-off databases' too, as sets and targets may point there.
 */
export async function loadExercises(config) {
  config ??= await getConfig()
  const own = await db.exercises.toArray()
  const refs = referenceExercises(getLang())
  return {
    list: [...own, ...refs.filter((x) => config[exerciseDbOf(x.id)[0]])],
    byId: new Map([...own, ...refs].map((x) => [x.id, x])),
  }
}

/** An exercise by id, the user's own or a reference database's (switched on or not); null if there's none. */
export async function getExercise(id) {
  if (id == null || id === '') return null
  if (exerciseDbOf(id)) return referenceExercises(getLang()).find((x) => x.id === id) ?? null
  return (await db.exercises.get(id)) ?? null
}

/** "Gym" or "Gimnasio": a reference exercise's database, as its `database` attribute names it. */
export const exerciseDbName = (ex) => ex?.attributes?.find(([k]) => k === 'database')?.[1] ?? ''

const newKey = () => `k${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => (b % 36).toString(36)).join('')}`

/** The editor's form for an exercise (a new one: blank, with one field). Formulas as shown. */
export function exerciseForm(ex) {
  return {
    name: ex?.name ?? '',
    attributes: structuredClone(ex?.attributes ?? []),
    fields: ex ? ex.fields.map((f) => ({ ...f })) : [{ key: newKey(), name: '', unit: '' }],
    effort: ex?.effort ?? '',
    formulas: (ex?.formulas ?? []).map((f) => ({ ...f, formula: shownFormula(ex, f.formula) })),
  }
}
export const newField = () => ({ key: newKey(), name: '', unit: '' })
export const newFormula = () => ({ key: newKey(), name: '', unit: '', formula: '' })

/** The form's formulas' problems (index -> text), for the editor to show live. */
export function formulaProblems(form) {
  const ex = { ...form, formulas: form.formulas }
  return form.formulas.map((f, i) => (f.formula.trim() ? formulaProblem(ex, f.formula, 'formula', i) : null))
}

const identity = (x) => `${fold(x.name.trim())}|${(x.attributes ?? []).filter(([k]) => k.trim()).map(([k, v]) => `${fold(k.trim())}:${fold(v.trim())}`).sort().join(',')}`

/** Checks and saves an exercise from its form: {alert} if it can't, else {id}. A reference one's form saves a copy. */
export async function saveExercise(ex, form) {
  if (ex?.readOnly) ex = null
  const name = form.name.trim()
  if (!name) return { alert: t('Give the exercise a name.') }
  const fields = form.fields.map((f) => ({ ...f, name: f.name.trim(), unit: f.unit.trim() })).filter((f) => f.name || f.unit)
  const formulas = form.formulas.map((f) => ({ ...f, name: f.name.trim(), unit: f.unit.trim(), formula: f.formula.trim() }))
    .filter((f) => f.name || f.formula)
  if (!fields.length) return { alert: t('Give the exercise at least one field (reps, kg, s…).') }
  const seen = new Set()
  for (const f of [...fields, ...formulas]) {
    if (!f.name) return { alert: t('Every field and formula needs a name.') }
    if (/[{}@]/.test(f.name)) return { alert: t('{name}: names can\'t have braces or @.', { name: f.name }) }
    if (RESERVED.has(fold(f.name))) return { alert: t('“{name}” is taken: it means the effort or your weight in formulas.', { name: f.name }) }
    if (seen.has(fold(f.name))) return { alert: t('Two fields or formulas are named “{name}”.', { name: f.name }) }
    seen.add(fold(f.name))
  }
  const draft = { ...form, fields, formulas }
  for (const [i, f] of formulas.entries()) {
    if (!f.formula) return { alert: t('{name}: write its formula.', { name: f.name }) }
    const problem = formulaProblem(draft, f.formula, 'formula', i)
    if (problem) return { alert: `${f.name}: ${problem}` }
  }
  const others = (await db.exercises.toArray()).filter((x) => x.id !== ex?.id)
  const attributes = form.attributes.map(([k, v]) => [k.trim(), v.trim()]).filter(([k, v]) => k || v)
  if (others.some((x) => identity(x) === identity({ name, attributes }))) {
    return { alert: t('There\'s already an exercise “{name}”: change its name or attributes.', { name: exerciseLabel({ name, attributes }) }) }
  }
  const rec = {
    name,
    attributes,
    // A field's default (a reference exercise's "added weight": 0) stays on the copy.
    fields: fields.map(({ key, name, unit, default: d }) => ({ key, name, unit, ...(d != null && { default: d }) })),
    effort: form.effort || '',
    formulas: formulas.map(({ key, name, unit, formula }, i) => ({ key, name, unit, formula: storedFormula(formula, resolver(draft, i)) })),
  }
  if (ex?.id) {
    await db.exercises.update(ex.id, rec)
    return { id: ex.id }
  }
  return { id: await db.exercises.add(rec) }
}

/** What deleting an exercise asks: with how many sets go with it. */
export async function deleteExerciseQuestion(ex) {
  const n = await db.sets.where('exerciseId').equals(ex.id).count()
  return n
    ? t('Delete “{name}” and its {n} sets?', { name: exerciseLabel(ex), n })
    : t('Delete “{name}”?', { name: exerciseLabel(ex) })
}

/** Deletes an exercise, once confirmed, with its sets; targets drop it. Whether it did. */
export async function removeExercise(ex) {
  if (!confirm(await deleteExerciseQuestion(ex))) return false
  await deleteExercise(ex)
  return true
}

/** Deletes an exercise with its sets; targets drop it (a target left empty goes). */
export async function deleteExercise(ex) {
  if (ex.readOnly) return
  await db.transaction('rw', db.exercises, db.sets, db.exTargets, async () => {
    await db.sets.where('exerciseId').equals(ex.id).delete()
    for (const tg of await db.exTargets.toArray()) {
      if (!tg.exercises.some((e) => e.exerciseId === ex.id)) continue
      const exercises = tg.exercises.filter((e) => e.exerciseId !== ex.id)
      await (exercises.length ? db.exTargets.update(tg.id, { exercises }) : db.exTargets.delete(tg.id))
    }
    await db.exercises.delete(ex.id)
  })
}

/** "reps · kg · RIR": what an exercise records. */
export const fieldsText = (ex) => [...ex.fields.map((f) => f.name), ex.effort && EFFORTS[ex.effort], ...ex.formulas.map((f) => f.name)].filter(Boolean).join(' · ')

// --- Sets ----------------------------------------------------------------------------

/** The user's weight at `datetime`: their latest weigh-in at or before it, as {value, lo, hi}, or null. */
export function bodyweightAt(weighIns, datetime) {
  for (let i = weighIns.length - 1; i >= 0; i--) {
    if (weighIns[i].datetime <= datetime && weighIns[i].values?.kg) return interval(weighIns[i].values.kg)
  }
  return null
}

/** The user's weigh-ins, oldest first (for bodyweightAt). */
export const loadWeighIns = (userId) =>
  db.weights.where('[userId+datetime]').between([userId, Dexie.minKey], [userId, Dexie.maxKey]).toArray()

/** A set's values with its formulas' worked out: key -> {value, lo, hi} (formulas missing an input left out). */
export function setValues(ex, set, weighIns) {
  const env = Object.fromEntries(Object.entries(set.values ?? {}).map(([k, r]) => [k, interval(r)]))
  const bw = bodyweightAt(weighIns, set.datetime)
  if (bw) env.bodyweight = bw
  for (const f of ex?.formulas ?? []) {
    try {
      const v = evaluate(parse(f.formula, { resolve: resolver(ex) }), env)
      if (v) env[f.key] = v
    } catch { /* a broken formula shows nothing */ }
  }
  return env
}

const pmOf = (v) => {
  const d = Math.max(v.hi - v.value, v.value - v.lo)
  return Number.isFinite(d) ? d : NaN
}
/** "10.2 ±0.3", a formula's result. */
export const resultText = (v) => {
  const d = pmOf(v)
  return `${fmt(v.value, 2)}${d > 0 ? ` ±${fmt(d, 2)}` : !Number.isFinite(d) ? ' ±?' : ''}`
}

/** "12 reps · 20 kg · RIR 2", a set's values as typed; then its formulas' results, apart. */
export function setText(ex, set, values) {
  if (!ex) return { main: '', formulas: '' }
  const pm = (r) => (r.auto ? '' : ` ±${r.delta}`)
  const v = set.values ?? {}
  const main = [
    ...ex.fields.filter((f) => v[f.key]).map((f) => `${v[f.key].text}${pm(v[f.key])} ${f.unit || f.name}`.trim()),
    ex.effort && v.effort && `${EFFORTS[ex.effort]} ${v.effort.text}${pm(v.effort)}`,
  ].filter(Boolean).join(' · ')
  const formulas = ex.formulas.filter((f) => values[f.key]).map((f) => `${f.name} ${resultText(values[f.key])} ${f.unit}`.trim()).join(' · ')
  return { main, formulas }
}

/** The editor's texts for a set's values: key -> {value, delta}. */
export function setTexts(set) {
  return Object.fromEntries(Object.entries(set?.values ?? {}).map(([k, r]) => [k, { value: r.text ?? String(r.value), delta: r.auto ? '' : String(r.delta) }]))
}

/** The rows of a set's editor for an exercise: its fields, then effort. */
export const setRows = (ex) => [
  ...ex.fields.map((f) => ({ key: f.key, label: f.name, unit: f.unit, ...(f.default != null && { default: f.default }) })),
  ...(ex.effort ? [{ key: 'effort', label: EFFORTS[ex.effort], unit: '', measure: true, effort: ex.effort, hint: ex.effort === 'rir' ? t('reps in reserve') : t('0–10') }] : []),
]

/**
 * The editor's texts with the exercise's defaults where nothing was typed yet (a reference exercise's "added weight"
 * starts at 0): what the editor shows and saves. A value typed and cleared stays blank.
 */
export function withDefaults(ex, texts) {
  const out = { ...texts }
  for (const f of ex?.fields ?? []) {
    if (f.default != null && out[f.key]?.value == null) out[f.key] = { ...out[f.key], value: f.default, delta: out[f.key]?.delta ?? '' }
  }
  return out
}

/** A set's values from the editor's texts (throws an Error to show, on what isn't a number). */
export function readSet(ex, texts) {
  const values = {}
  texts = withDefaults(ex, texts)
  for (const r of setRows(ex)) {
    const x = reading(texts[r.key]?.value, texts[r.key]?.delta, r)
    if (x) values[r.key] = x
  }
  return values
}

/** Saves a set: {alert} if it can't. */
export async function saveSet(set, { exercise, texts, datetime }) {
  if (!exercise) return { alert: t('Pick an exercise.') }
  let values
  try {
    values = readSet(exercise, texts)
  } catch (e) {
    return { alert: e.message }
  }
  if (!Object.keys(values).length) return { alert: t('Fill in at least one value.') }
  const rec = { userId: set.userId, exerciseId: exercise.id, datetime: new Date(datetime).toISOString(), values }
  if (set.id) await db.sets.update(set.id, rec)
  else await db.sets.add(rec)
  return null
}

// --- Sessions ----------------------------------------------------------------------------
// A session: a name, a start and an end; while running, no end. A set is in the session whose start..end holds its
// time (a running one: from its start on). Sessions don't overlap; one runs at most. See design.md (Homescreen:
// exercise; Sets screen; Sessions screen).
// Its effort (optional): how hard the whole session was, session RPE 0–10 { value, text, delta } (Δ from the digits;
// 10, the most there is, exact like an RPE 10 set's); its load, effort × minutes (docs/execution/2026-12-09-session-effort.md).

const sessionsOf = (userId, until = Dexie.maxKey) => db.sessions.where('[userId+start]').between([userId, Dexie.minKey], [userId, until], true, true)

/** The user's sessions, newest first. */
export const loadSessions = async (userId) => (await sessionsOf(userId).toArray()).reverse()

/** The user's running session (no end), or null. */
export async function runningSession(userId) {
  return (await loadSessions(userId)).find((x) => !x.end) ?? null
}

/**
 * What + → Sessions opens: with none running, a new one from now, its end blank (to be decided); else the running
 * one, ending now.
 */
export async function sessionToOpen(userId) {
  const running = await runningSession(userId)
  // `ending`: the editor puts the cursor on the effort (not saved).
  return running ? { ...running, end: new Date().toISOString(), ending: true } : { userId, name: '', start: new Date().toISOString(), end: null }
}

/** A session's effort typed as `text`: { value, text, delta }, null when blank, or { alert } if it isn't 0–10. */
export function parseSessionEffort(text) {
  const s = normalizeNumber(String(text ?? '').trim().replace(',', '.'))
  if (s === '') return null
  const value = Number(s)
  if (!Number.isFinite(value) || value < 0 || value > 10) return { alert: t('The effort is a number from 0 to 10.') }
  return { value, text: s, delta: value === 10 ? 0 : deltaFromInput(s) }
}

/** A session's minutes, start to end (null while running). */
export const sessionMinutes = (session) => (session.end ? (Date.parse(session.end) - Date.parse(session.start)) / 6e4 : null)

/** A session's load, effort × minutes: { value, delta }, or null (no effort, or running). */
export function sessionLoad(session) {
  const m = sessionMinutes(session)
  const e = session.effort
  return e && Number.isFinite(e.value) && m != null ? { value: e.value * m, delta: (e.delta || 0) * m } : null
}

/** "effort 7 · load 420 ±60" ("effort 7" while running), '' without an effort. */
export function sessionEffortText(session) {
  const e = session.effort
  if (!e || !Number.isFinite(e.value)) return ''
  const pm = (d) => (d > 0 ? ` ±${fmt(d, 1)}` : '')
  const load = sessionLoad(session)
  return [`${t('effort')} ${e.text}${pm(e.delta)}`, load && `${t('load')} ${fmt(load.value, 1)}${pm(load.delta)}`].filter(Boolean).join(' · ')
}

/** The editor's texts for a session: {name, start, end, effort} (local "YYYY-MM-DDTHH:MM"; end '' if none). */
export const sessionForm = (session) => ({
  name: session.name ?? '',
  start: toLocalInput(new Date(session.start)),
  end: session.end ? toLocalInput(new Date(session.end)) : '',
  effort: session.effort?.text ?? '',
})

/** Saves a session from its editor's texts: {alert} if it can't (an end before its start, an overlap, two running). */
export async function saveSession(session, form) {
  const start = new Date(form.start)
  const end = form.end ? new Date(form.end) : null
  if (Number.isNaN(start.getTime()) || (end && Number.isNaN(end.getTime()))) return { alert: t('Fill in the start time.') }
  if (end && end <= start) return { alert: t('The end must be after the start.') }
  const effort = parseSessionEffort(form.effort)
  if (effort?.alert) return effort
  const others = (await loadSessions(session.userId)).filter((x) => x.id !== session.id)
  if (!end && others.some((x) => !x.end)) return { alert: t('Another session is running: end it first.') }
  const clash = others.find((x) => (!end || x.start < end.toISOString()) && (!x.end || x.end > start.toISOString()))
  if (clash) return { alert: t('It overlaps “{name}”, {when}.', { name: sessionName(clash), when: sessionTimes(clash) }) }
  const rec = { userId: session.userId, name: form.name.trim(), start: start.toISOString(), end: end?.toISOString() ?? null, effort }
  if (session.id) await db.sessions.update(session.id, rec)
  else await db.sessions.add(rec)
  return null
}

/** Deletes a session, once confirmed: its sets stay, in no session. Whether it did. */
export async function removeSession(session) {
  if (!confirm(t('Delete the session “{name}”? Its sets stay.', { name: sessionName(session) }))) return false
  await db.sessions.delete(session.id)
  return true
}

/** "2026-12-08 13:40–14:55", "2026-12-08 13:40–TBD" (running). */
export function sessionTimes(session) {
  const start = toLocalInput(new Date(session.start)).replace('T', ' ')
  if (!session.end) return `${start}–${t('TBD')}`
  const end = toLocalInput(new Date(session.end)).replace('T', ' ')
  return `${start}–${end.slice(0, 10) === start.slice(0, 10) ? end.slice(11) : end}`
}

/** The user's sessions overlapping start..end (Dates). */
export async function sessionsBetween(userId, start, end) {
  const list = await sessionsOf(userId, end.toISOString()).toArray()
  return list.filter((x) => !x.end || x.end > start.toISOString())
}

/** A session's name, "Session" if it has none. */
export const sessionName = (session) => session.name || t('Session')

/** "weight per dumbbell: 16 kg, reps: 6, RIR: 2": a set's values as typed, named. */
export function valuesText(ex, set) {
  if (!ex) return ''
  const v = set.values ?? {}
  return setRows(ex).filter((r) => v[r.key])
    .map((r) => `${r.label}: ${v[r.key].text}${v[r.key].auto ? '' : ` ±${v[r.key].delta}`} ${r.unit}`.trim()).join(', ')
}

/**
 * A day's sets (newest first) grouped: by session (null: in none), then exercise, then the same values; each group
 * in order of its newest set. [{session, exercises: [{exerciseId, exercise, groups: [{text, sets}]}]}].
 */
export function groupSets(sets, sessions, byId) {
  const sessionOf = (s) => sessions.find((x) => x.start <= s.datetime && (!x.end || s.datetime < x.end)) ?? null
  const find = (list, test, make) => list.find(test) ?? (list.push(make()), list.at(-1))
  const out = []
  for (const s of sets) {
    const session = sessionOf(s)
    const g = find(out, (x) => x.session === session, () => ({ session, exercises: [] }))
    const e = find(g.exercises, (x) => x.exerciseId === s.exerciseId, () => ({ exerciseId: s.exerciseId, exercise: byId.get(s.exerciseId) ?? null, groups: [] }))
    const text = valuesText(e.exercise, s)
    find(e.groups, (x) => x.text === text, () => ({ text, sets: [] })).sets.push(s)
  }
  return out
}

// --- Targets -----------------------------------------------------------------------------

export const WINDOWS = { day: 'today', week: 'last 7 days' }

/** The checks to edit: per exercise, its checks as shown. */
export function targetForm(target, exercises) {
  const byId = new Map(exercises.map((e) => [e.id, e]))
  return (target.exercises ?? []).map((e) => ({
    exerciseId: e.exerciseId,
    checks: e.checks.map((c) => ({ formula: byId.get(e.exerciseId) ? shownFormula(byId.get(e.exerciseId), c.formula) : c.formula, window: c.window })),
  }))
}

/**
 * The exercises a target's block can pick ({value, label}): the user's own first, then by label; with those its
 * blocks already have that aren't in the list (their database switched off since).
 */
export function targetOptions(list, blocks, byId) {
  const ids = new Set(list.map((x) => x.id))
  const kept = blocks.map((b) => byId.get(b.exerciseId)).filter((x) => x && !ids.has(x.id))
  return [...list, ...new Set(kept)]
    .sort((a, b) => !!a.readOnly - !!b.readOnly || exerciseLabel(a).localeCompare(exerciseLabel(b)))
    .map((x) => ({ value: x.id, label: exerciseLabel(x) }))
}

/** A new target: from now, with the latest's checks. */
export const newExTarget = (userId, latest) => ({ validFrom: new Date().toISOString(), userId, exercises: structuredClone(latest?.exercises ?? []) })

/** Checks and saves a target: {alert} if it can't. */
export async function saveExTarget(target, validFrom, blocks, exercises) {
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const out = []
  for (const b of blocks) {
    const ex = byId.get(b.exerciseId)
    const checks = b.checks.filter((c) => c.formula.trim())
    if (!ex) {
      if (checks.length) return { alert: t('Pick the exercise of every check.') }
      continue
    }
    if (out.some((o) => o.exerciseId === ex.id)) return { alert: t('“{name}” is in the target twice.', { name: exerciseLabel(ex) }) }
    for (const c of checks) {
      const problem = formulaProblem(ex, c.formula)
      if (problem) return { alert: `${exerciseLabel(ex)}: ${c.formula.trim()}: ${problem}` }
    }
    if (checks.length) out.push({ exerciseId: ex.id, checks: checks.map((c) => ({ formula: storedFormula(c.formula.trim(), resolver(ex)), window: c.window })) })
  }
  if (!out.length) return { alert: t('Add at least one check.') }
  const rec = { validFrom: new Date(validFrom).toISOString(), userId: target.userId, exercises: out }
  if (target.id) await db.exTargets.update(target.id, rec)
  else await db.exTargets.add(rec)
  return null
}

/**
 * Whether each check of `target` holds now: [exercise index][check index] -> true, false, or null (broken: the
 * exercise or a field it uses is gone).
 */
export async function targetStatus(target, dayStart) {
  const day = today(dayStart)
  const end = dayBounds(day, dayStart)[1].toISOString()
  const starts = { day: dayBounds(day, dayStart)[0].toISOString(), week: dayBounds(addDays(day, -6), dayStart)[0].toISOString() }
  const sets = await db.sets.where('[userId+datetime]').between([target.userId, starts.week], [target.userId, end], true, false).toArray()
  const weighIns = await loadWeighIns(target.userId)
  const exercises = new Map((await Promise.all(target.exercises.map((e) => getExercise(e.exerciseId)))).filter(Boolean).map((e) => [e.id, e]))
  return target.exercises.map((b) => {
    const ex = exercises.get(b.exerciseId)
    return b.checks.map((c) => {
      if (!ex) return null
      try {
        const tree = parse(c.formula, { mode: 'check', resolve: resolver(ex) })
        const rows = sets.filter((s) => s.exerciseId === ex.id && s.datetime >= starts[c.window])
          .map((s) => Object.fromEntries(Object.entries(setValues(ex, s, weighIns)).map(([k, v]) => [k, v.value])))
        return holds(tree, rows)
      } catch {
        return null
      }
    })
  })
}

/** The time since the set before `set` among `sets` (any exercise): "2:30", "1:05:00"; null for the first. */
export function restBefore(sets, set) {
  let before = null
  for (const x of sets) if (x.datetime < set.datetime && (!before || x.datetime > before.datetime)) before = x
  if (!before) return null
  const s = Math.round((new Date(set.datetime) - new Date(before.datetime)) / 1000)
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
  const two = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`
}
