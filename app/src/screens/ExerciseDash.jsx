import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { getConfig, getCurrentUser, setExerciseCompare } from '../db'
import { COMPARE, compareVectors, loadExerciseDash, spanLabel } from '../exerciseDash'
import { EFFORTS } from '../exercise'
import { SLIDER_STOPS, stopDays, ticks } from '../graphs'
import { fmt } from '../nutrients'
import { prettyDay, today, toLocalInput } from '../time'
import { Chevron } from '../components'
import { t } from '../i18n'

// The exercise tracker's dashboard (exerciseDash.js): a card per exercise done in the last 30 days, the most recently
// done first (on top, what's compared: sessions, weeks or months; "session" below stands for any of them): its last session against the one before by each attribute's average and std, and by its best sets (a
// vector's max, per field and formula), and its trend (folded at first): one attribute's average and max per session, over a span picked on a slider (Time graphs' stops). The
// sessions' card (`single`) has one value a session: no average and max, one line.

export const DEFAULT_STOP = SLIDER_STOPS.findIndex((s) => s.months === 3)

export default function ExerciseDash() {
  const data = useLiveQuery(async () => {
    const [config, user] = await Promise.all([getConfig(), getCurrentUser()])
    return { config, list: await loadExerciseDash(user.id, config) }
  })
  if (!data) return null
  if (!data.list.length) return <p className="muted tracker-soon">{t('No exercise in the last 30 days.')}</p>
  return (
    <div className="ex-dash">
      <label className="ex-compare-by">
        <span className="muted small">{t('Compare')}</span>
        <select value={data.config.exerciseCompare} onChange={(ev) => setExerciseCompare(ev.target.value)} aria-label={t('Compare')}>
          {COMPARE().map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </label>
      {data.list.map((e) => <ExerciseCard key={e.exerciseId} e={e} dayStart={data.config.dayStart} />)}
    </div>
  )
}

export const signed = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${fmt(Math.abs(x), 2)}`
/** "Pull day · 12-08", "Mon 2026-12-08" for a day's sets outside sessions, or a week's or month's name. */
export const when = (s) => (s.span ? spanLabel(s) : s.name ? `${s.name} · ${toLocalInput(new Date(s.start)).slice(5, 10)}` : prettyDay(s.day))

function ExerciseCard({ e, dayStart }) {
  const [open, setOpen] = useState(false)
  const { last, prev, attributes } = e
  const rows = attributes.filter((a) => last.stats[a.key] || prev.stats[a.key])
  const cols = e.single ? ['avg'] : ['avg', 'std']
  return (
    <section className="ex-card">
      <h3>{e.label}</h3>
      <p className="muted small ex-when">{prev === last ? when(last) : `${when(prev)} → ${when(last)}`}</p>
      {rows.length > 0 && (
        <table className="ex-compare">
          <thead><tr><th />{e.single ? <th>{t('value')}</th> : <><th>{t('average')}</th><th>{t('std')}</th></>}</tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.key}>
                <th>{a.label}{a.unit && <small className="muted"> {a.unit}</small>}</th>
                {cols.map((k) => {
                  const p = prev.stats[a.key]?.[k], l = last.stats[a.key]?.[k]
                  return (
                    <td key={k}>
                      {fmt(p, 2)} → <b>{fmt(l, 2)}</b>
                      {Number.isFinite(p) && Number.isFinite(l) && <small className="muted">{signed(l - p)}</small>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!e.single && <BestSets e={e} />}
      <button className={`ex-trend-toggle${open ? ' open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Chevron dir="right" /> {t('Trend')}
      </button>
      {open && <Trend e={e} dayStart={dayStart} />}
    </section>
  )
}

/**
 * Per field and formula, each session's max set by its vector (exerciseDash.js vectorsOf): that attribute first, then
 * the fields that move most, effort last: [{key, label, prev, last, cmp}], `prev` and `last` the vector's parts
 * ({key, text, head}; `prev` null with one session), `cmp` up | down | same. Shared with Android (core.js).
 */
export function bestSetRows(e) {
  const { last, prev, vectors, exercise } = e
  const label = (k) => k === 'effort' ? EFFORTS[exercise.effort] : (exercise.fields.find((f) => f.key === k) ?? exercise.formulas.find((f) => f.key === k))
  const part = (k, values) => {
    const v = values?.[k]
    if (!Number.isFinite(v?.value)) return null
    const a = label(k)
    if (k === 'effort') return `${a} ${fmt(v.value, 2)}`
    return `${fmt(v.value, 2)} ${a.unit || a.name}`.trim()
  }
  // The head always shows ("–" when that set has none: no set had it); the rest only when there.
  const vector = (keys, values) => keys.map((k, i) => ({ key: k, text: part(k, values) ?? (i ? null : '–'), head: !i })).filter((p) => p.text)
  return (vectors ?? []).filter((v) => last.best[v.key] || prev.best[v.key]).map(({ key, keys }) => {
    const c = compareVectors(last.best[key], prev.best[key], keys, exercise.effort, true)
    return {
      key, label: label(key).name, prev: prev !== last ? vector(keys, prev.best[key]) : null, last: vector(keys, last.best[key]),
      cmp: c > 0 ? 'up' : c < 0 ? 'down' : 'same',
    }
  })
}

