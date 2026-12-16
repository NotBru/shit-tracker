// The exercise dashboard (design.md, Homescreen: exercise): every exercise done in the last 30 days, the most recently
// done first. Each compares its last two sessions (the last against itself when there's one) by every attribute's
// average and std over the session's sets, and by its best sets: per field and formula, the set that is the max of a
// vector (that attribute, then the fields that move most, effort last); and has a trend: average and max per session.
//
// A session here: one of the user's sessions, or a day's sets outside any (logicalDay, the config's day start). Or,
// compared by week or month (COMPARE, the config's `exerciseCompare`): the sets of a week (from Monday) or a month,
// so the last two weeks or months that have the exercise are compared, and the trend is per week or month.
// Attributes: the exercise's fields, effort, then its formulas (setValues), values only (no errors).
// First, a card for the sessions themselves (sessionsCard): the rated ones (an effort and an end), with or without sets
// (aerial silks, a ping pong game): effort, minutes and load, one value each (`single`: no average and max).

import Dexie from 'dexie'
import { db } from './db'
import { EFFORTS, exerciseLabel, loadExercises, loadWeighIns, sessionLoad, sessionMinutes, sessionName, setValues } from './exercise'
import { logicalDay } from './time'
import { getLang, t } from './i18n'

export const RECENT_DAYS = 30

/** What the dashboard compares: the last two sessions, weeks or months that have the exercise. [value, label]. */
export const COMPARE = () => [['session', t('Sessions')], ['week', t('Weeks')], ['month', t('Months')]]
const compareBy = (by) => (COMPARE().some(([k]) => k === by) ? by : 'session')

/**
 * The week (from Monday) or month a logical day (YYYY-MM-DD) is in: {key, span, from}, `from` its first day (a
 * week's) or YYYY-MM (a month's).
 */
export function spanOf(day, by) {
  if (by === 'month') return { key: `month:${day.slice(0, 7)}`, span: 'month', from: day.slice(0, 7) }
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  const from = d.toISOString().slice(0, 10)
  return { key: `week:${from}`, span: 'week', from }
}

/** A week's or month's name: "week of 12-08", "Dec 2026". */
export function spanLabel({ span, from }) {
  if (span === 'week') return t('week of {day}', { day: from.slice(5) })
  const [y, m] = from.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(getLang() === 'es' ? 'es-AR' : 'en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** The attributes charted and compared: {key, label, unit}. */
export const attributesOf = (ex) => [
  ...ex.fields.map((f) => ({ key: f.key, label: f.name, unit: f.unit })),
  ...(ex.effort ? [{ key: 'effort', label: EFFORTS[ex.effort], unit: '' }] : []),
  ...ex.formulas.map((f) => ({ key: f.key, label: f.name, unit: f.unit })),
]

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
/** The sample standard deviation; NaN for fewer than two values. */
const sd = (xs) => {
  if (xs.length < 2) return NaN
  const m = mean(xs)
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1))
}

/** Per attribute, the average, std and max of its values over `values` (a set's values each): key -> {avg, std, max, n}. */
export function stats(attributes, values) {
  const out = {}
  for (const a of attributes) {
    const xs = values.map((v) => v[a.key]?.value).filter(Number.isFinite)
    if (xs.length) out[a.key] = { avg: mean(xs), std: sd(xs), max: Math.max(...xs), n: xs.length }
  }
  return out
}

/**
 * How much a field moves, whatever its scale: its coefficient of variation (std / |mean|) over `values`. A field
 * that never changes is 0; one that moves around 0 is Infinity.
 */
export function spread(key, values) {
  const xs = values.map((v) => v[key]?.value).filter(Number.isFinite)
  const s = sd(xs)
  if (!(s > 0)) return 0
  const m = Math.abs(mean(xs))
  return m > 0 ? s / m : Infinity
}

/**
 * The vectors whose maxima are compared (design.md, Homescreen: exercise): one per field and formula, that attribute
 * first, then the fields that move most (`spread` over all the exercise's sets), effort always last. [{key, keys}].
 */
export function vectorsOf(ex, values) {
  if (!ex) return []
  const fields = ex.fields.map((f) => f.key).filter((k) => values.some((v) => Number.isFinite(v[k]?.value)))
  const by = new Map(fields.map((k) => [k, spread(k, values)]))
  const tails = [...fields].sort((a, b) => by.get(b) - by.get(a))
  const effort = ex.effort && values.some((v) => Number.isFinite(v.effort?.value)) ? ['effort'] : []
  const heads = [...fields, ...ex.formulas.map((f) => f.key).filter((k) => values.some((v) => Number.isFinite(v[k]?.value)))]
  return heads.map((key) => ({ key, keys: [key, ...tails.filter((k) => k !== key), ...effort] }))
}

/**
 * Sets compared by vector `keys`, element by element (lexicographically): effort as reserve, so a higher RIR and a
 * lower RPE are more; a missing value below any. With `skip`, a value missing on either side after the first is
 * skipped instead (two sessions: an effort logged in only one says nothing). >0: `a` is more.
 */
