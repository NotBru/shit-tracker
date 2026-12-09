// The exercise dashboard (design.md, Homescreen: exercise): every exercise done in the last 30 days, the most recently
// done first. Each compares its last two sessions (the last against itself when there's one) by every attribute's
// average and max over the session's sets, and has a trend: those per session over time.
//
// A session here: one of the user's sessions, or a day's sets outside any (logicalDay, the config's day start).
// Attributes: the exercise's fields, effort, then its formulas (setValues), values only (no errors).
// First, a card for the sessions themselves (sessionsCard): the rated ones (an effort and an end), with or without sets
// (aerial silks, a ping pong game): effort, minutes and load, one value each (`single`: no average and max).

import Dexie from 'dexie'
import { db } from './db'
import { EFFORTS, exerciseLabel, loadExercises, loadWeighIns, sessionLoad, sessionMinutes, sessionName, setValues } from './exercise'
import { logicalDay } from './time'
import { t } from './i18n'

export const RECENT_DAYS = 30

/** The attributes charted and compared: {key, label, unit}. */
export const attributesOf = (ex) => [
  ...ex.fields.map((f) => ({ key: f.key, label: f.name, unit: f.unit })),
  ...(ex.effort ? [{ key: 'effort', label: EFFORTS[ex.effort], unit: '' }] : []),
  ...ex.formulas.map((f) => ({ key: f.key, label: f.name, unit: f.unit })),
]

/** Per attribute, the average and max of its values over `values` (a set's values each): key -> {avg, max, n}. */
export function stats(attributes, values) {
  const out = {}
  for (const a of attributes) {
    const xs = values.map((v) => v[a.key]?.value).filter(Number.isFinite)
    if (xs.length) out[a.key] = { avg: xs.reduce((s, x) => s + x, 0) / xs.length, max: Math.max(...xs), n: xs.length }
  }
  return out
}

/**
 * The sessions' card, in an exercise card's shape (exerciseId 'sessions', `single`, `preferred` 'load'): the rated
 * sessions, oldest first; null unless one ended in the last RECENT_DAYS.
 */
export function sessionsCard(sessions, since) {
  const one = (x) => ({ avg: x, max: x, n: 1 })
  const rated = sessions.filter((x) => x.end && Number.isFinite(x.effort?.value)).sort((a, b) => (a.start < b.start ? -1 : 1))
    .map((x) => ({ key: x.id, name: sessionName(x), day: null, start: x.start, end: x.end, count: 0,
      stats: { effort: one(x.effort.value), minutes: one(sessionMinutes(x)), load: one(sessionLoad(x).value) } }))
  if (!rated.some((x) => x.end >= since)) return null
  return {
    exerciseId: 'sessions', exercise: null, label: t('Sessions'), single: true, preferred: 'load',
    attributes: [{ key: 'effort', label: t('Effort'), unit: '' }, { key: 'minutes', label: t('Duration'), unit: 'min' }, { key: 'load', label: t('Load'), unit: '' }],
    sessions: rated, last: rated.at(-1), prev: rated.at(-2) ?? rated.at(-1), lastAt: rated.at(-1).end,
  }
}

/**
 * The dashboard: [{exerciseId, exercise, label, attributes, sessions, last, prev}]: the sessions' card (sessionsCard),
 * then the exercise done most recently first. Sessions oldest first: {key, name, day (a day's sets outside sessions: no name), start, count, stats}.
 * `prev` is `last` when there's one session.
 */
export async function loadExerciseDash(userId, config, now = new Date()) {
  const since = new Date(now - RECENT_DAYS * 864e5).toISOString()
  const all = await db.sets.where('[userId+datetime]').between([userId, Dexie.minKey], [userId, Dexie.maxKey]).toArray()
  const recent = new Set(all.filter((s) => s.datetime >= since).map((s) => s.exerciseId))
  const sessions = await db.sessions.where('[userId+start]').between([userId, Dexie.minKey], [userId, Dexie.maxKey]).toArray()
  const card = sessionsCard(sessions, since)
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
      const session = sessionOf(s)
      const key = session ? session.id : `day:${logicalDay(s.datetime, config.dayStart)}`
      if (!groups.has(key)) groups.set(key, { key, name: session ? sessionName(session) : null, day: session ? null : key.slice(4), start: s.datetime, sets: [] })
      groups.get(key).sets.push(s)
    }
    const list = [...groups.values()].sort((a, b) => (a.start < b.start ? -1 : 1))
      .map((g) => ({ key: g.key, name: g.name, day: g.day, start: g.start, count: g.sets.length, stats: stats(attributes, g.sets.map((s) => setValues(exercise, s, weighIns))) }))
    out.push({
      exerciseId, exercise, label: exercise ? exerciseLabel(exercise) : t('(deleted exercise)'), attributes,
      sessions: list, last: list.at(-1), prev: list.at(-2) ?? list.at(-1), lastAt: sets.at(-1).datetime,
    })
  }
  return [...(card ? [card] : []), ...out.sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1))]
}