const CMP = { up: '↑', down: '↓', same: '=' }

/** "Best set by": bestSetRows, previous above, last below with ↑ ↓ =. */
function BestSets({ e }) {
  const rows = bestSetRows(e)
  if (!rows.length) return null
  const vector = (parts) => parts.map((p) => <span key={p.key} className={p.head ? 'ex-head' : ''}>{p.text}</span>)
  return (
    <div className="ex-best">
      <p className="muted small">{t('Best set by')}</p>
      {rows.map((r) => (
        <div key={r.key} className="ex-best-row">
          <span className="ex-best-label">{r.label}</span>
          <span className="ex-best-sets">
            {r.prev && <span className="ex-vec muted">{vector(r.prev)}</span>}
            <span className="ex-vec">{vector(r.last)}{r.prev && <small className={`ex-cmp ex-cmp-${r.cmp}`}>{CMP[r.cmp]}</small>}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

/** One attribute's average and max per session, over the span the slider picks. */
function Trend({ e, dayStart }) {
  const charted = e.attributes.filter((a) => e.sessions.some((s) => s.stats[a.key]))
  const preferred = charted.find((a) => a.key === e.preferred) ??
    [...charted].reverse().find((a) => e.exercise?.formulas.some((f) => f.key === a.key)) ?? charted[0]
  const [key, setKey] = useState(preferred?.key)
  const [stop, setStop] = useState(DEFAULT_STOP)
  const a = charted.find((x) => x.key === key) ?? preferred
  if (!a) return <p className="muted small">{t('Nothing to chart.')}</p>
  const days = stopDays(SLIDER_STOPS[stop], today(dayStart))
  const end = Date.now(), start = end - days * 864e5
  const points = e.sessions.filter((s) => s.stats[a.key] && Date.parse(s.start) >= start)
    .map((s) => ({ x: Date.parse(s.start), avg: s.stats[a.key].avg, max: s.stats[a.key].max }))
  return (
    <div className="ex-trend">
      <div className="ex-trend-controls">
        {charted.length > 1 && (
          <select value={a.key} onChange={(ev) => setKey(ev.target.value)} aria-label={t('Attribute')}>
            {charted.map((x) => <option key={x.key} value={x.key}>{x.label}{x.unit ? ` (${x.unit})` : ''}</option>)}
          </select>
        )}
        <input type="range" min="0" max={SLIDER_STOPS.length - 1} value={stop} aria-label={t('Days')}
          aria-valuetext={t(SLIDER_STOPS[stop].label)} onChange={(ev) => setStop(Number(ev.target.value))} />
        <span className="muted small ex-span">{t(SLIDER_STOPS[stop].label)}</span>
      </div>
      {points.length ? <TrendChart points={points} start={start} end={end} unit={a.unit} single={e.single} /> : <p className="muted small">{t('No session in this span.')}</p>}
      {!e.single && <p className="small ex-legend"><span className="ex-avg">━</span> {t('average')} <span className="ex-max">━</span> {t('max')}</p>}
    </div>
  )
}

const W = 320, H = 130, L = 34, R = 8, T = 8, B = 18

function TrendChart({ points, start, end, unit, single }) {
  const ys = points.flatMap((p) => [p.avg, p.max])
  let lo = Math.min(...ys), hi = Math.max(...ys)
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.1 || 1
  lo -= pad; hi += pad
  const X = (x) => L + ((x - start) / (end - start)) * (W - L - R)
  const Y = (y) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B)
  const line = (k) => points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p[k]).toFixed(1)}`).join(' ')
  const day = (ms) => toLocalInput(new Date(ms)).slice(5, 10)
  return (
    <svg className="ex-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={unit}>
      {ticks(lo, hi).list.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="ex-grid" />
          <text x={L - 4} y={Y(v) + 3} textAnchor="end" className="ex-tick">{fmt(v, 2)}</text>
        </g>
      ))}
      <text x={L} y={H - 4} className="ex-tick">{day(start)}</text>
      <text x={W - R} y={H - 4} textAnchor="end" className="ex-tick">{day(end)}</text>
      {(single ? ['avg'] : ['avg', 'max']).map((k) => (
        <g key={k} className={`ex-line ex-${k}`}>
          {points.length > 1 && <path d={line(k)} />}
          {points.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p[k])} r="2.6" />)}
        </g>
      ))}
    </svg>
  )
}