export function compareVectors(a, b, keys, effort, skip = false) {
  for (const [i, k] of keys.entries()) {
    const sign = k === 'effort' && effort === 'rpe' ? -1 : 1
    const has = (v) => Number.isFinite(v?.[k]?.value)
    if (skip && i > 0 && !(has(a) && has(b))) continue
    const x = has(a) ? sign * a[k].value : -Infinity
    const y = has(b) ? sign * b[k].value : -Infinity
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

/** Per vector, the session's set that is its max: key -> a set's values. */
export function bestSets(vectors, values, effort) {
  return Object.fromEntries(vectors.map(({ key, keys }) => [key,
    values.reduce((best, v) => (!best || compareVectors(v, best, keys, effort) > 0 ? v : best), null)]))
}

/**
 * The sessions' card, in an exercise card's shape (exerciseId 'sessions', `single`, `preferred` 'load'): the rated
 * sessions, oldest first; null unless one ended in the last RECENT_DAYS.
 */
export function sessionsCard(sessions, since, by = 'session', dayStart = '00:00') {
  const one = (x) => ({ avg: x, max: x, n: 1 })
  const attributes = [{ key: 'effort', label: t('Effort'), unit: '' }, { key: 'minutes', label: t('Duration'), unit: 'min' }, { key: 'load', label: t('Load'), unit: '' }]
  const rated = sessions.filter((x) => x.end && Number.isFinite(x.effort?.value)).sort((a, b) => (a.start < b.start ? -1 : 1))
  if (!rated.some((x) => x.end >= since)) return null
  const valuesOf = (x) => ({ effort: { value: x.effort.value }, minutes: { value: sessionMinutes(x) }, load: { value: sessionLoad(x).value } })
  let list
  if (by === 'session') {
    list = rated.map((x) => ({ key: x.id, name: sessionName(x), day: null, start: x.start, end: x.end, count: 0,
      stats: Object.fromEntries(Object.entries(valuesOf(x)).map(([k, v]) => [k, one(v.value)])) }))
  } else {
    // By week or month: each one's sessions' average, std and max.
    const groups = new Map()
    for (const x of rated) {
      const s = spanOf(logicalDay(x.start, dayStart), by)
      if (!groups.has(s.key)) groups.set(s.key, { ...s, name: null, day: null, start: x.start, sessions: [] })
      groups.get(s.key).sessions.push(x)
    }
    list = [...groups.values()].map(({ sessions: xs, ...g }) => ({ ...g, end: xs.at(-1).end, count: xs.length, stats: stats(attributes, xs.map(valuesOf)) }))
  }
  return {
    exerciseId: 'sessions', exercise: null, label: t('Sessions'), single: by === 'session', preferred: 'load', attributes,
    sessions: list, last: list.at(-1), prev: list.at(-2) ?? list.at(-1), lastAt: rated.at(-1).end,
  }
}

/**
 * The dashboard: [{exerciseId, exercise, label, attributes, vectors, sessions, last, prev}]: the sessions' card
 * (sessionsCard), then the exercise done most recently first. Sessions oldest first: {key, name, day (a day's sets
 * outside sessions: no name), start, count, stats, best (bestSets)}; by week or month (config `exerciseCompare`),
 * weeks or months instead, with `span` and `from` (spanOf) and no name or day.
 * `prev` is `last` when there's one session.
 */
export async function loadExerciseDash(userId, config, now = new Date()) {
  const by = compareBy(config.exerciseCompare)
  const since = new Date(now - RECENT_DAYS * 864e5).toISOString()
  const all = await db.sets.where('[userId+datetime]').between([userId, Dexie.minKey], [userId, Dexie.maxKey]).toArray()
  const recent = new Set(all.filter((s) => s.datetime >= since).map((s) => s.exerciseId))
  const sessions = await db.sessions.where('[userId+start]').between([userId, Dexie.minKey], [userId, Dexie.maxKey]).toArray()
  const card = sessionsCard(sessions, since, by, config.dayStart)
  if (!recent.size) return card ? [card] : []
  const [{ byId }, weighIns] = await Promise.all([
    loadExercises(config),
    loadWeighIns(userId),
  ])
  const sessionOf = (s) => sessions.find((x) => x.start <= s.datetime && (!x.end || s.datetime < x.end)) ?? null

  const out = []
  for (const exerciseId of recent) {
    const exercise = byId.get(exerciseId) ?? null
    const sets = all.filter((s) => s.exerciseId === exerciseId) // oldest first ([userId+datetime])
    const attributes = exercise ? attributesOf(exercise) : []
    const groups = new Map()
    for (const s of sets) {
      if (by !== 'session') {
        const span = spanOf(logicalDay(s.datetime, config.dayStart), by)
        if (!groups.has(span.key)) groups.set(span.key, { ...span, name: null, day: null, start: s.datetime, sets: [] })
        groups.get(span.key).sets.push(s)
        continue
      }
      const session = sessionOf(s)
      const key = session ? session.id : `day:${logicalDay(s.datetime, config.dayStart)}`
      if (!groups.has(key)) groups.set(key, { key, name: session ? sessionName(session) : null, day: session ? null : key.slice(4), start: s.datetime, sets: [] })
      groups.get(key).sets.push(s)
    }
    const valuesOf = new Map(sets.map((s) => [s, setValues(exercise, s, weighIns)]))
    const vectors = vectorsOf(exercise, [...valuesOf.values()])
    const list = [...groups.values()].sort((a, b) => (a.start < b.start ? -1 : 1))
      .map((g) => {
        const values = g.sets.map((s) => valuesOf.get(s))
        return { key: g.key, name: g.name, day: g.day, span: g.span, from: g.from, start: g.start, count: g.sets.length, stats: stats(attributes, values), best: bestSets(vectors, values, exercise?.effort) }
      })
    out.push({
      exerciseId, exercise, label: exercise ? exerciseLabel(exercise) : t('(deleted exercise)'), attributes, vectors,
      sessions: list, last: list.at(-1), prev: list.at(-2) ?? list.at(-1), lastAt: sets.at(-1).datetime,
    })
  }
  return [...(card ? [card] : []), ...out.sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1))]
}
