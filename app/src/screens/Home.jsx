import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { exportAll, getConfig, getCurrentUser, importAll, setLanguage, setTracker } from '../db'
import { barScale, targetBar } from '../calc'
import { calories, fmt, pmText, rangeLabel, rangeText } from '../nutrients'
import { bounds, sdOf, zero } from '../stats'
import { WINDOWS, WINDOW_NAMES, addDays, daysBetween, versionStamp } from '../time'
import { ROWS, barFor, barNotes, exportFileName, fillEnd, fillPieces, ghostFor, hasMean, loadDashboard, statusMark, windowTitle } from '../dashboard'
import { pieFull, pieModel, pieReadout, piePalette, pieScene, rgbOf } from '../pie'
import { Chevron, Field, enterSaves, go, replace, saveFile, useToday } from '../components'
import { runningSession, sessionName, startSession, stopSession } from '../exercise'
import { getState } from '../backup'
import { SyncStatus } from './Backup'
import { BodySummary } from './Body'
import { loadBody } from '../forms'
import { LANGS, getLang, plural, t } from '../i18n'

// What the dashboard loads and its bars' layout are in dashboard.js (shared with the Android app's native screen).

// --- Gauge -------------------------------------------------------------------
// Semicircle version of the target bar: same scale (targetBar), tinted regions (no min/max markers; the colours
// alone show them), fill coloured per region (see fillPieces). Without a target it keeps its space but draws nothing.

const G = { cx: 60, cy: 60, r: 46, w: 10 }
// p in [0, 1] along the arc, left to right over the top.
const pt = (p, r = G.r) => {
  const a = Math.PI * (1 - p)
  return [G.cx + r * Math.cos(a), G.cy - r * Math.sin(a)]
}
const arc = (p0, p1) => {
  const [x0, y0] = pt(p0)
  const [x1, y1] = pt(p1)
  return `M ${x0} ${y0} A ${G.r} ${G.r} 0 ${p1 - p0 > 1 ? 1 : 0} 1 ${x1} ${y1}`
}
// Regions are drawn with square ends, overshooting both ends of the gauge, then masked to the square-ended track.
const OVER = 0.08
// The fill is solid up to the interval's low end; the interval continues it as one hatched band: the fill colour,
// see-through, with slightly slanted lines in a lighter solid shade. The lines follow the arc, so the slant is the
// same all round: each goes from the inner edge at p to the outer edge a little further along.
const HATCH_STEP = 3.2 // arc length between lines (viewBox units)
const HATCH_SLANT = 2.2 // how far along the arc a line's outer end leans
function hatch(p0, p1) {
  const len = Math.PI * G.r
  const d = []
  for (let s = p0 * len - HATCH_SLANT; s < p1 * len; s += HATCH_STEP) {
    const [x0, y0] = pt(s / len, G.r - G.w / 2)
    const [x1, y1] = pt((s + HATCH_SLANT) / len, G.r + G.w / 2)
    d.push(`M ${x0} ${y0} L ${x1} ${y1}`)
  }
  return d.join(' ')
}

function Gauge({ bar, ghost }) {
  const maskId = useId()
  const f = (x) => (x ?? 0) / 100
  const lo = (x) => (x > 0 ? x : -OVER) // a region touching an end overshoots it
  const hi = (x) => (x < 1 ? x : 1 + OVER)
  return (
    <svg className={`gauge ${bar?.status ?? 'none'}`} viewBox="0 0 120 66" aria-hidden="true" style={bar ? undefined : { visibility: 'hidden' }}>
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="66">
        <path d={arc(0, 1)} className="g-mask" />
      </mask>
      <g mask={`url(#${maskId})`}>
        <path className="g-track" d={arc(-OVER, 1 + OVER)} />
        {bar?.minAt > 0 && <path className="g-zone under" d={arc(-OVER, f(bar.minAt))} />}
        {bar && !bar.dummy && <path className="g-zone ok" d={arc(lo(f(bar.minAt)), hi(bar.maxAt != null ? f(bar.maxAt) : 1))} />}
        {bar?.maxAt != null && bar.maxAt < 100 && <path className="g-zone over" d={arc(f(bar.maxAt), 1 + OVER)} />}
      </g>
      {bar && fillEnd(bar) > 0 && (
        <>
          {/* The whole fill's shape: from 0 to its end. Pieces are square-ended and cut to it. */}
          <mask id={`${maskId}-fill`} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="66">
            <path d={arc(0, f(fillEnd(bar)))} className="g-fill-mask" />
          </mask>
          <g mask={`url(#${maskId}-fill)`}>
            {fillPieces(bar).map((pc, i, all) => {
              // The first and last pieces overshoot so the mask's ends are filled.
              const p0 = i === 0 ? -OVER : f(pc.from)
              const p1 = i === all.length - 1 ? f(pc.to) + OVER : f(pc.to)
              if (!pc.hatched) return <path key={i} className={`g-fill r-${pc.region}`} d={arc(p0, p1)} />
              // Hatch lines are cut to their piece with a mask (a clipPath would use the arc's fill, not its stroke).
              const id = `${maskId}-p${i}`
              return (
                <g key={i} className={`g-err r-${pc.region}`}>
                  <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="66">
                    <path d={arc(f(pc.from), p1)} className="g-err-mask" />
                  </mask>
                  <g mask={`url(#${id})`}>
                    <path className="g-err-bg" d={arc(f(pc.from), p1)} />
                    <path className="g-err-lines" d={hatch(f(pc.from), p1)} />
                  </g>
                </g>
              )
            })}
          </g>
          {hasMean(bar) && <path className="g-mean" d={`M ${pt(f(bar.fill), G.r - G.w / 2 - 2)} L ${pt(f(bar.fill), G.r + G.w / 2 + 2)}`} />}
        </>
      )}
      {ghost && ghost.to > ghost.from && <path className="g-ghost" d={arc(ghost.from / 100, ghost.to / 100)} />}
    </svg>
  )
}

/** The interval on its own line, under "unit ±x"; a blank line of the same height when there's no error. */
const ErrRange = ({ val }) => <span className="err-range">{sdOf(val) > 0 ? rangeText(val) : '\u00a0'}</span>
const enterOpen = (open) => (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())

/** "1800–2200 kcal ✓" line, or a blank line of the same height when there's no target. */
function RangeLine({ bar, range, unit }) {
  return (
    <span className={`bar-label ${bar?.status ?? ''}`}>
      {bar && !bar.dummy ? <>{rangeLabel(range)} {unit} {statusMark(bar.status)}</> : '\u00a0'}
    </span>
  )
}

/**
 * Calories only, with a max in the target: what's left to eat, against the high end of what was eaten so far.
 * One short label either way (a tile cuts long text): negative = over budget.
 */
function Budget({ row, val, range }) {
  if (row.key !== 'energy' || !Number.isFinite(range?.max)) return null
  const left = range.max - bounds(val)[1]
  return (
    <span className={`budget ${left > 0 ? '' : 'over'}`}>
      {t('Δ Budget:')} <b>{left < 0 ? '−' : ''}{fmt(Math.abs(left), 0)}</b> {row.unit}
    </span>
  )
}

// --- Bar notes -----------------------------------------------------------------
// Dashboard style "bars": each number sits on the bar, at its place (dashboard.js barNotes). Notes in a lane that
// would overlap are pushed apart, as little as needed, and kept within the bar's width.

const NOTE_GAP = 6 // px between two notes in a lane

/**
 * Widths (px) of the elements given `ref(i)`, as the browser drew them (its fonts, text size and zoom: a canvas
 * measure in the CSS font missed text scaling and let notes overlap); null until measured. Measured before paint.
 */
function useWidths(n) {
  const els = useRef([])
  els.current.length = n
  const [ws, setWs] = useState(null)
  const measure = () => {
    const next = Array.from({ length: n }, (_, i) => els.current[i]?.getBoundingClientRect().width ?? 0)
    setWs((prev) => (prev?.length === n && prev.every((w, i) => Math.abs(w - next[i]) < 0.5) ? prev : next))
  }
  useLayoutEffect(measure)
  // A note's size changing by itself (a font arriving, text scaling changed): measured again.
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => measure())
    for (const el of els.current) el && ro.observe(el)
    return () => ro.disconnect()
  })
  return [(i) => (el) => { els.current[i] = el }, ws?.length === n ? ws : null]
}

/**
 * Left edges (px) for labels of widths `w` wanted centred at `c`, in a lane `W` wide: neighbours that would overlap
 * become one block, centred where its labels want it on average, then kept inside the lane.
 */
function spreadNotes(items, W, gap = NOTE_GAP) {
  const place = (b) => {
    let o = 0
    let sum = 0
    for (const it of b.list) { sum += it.c - (o + it.w / 2); o += it.w + gap }
    b.w = o - gap
    b.left = Math.min(Math.max(sum / b.list.length, 0), Math.max(0, W - b.w))
    return b
  }
  const blocks = []
  for (const it of items.map((it, i) => ({ ...it, i })).sort((a, b) => a.c - b.c)) {
    blocks.push(place({ list: [it] }))
    while (blocks.length > 1) {
      const [a, b] = blocks.slice(-2)
      if (a.left + a.w + gap <= b.left) break
      blocks.splice(-2, 2, place({ list: [...a.list, ...b.list] }))
    }
  }
  const lefts = []
  for (const b of blocks) {
    let x = b.left
    for (const it of b.list) { lefts[it.i] = x; x += it.w + gap }
  }
  return lefts
}

/**
 * One lane of notes, in a row on one baseline, left to right as on the bar: each note's margin puts it where
 * spreadNotes wants it (at least NOTE_GAP from the one before).
 */
function NoteLane({ notes, width, className }) {
  const sorted = [...notes].sort((a, b) => a.at - b.at)
  const [ref, ws] = useWidths(sorted.length)
  const lefts = width && ws ? spreadNotes(sorted.map((n, i) => ({ c: (n.at / 100) * width, w: ws[i] })), width) : null
  return (
    <div className={`note-lane ${className}`}>
      {width > 0 && sorted.map((n, i) => (
        <span key={n.kind} ref={ref(i)} className={`note ${n.kind}`}
          style={lefts ? { marginLeft: lefts[i] - (i ? lefts[i - 1] + ws[i - 1] : 0) } : { visibility: 'hidden' }}>{n.text}</span>
      ))}
    </div>
  )
}

/** Calories with a max: a segment from the estimate's high end to the max, labelled with what's left (Δ). */
function BudgetLane({ budget, width }) {
  const [ref, ws] = useWidths(1)
  const w = ws?.[0] ?? 0
  const mid = ((budget.from + budget.to) / 200) * width
  return (
    <div className={`note-lane budget-lane ${budget.over ? 'over' : ''}`} title={budget.over ? t('Over the max by') : t("Budget: what's left to eat")}>
      <div className="budget-seg" style={{ left: `${budget.from}%`, width: `${budget.to - budget.from}%` }} />
      {width > 0 && <span ref={ref(0)} className="note budget-note" style={ws ? { left: Math.min(Math.max(mid - w / 2, 0), Math.max(0, width - w)) } : { visibility: 'hidden' }}>{budget.text}</span>}
    </div>
  )
}

/** The width of an element, kept up to date (0 until it's laid out). */
function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

/**
 * Dashboard style "bars": one slim row per nutrient, its name and unit, then the bar with its numbers on it: the
 * estimate above, the target below; calories also get the budget under those.
 */
function BarRow({ row: r, val, range, adj, onOpen }) {
  const { bar, top, bottom, budget } = barNotes(r, val, range)
  const ghost = ghostFor(r, val, range, adj)
  const [laneRef, width] = useWidth()
  // Mouse hover over a bar with a target: the amount under the cursor, in % of the bar's width.
  const [hover, setHover] = useState(null)
  const onHover = (e) => {
    if (e.pointerType !== 'mouse' || bar.dummy) return
    const box = e.currentTarget.getBoundingClientRect()
    setHover(Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100)))
  }
  return (
    <div className="dash-row" role="button" tabIndex={0} onClick={onOpen} onKeyDown={enterOpen(onOpen)}>
      <span className="dash-name">
        <span className="dash-label">{r.label}</span>
        <small>{r.unit}</small>
      </span>
      <div className={`dash-bar ${r.cls}`} ref={laneRef}>
        <NoteLane notes={top} width={width} className="above" />
        <div className={`bar ${bar.status}`} onPointerMove={onHover} onPointerLeave={() => setHover(null)}>
          <div className="bar-track">
            {/* Tinted regions: below min, within range, above max. */}
            {bar.minAt != null && <div className="zone under" style={{ left: 0, width: `${bar.minAt}%` }} />}
            {!bar.dummy && <div className="zone ok" style={{ left: `${bar.minAt ?? 0}%`, width: `${(bar.maxAt ?? 100) - (bar.minAt ?? 0)}%` }} />}
            {bar.maxAt != null && <div className="zone over" style={{ left: `${bar.maxAt}%`, width: `${100 - bar.maxAt}%` }} />}
            {/* The fill's shape (0 → end); pieces inside are placed in % of it. */}
            <div className="bar-fillbox" style={{ width: `${fillEnd(bar)}%` }}>
              {fillPieces(bar).map((pc, i) => {
                const end = fillEnd(bar)
                const style = { left: `${(pc.from / end) * 100}%`, width: `${((pc.to - pc.from) / end) * 100}%` }
                return <div key={i} className={`${pc.hatched ? 'bar-err' : 'bar-fill'} r-${pc.region}`} style={style} />
              })}
            </div>
          </div>
          {hasMean(bar) && <div className="bar-mean" style={{ left: `${bar.fill}%` }} />}
          {ghost && <div className="bar-ghost" style={{ left: `${ghost.from}%`, width: `${ghost.to - ghost.from}%` }} />}
          {hover != null && (
            <div className="bar-hover" style={{ left: `${hover}%` }}>
              <span className="bar-tip">{fmt(barScale(range ?? {}, val).at(hover), 0)} {r.unit}</span>
            </div>
          )}
        </div>
        {/* Always there, so rows with and without a target are spaced alike. */}
        <NoteLane notes={bottom} width={width} className={`below ${bar.status}`} />
        {budget && <BudgetLane budget={budget} width={width} />}
      </div>
    </div>
  )
}

/** Dashboard style "gauges": equal tiles in a 2-column grid, value inside a semicircle gauge. */
function GaugeTile({ row: r, val, range, adj, onOpen }) {
  const bar = barFor(r, val, range)
  const ghost = ghostFor(r, val, range, adj)
  return (
    <div className="tile" role="button" tabIndex={0} onClick={onOpen} onKeyDown={enterOpen(onOpen)}>
      <span className="tile-label">{r.label}</span>
      <div className="gauge-wrap">
        <Gauge bar={bar} ghost={ghost} />
        <span className={`gauge-value ${r.cls}`}>{val.estimated ? '~' : ''}{fmt(val.value, 0)}</span>
      </div>
      <span className="tile-sub">{r.unit} {pmText(val)}</span>
      <ErrRange val={val} />
      <RangeLine bar={bar} range={range} unit={r.unit} />
      <Budget row={r} val={val} range={range} />
    </div>
  )
}

// --- Pie -----------------------------------------------------------------------
// Dashboard style "pie" (pie.js): calories as the radius, the macros' shares of them as angles. pie.js pieScene says
// what goes where (the Android app draws the same scene); this draws it on a canvas, pixel by pixel.

const css = (c) => `rgb(${c.join(' ')})`

/**
 * The two shapes, in "levels" (px from 0 kcal: the radius, or the height) and turns (pie.js angles):
 * - round: the pie, a level a ring;
 * - square: the pie's right half unrolled (it mirrors the left): a level a row from the bottom, x = 2 × turns, so the
 *   first macro grows from the left edge, the second from the right, the third between: each one's width its share.
 */
function shapeOf(square, n) {
  if (square) {
    return {
      at: (px, py) => [n - py, px / (2 * n)], // pixel centre → [level, turns]
      xy: (t, L) => [2 * t * n, n - L],
      // A ring's arc as a stroke: a horizontal segment, the part in the right half.
      arc: (ctx, L, from, to) => {
        const a = Math.max(0, from)
        const b = Math.min(0.5, to)
        if (b <= a) return false
        ctx.moveTo(2 * a * n, n - L)
        ctx.lineTo(2 * b * n, n - L)
        return true
      },
      // The band between two levels over an arc, as a path (the part in the right half).
      band: (ctx, L0, L1, from, to) => {
        const a = Math.max(0, from)
        const b = Math.min(0.5, to)
        if (b <= a) return false
        ctx.rect(2 * a * n, n - L1, 2 * (b - a) * n, L1 - L0)
        return true
      },
      // A band whose edges curve, [{L, from, to}] from its lower level up (as a path): up its `from` edge, down its `to`.
      curvedBand: (ctx, pts) => {
        pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](2 * p.from * n, n - p.L))
        for (const p of [...pts].reverse()) ctx.lineTo(2 * p.to * n, n - p.L)
        ctx.closePath()
      },
    }
  }
  const R = n / 2
  return {
    at: (px, py) => {
      const dx = px - R
      const dy = py - R
      const t = Math.atan2(dx, -dy) / (2 * Math.PI)
      return [Math.hypot(dx, dy), t < 0 ? t + 1 : t]
    },
    xy: (t, L) => [R + L * Math.sin(t * 2 * Math.PI), R - L * Math.cos(t * 2 * Math.PI)],
    arc: (ctx, L, from, to) => {
      if (L <= 0) return false
      ctx.moveTo(R + L * Math.sin(from * 2 * Math.PI), R - L * Math.cos(from * 2 * Math.PI))
      ctx.arc(R, R, L, from * 2 * Math.PI - Math.PI / 2, to * 2 * Math.PI - Math.PI / 2)
      return true
    },
    band: (ctx, L0, L1, from, to) => {
      const [a, b] = [from * 2 * Math.PI - Math.PI / 2, to * 2 * Math.PI - Math.PI / 2]
      ctx.arc(R, R, L1, a, b)
      ctx.arc(R, R, Math.max(0, L0), b, a, true)
      ctx.closePath()
      return true
    },
    curvedBand: (ctx, pts) => {
      const ang = (t) => t * 2 * Math.PI - Math.PI / 2
      const top = pts[pts.length - 1]
      const bottom = pts[0]
      pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](R + p.L * Math.sin(p.from * 2 * Math.PI), R - p.L * Math.cos(p.from * 2 * Math.PI)))
      ctx.arc(R, R, top.L, ang(top.from), ang(top.to))
      for (const p of [...pts].reverse()) ctx.lineTo(R + p.L * Math.sin(p.to * 2 * Math.PI), R - p.L * Math.cos(p.to * 2 * Math.PI))
      ctx.arc(R, R, Math.max(0, bottom.L), ang(bottom.to), ang(bottom.from), true)
      ctx.closePath()
    },
  }
}

/** The app's colour variables, for pie.js piePalette. */
const cssColour = (name) => rgbOf(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`))

function PieCanvas({ model, val, total, steps, square, onPoint }) {
  const [boxRef, width] = useWidth()
  const ref = useRef(null)
  const full = pieFull(model, val)
  const key = JSON.stringify([model.targets, val, total, steps, square])
  useLayoutEffect(() => {
    const cv = ref.current
    if (!cv || !width) return
    const k = Math.max(2, devicePixelRatio || 1) // at least 2× and scaled down: smoother edges
    const n = Math.round(width * k)
    cv.width = cv.height = n
    const ctx = cv.getContext('2d')
    const sc = pieScene({ model, val, total, steps, square, n, k, pal: piePalette(cssColour) })
    const sh = shapeOf(square, n)
    const img = ctx.createImageData(n, n)
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const [L, t] = sh.at(x + 0.5, y + 0.5)
        if (L > sc.S || L < 0) continue
        const segs = sc.levels[Math.floor(L)]
        const c = (segs.find((sg) => t < sg.to) ?? segs[segs.length - 1]).c
        const o = (y * n + x) * 4
        img.data[o] = c[0]
        img.data[o + 1] = c[1]
        img.data[o + 2] = c[2]
        img.data[o + 3] = square ? 255 : Math.round(Math.min(1, sc.S - L) * 255) // the disc's edge, anti-aliased
      }
    }
    ctx.putImageData(img, 0, 0)
    const ring = (L, from = 0, to = 1) => {
      ctx.beginPath()
      if (sh.arc(ctx, L, from, to)) ctx.stroke()
    }
    // The bars at the calorie min and max: their outer edges thin solid lines.
    ctx.lineWidth = k
    ctx.strokeStyle = css(sc.barLine)
    for (const L of sc.barEdges) {
      ctx.beginPath()
      if (sh.arc(ctx, L, 0, 1)) ctx.stroke()
    }
    ctx.lineWidth = sc.thick
    for (const a of sc.arcs) {
      ctx.strokeStyle = css(a.c)
      ring(sc.mid, a.from, a.to)
    }
    // Its parts outside the calorie target, darker.
    for (const d of sc.dims) {
      ctx.beginPath()
      if (!sh.band(ctx, d.L0, d.L1, d.from, d.to)) continue
      ctx.fillStyle = css(d.c)
      ctx.fill()
    }
    for (const e of sc.errs) {
      ctx.save()
      ctx.beginPath()
      sh.curvedBand(ctx, e.pts)
      ctx.clip()
      ctx.fillStyle = `rgb(${e.c.join(' ')} / .4)`
      ctx.fillRect(0, 0, n, n)
      ctx.strokeStyle = css(e.hatch)
      ctx.lineWidth = 1.5 * k
      ctx.beginPath()
      const step = 5 * k
      for (let x = -n; x < n; x += step) {
        ctx.moveTo(x, n)
        ctx.lineTo(x + n * Math.tan(Math.PI / 9), 0) // 110°, as the bars' hatching
      }
      ctx.stroke()
      ctx.restore()
    }
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5 * k
    for (const L of sc.edges) ring(L)
    // The macros' targets' edges, dashed, over everything.
    ctx.lineWidth = 1.2 * k
    ctx.strokeStyle = 'rgb(255 255 255 / .55)'
    ctx.setLineDash([5 * k, 4 * k])
    for (const ln of sc.lines) {
      ctx.beginPath()
      ctx.moveTo(...sh.xy(ln.t, ln.L0))
      ctx.lineTo(...sh.xy(ln.t, ln.L1))
      ctx.stroke()
    }
    for (const curve of sc.curves) {
      ctx.beginPath()
      let on = false
      for (const pt of curve) {
        if (!pt) { on = false; continue }
        ctx[on ? 'lineTo' : 'moveTo'](...sh.xy(pt.t, pt.L))
        on = true
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
  }, [width, key]) // eslint-disable-line react-hooks/exhaustive-deps
  // Pointing (hover with a mouse, a tap on a phone) reads the ring (or row) under it.
  const point = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    const f = square ? 1 - y / box.height : Math.hypot(x - box.width / 2, y - box.height / 2) / (box.width / 2)
    onPoint(f >= 0 && f <= 1 ? f * full : null)
  }
  return (
    <div className={`pie-box${square ? ' square' : ''}`} ref={boxRef}>
      <canvas ref={ref} onPointerMove={point} onPointerDown={point} onPointerLeave={(e) => e.pointerType === 'mouse' && onPoint(null)}
        role="img" aria-label={square ? t("Calories up the side, the macros' shares of them across") : t("Calories as the radius, the macros' shares of them by angle")} />
    </div>
  )
}

/**
 * The energy pie tile (Config switch): calories, protein, fat and carbs in one square pie (PieCanvas), as wide as
 * the other tiles, the first of the dashboard; a line under it reads the ring at what was eaten (or the one pointed at).
 */
function PieTile({ data }) {
  const [pointed, setPointed] = useState(null)
  const model = pieModel(data.targets)
  const readout = pointed != null && pieReadout(model, data.total, data.steps, pointed)
  return (
    <div className="pie-tile">
      <PieCanvas model={model} val={calories(data.total)} total={data.total} steps={data.steps} square={data.pieSquare} onPoint={setPointed} />
      {readout && <p className="pie-readout"><b>{readout.bold}</b>{readout.text}</p>}
    </div>
  )
}

/**
 * The dashboard's grid with the energy pie (section `ref`, when `on`): the pie's tile is square, k columns wide and n
 * rows of tiles tall, every tile as tall as those rows (the pie's side split into n, gaps included): never shorter
 * than the tallest tile's own height, nor over 30% taller (else a wider pie is tried). Without room for a tile beside
 * it (one column, or gauges too narrow), the pie goes on top, as wide as the dashboard. Measured again at each render
 * and when the dashboard's width changes.
 */
/**
 * Marks the dashboard `overflows` while its content doesn't fit (the room it then ends in, for the floating buttons,
 * left out of the measure): only a scrolling dashboard needs that room, to scroll clear of them.
 */
function useOverflowMark(ref) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => {
      const room = el.classList.contains('overflows') ? parseFloat(getComputedStyle(el.lastElementChild).marginBottom) || 0 : 0
      el.classList.toggle('overflows', el.scrollHeight - room > el.clientHeight + 1)
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    for (const c of el.children) ro.observe(c)
    return () => ro.disconnect()
  })
}

function useFitPie(ref, on) {
  const [, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !on) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, on])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !on) return
    el.classList.remove('fit') // tiles at their own height, to measure
    const tiles = [...el.querySelectorAll(':scope > [role=button]')]
    const H = Math.max(1, ...tiles.map((t) => t.getBoundingClientRect().height))
    const cs = getComputedStyle(el)
    const cols = cs.gridTemplateColumns.split(' ').map(parseFloat)
    const g = parseFloat(cs.columnGap) || 0
    let fit = { k: cols.length, n: 1, h: H } // on top
    for (let k = 1; k < cols.length; k++) {
      const side = k * cols[0] + (k - 1) * g
      const n = Math.floor((side + g) / (H + g))
      const h = (side + g) / n - g
      if (n >= 1 && h <= 1.3 * H) {
        fit = { k, n, h }
        break
      }
    }
    el.style.setProperty('--tile-h', `${fit.h}px`)
    el.style.setProperty('--pie-cols', fit.k)
    el.style.setProperty('--pie-rows', fit.n)
    el.classList.add('fit')
  })
}

/**
 * The window and the picked day live in the URL (`#/?win=last7`, `#/?day=2026-10-15`), so going back from a screen
 * opened here (breakdown, consumptions) returns to the same view. No `day` = today, following midnight.
 */
/** Import: merge the file into what's here, or replace everything with it. */
function ImportSheet({ file, onClose }) {
  const [busy, setBusy] = useState(false)
  async function run(merge) {
    const synced = getState() ? t(' It also replaces the data on every device synced with this backup.') : ''
    if (!merge && !confirm(t('Replace ALL data on this device with the file?{synced} This cannot be undone.', { synced }))) return
    setBusy(true)
    try {
      await importAll(await file.text(), { merge })
      onClose()
    } catch (err) {
      alert(t('Import failed: {error}', { error: err.message }))
      setBusy(false)
    }
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{t('Import {name}', { name: file.name })}</h2>
        <p className="small"><strong>{t('Merge')}</strong> <span className="muted">{t("adds the file's foods, consumptions, targets and body measurements to what's here. A user with the same name is the same user; entries already here are skipped; config stays as it is.")}</span></p>
        <p className="small"><strong>{t('Replace')}</strong> <span className="muted">{t("deletes everything here and puts the file's data in its place.")}</span></p>
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button className="danger" disabled={busy} onClick={() => run(false)}>{t('Replace')}</button>
          <button disabled={busy} onClick={() => run(true)}>{t('Merge')}</button>
        </div>
      </div>
    </div>
  )
}

// The homescreen's open button group (Add or Modify), kept while the app is open so coming back finds it as it was.
let openGroup = null

const PlusIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
const PencilIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
const ChartIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6" /></svg>
const DatabaseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <ellipse cx="12" cy="6" rx="7" ry="2.8" /><path d="M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8" />
  </svg>
)

/**
 * A tracker's add (+) and modify (✎) buttons, stacked and floating at the bottom right of its homescreen. Each is an
 * action, or a list of [label, action]: then it opens that list to their left. One list open at a time.
 */
function ActionBar({ add, modify }) {
  const [group, setGroupState] = useState(openGroup)
  const setGroup = (g) => setGroupState((openGroup = g))
  const lists = { add, modify }
  const press = (g) => (typeof lists[g] === 'function' ? lists[g]() : setGroup(group === g ? null : g))
  const open = Array.isArray(lists[group]) ? group : null
  const button = (g, label, Icon) => (
    <button className={open === g ? 'open' : ''} onClick={() => press(g)} aria-label={t(label)} title={t(label)}
      {...(Array.isArray(lists[g]) && { 'aria-expanded': open === g, 'aria-controls': `menu-${g}` })}>
      <Icon />
    </button>
  )
  return (
    <nav className="menu">
      {open && (
        <div className="menu-group" id={`menu-${open}`}>
          {lists[open].map(([label, action]) => <button key={label} className="menu-entry" onClick={action}>{label}</button>)}
        </div>
      )}
      <div className="action-bar">
        {button('add', 'Add', PlusIcon)}
        {button('modify', 'Modify', PencilIcon)}
      </div>
    </nav>
  )
}

/** Closes a popup on Escape while it's open. */
function useEscape(open, close) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
}

/**
 * The top bar's data button, the same on every tab: a sign, "Data", drops below it with Import and Export, both of
 * everything (db.js TABLES: every tracker's). A tap outside or Escape closes it.
 */
function DataMenu() {
  const [open, setOpen] = useState(false)
  useEscape(open, () => setOpen(false))
  const fileRef = useRef(null)
  const [importing, setImporting] = useState(null) // the file picked, until merge or replace is chosen
  async function doExport() {
    setOpen(false)
    const text = await exportAll()
    await saveFile(new File([text], exportFileName(), { type: 'application/json' }))
  }
  function pickImport(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) setImporting(f)
  }
  return (
    <div className="top-popup">
      <button className={`user-btn top-icon${open ? ' open' : ''}`} onClick={() => setOpen(!open)}
        aria-haspopup="menu" aria-expanded={open} aria-label={t('Data')} title={t('Data')}><DatabaseIcon /></button>
      {open && (
        <>
          <div className="tracker-backdrop" onClick={() => setOpen(false)} />
          <div className="data-menu" role="menu">
            <h3 className="menu-title">{t('Data')}</h3>
            <button className="menu-entry" role="menuitem" onClick={() => { setOpen(false); fileRef.current.click() }}>{t('Import')}</button>
            <button className="menu-entry" role="menuitem" onClick={doExport}>{t('Export')}</button>
          </div>
        </>
      )}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={pickImport} />
      {importing && <ImportSheet file={importing} onClose={() => setImporting(null)} />}
    </div>
  )
}

/** The body measurements tracker: the 7-day averages and maintenance calories; + adds measurements, ✎ lists them. */
function BodyHome() {
  const day = useToday()
  const data = useLiveQuery(() => (day ? loadBody(day) : null), [day])
  return (
    <main className="home-main body-home">
      {data && <BodySummary weeks={data.weeks} maint={data.maint} />}
      <ActionBar add={() => go('/body?new')} modify={() => go('/body')} />
    </main>
  )
}

/** The exercise tracker: no dashboard yet; + and ✎ list its sets, targets, temp notes and exercises. */
function ExerciseHome() {
  const list = (add) => [
    [t('Sets'), () => go(add ? '/sets?new' : '/sets')],
    [t('Targets'), () => go(add ? '/exercise-targets?new' : '/exercise-targets')],
    [t('Temp notes'), () => go(add ? '/notes?tracker=exercise&new' : '/notes?tracker=exercise')],
    [t('Exercises'), () => go(add ? '/exercises?new' : '/exercises')],
  ]
  return (
    <main className="home-main body-home">
      <p className="muted tracker-soon">{t('No dashboard yet.')}</p>
      <SessionButton />
      <ActionBar add={list(true)} modify={list(false)} />
    </main>
  )
}

const PlayIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
const StopIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>

/** Bottom left of the exercise tracker: ▶ asks a name and starts a session; while one runs, ■ stops it. */
function SessionButton() {
  const data = useLiveQuery(async () => {
    const user = await getCurrentUser()
    return { user, running: await runningSession(user.id) }
  })
  const [naming, setNaming] = useState(false)
  if (!data) return null
  const { user, running } = data
  return (
    <>
    <div className="session-bar">
      {running ? (
        <button className="running" onClick={() => stopSession(running)} aria-label={t('Stop session')} title={t('Stop session')}><StopIcon /></button>
      ) : (
        <button onClick={() => setNaming(true)} aria-label={t('Start session')} title={t('Start session')}><PlayIcon /></button>
      )}
      {running && <span className="session-name">{sessionName(running)}</span>}
    </div>
    {/* Outside the bar: over the + and ✎ too. */}
    {naming && <SessionSheet onStart={(name) => startSession(user.id, name)} onClose={() => setNaming(false)} />}
    </>
  )
}

/** A new session's name. */
function SessionSheet({ onStart, onClose }) {
  const [name, setName] = useState('')
  const start = async () => {
    await onStart(name)
    onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(start)}>
        <h2>{t('New session')}</h2>
        <Field label={t('Name')}><input value={name} autoFocus placeholder={t('Push day, legs…')} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={start}>{t('Start')}</button>
        </div>
      </div>
    </div>
  )
}

// What the homescreen tracks: the dropdown on top. Food, body measurements and exercise are built; the rest show a placeholder.
// Their Spanish is here, not in es.js: "Food" there is a food (Alimento), not the tracker (Comida).
export const TRACKERS = [
  ['exercise', 'Exercise', 'Ejercicio'],
  ['body', 'Body measurements', 'Medidas corporales'],
  ['food', 'Food', 'Comida'],
  ['money', 'Money', 'Plata'],
  ['prices', 'Prices', 'Precios'],
  ['debts', 'Debts', 'Deudas'],
]

export default function Home({ query = {} }) {
  const config = useLiveQuery(getConfig)
  const user = useLiveQuery(getCurrentUser)
  const tracker = TRACKERS.some(([k]) => k === config?.tracker) ? config.tracker : 'food'
  return (
    <div className="screen home">
      <div className="home-top">
        <SyncStatus />
        {config?.showVersion && <span className="app-version" title={t('App version (when it was built)')}>v{versionStamp(__BUILT_AT__)}</span>}
        <TrackerPicker tracker={tracker} />
        {/* Right: data and analysis (on every tab), then the app's own. */}
        <div className="home-top-right">
          <DataMenu />
          <button className="user-btn top-icon" onClick={() => go('/graphs')} aria-label={t('Analysis')} title={t('Analysis')}><ChartIcon /></button>
          {/* The language (this device's own): shows the current one, a tap switches to the next. */}
          <button className="user-btn lang-btn" aria-label="Language · Idioma"
            onClick={() => setLanguage(LANGS[(LANGS.indexOf(getLang()) + 1) % LANGS.length])}>
            {getLang().toUpperCase()}
          </button>
          <button className="user-btn config-btn" onClick={() => go('/config')} aria-label={t('Config')}>
            <span aria-hidden="true">⚙️</span><span className="config-label"> {t('Config')}</span>
          </button>
          <button className="user-btn user-name-btn" onClick={() => go('/users')} aria-label={t('Users')}>
            <span aria-hidden="true">👤</span> {user?.name ?? '…'}
          </button>
        </div>
      </div>
      {tracker === 'food' ? <FoodHome query={query} /> : tracker === 'body' ? <BodyHome /> : tracker === 'exercise' ? <ExerciseHome />
        : <p className="muted tracker-soon">{t('Not built yet.')}</p>}
    </div>
  )
}

export const trackerName = ([, en, es]) => (getLang() === 'es' ? es : en)

// The tracker dropdown, shaped like the homescreen's menus, in the sync icon's grey: a ringed toggle; its list drops
// below it, one button per tracker (the current one ringed, like the toggle). A tap outside or Escape closes it.
function TrackerPicker({ tracker }) {
  const [open, setOpen] = useState(false)
  useEscape(open, () => setOpen(false))
  const pick = (k) => { setOpen(false); if (k !== tracker) setTracker(k) }
  return (
    <div className="tracker-picker">
      <button className={`tracker-toggle${open ? ' open' : ''}`} onClick={() => setOpen(!open)}
        aria-haspopup="menu" aria-expanded={open} aria-label={t('Tracker')}>
        <span>{trackerName(TRACKERS.find(([k]) => k === tracker))}</span> <Chevron dir="right" />
      </button>
      {open && (
        <>
          <div className="tracker-backdrop" onClick={() => setOpen(false)} />
          <div className="tracker-menu" role="menu">
            {TRACKERS.map((tr) => (
              <button key={tr[0]} role="menuitemradio" aria-checked={tr[0] === tracker}
                className={tr[0] === tracker ? 'current' : ''} onClick={() => pick(tr[0])}>
                {trackerName(tr)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// The food tracker: the dashboard, and its add and modify buttons.
function FoodHome({ query }) {
  const win = WINDOWS.includes(query.win) ? query.win : WINDOWS[0]
  const winIdx = WINDOWS.indexOf(win)
  const touchX = useRef(null)
  const day = useToday()
  // Daily window only: the day shown (the day arrows); at most tomorrow, to preview its (weekly-corrected) bounds.
  const inRange = (d) => d && day && d !== day && d <= addDays(day, 1)
  const picked = inRange(query.day) ? query.day : undefined
  const back = picked ? daysBetween(picked, day) : 0 // −1 = tomorrow
  const setView = (w, d) => {
    const qs = new URLSearchParams({ ...(w !== WINDOWS[0] && { win: w }), ...(inRange(d) && { day: d }) }).toString()
    replace(`/${qs ? `?${qs}` : ''}`)
  }

  const data = useLiveQuery(() => loadDashboard({ win, day, picked }), [win, day, picked])
  const dashRef = useRef(null)
  useFitPie(dashRef, !!data?.pie)
  useOverflowMark(dashRef)

  const otherDay = win === 'daily' && back !== 0 && data ? data.first : null
  const openBreakdown = (key) => go(`/breakdown/${key}?from=${data.first}&to=${data.last}&win=${win}`)
  const shift = (d) => setView(WINDOWS[(winIdx + d + WINDOWS.length) % WINDOWS.length], picked)
  const stepDay = (n) => day && setView(win, addDays(picked ?? day, n))
  const onTouchEnd = (e) => {
    const dx = e.changedTouches[0].clientX - (touchX.current ?? 0)
    if (Math.abs(dx) > 40) shift(dx < 0 ? 1 : -1)
  }

  return (
    <>
      <header
        className="window-header"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={onTouchEnd}
      >
        <button className="icon" onClick={() => shift(-1)} aria-label={t('Previous window')}><Chevron /></button>
        <div>
          <div className="win-name">{t(WINDOW_NAMES[win])}</div>
          <div className="win-range">{data ? windowTitle(win, data.first, data.last, back) : '…'}</div>
          <div className="dots">{WINDOWS.map((w) => <span key={w} className={w === win ? 'on' : ''} />)}</div>
        </div>
        <button className="icon" onClick={() => shift(1)} aria-label={t('Next window')}><Chevron dir="right" /></button>
      </header>
      {win === 'daily' && (
        // Previous / next day; the middle button jumps back to today. No days after tomorrow.
        <div className="day-step">
          <button className="icon" onClick={() => stepDay(-1)} aria-label={t('Previous day')}><Chevron /></button>
          <button className="secondary" onClick={() => setView(win)} disabled={back === 0}>{t('Today')}</button>
          <button className="icon" onClick={() => stepDay(1)} disabled={back < 0} aria-label={t('Next day')}><Chevron dir="right" /></button>
        </div>
      )}

      {/* Only the dashboard scrolls; the header and the buttons stay in view. */}
      <main className="home-main">
        {data && (
          <section ref={dashRef} className={`dashboard ${data.style}${data.pie ? ' with-pie' : ''}`}>
            {data.pie && <PieTile data={data} />}
            {data.rows.map((r) => {
              const n = data.total[r.key]
              const val = r.key === 'energy' ? calories(data.total) : n ?? zero()
              const Item = data.style === 'bars' ? BarRow : GaugeTile
              return <Item key={r.key} row={r} val={val} range={data.targets[r.key]} adj={data.adj} onOpen={() => openBreakdown(r.key)} />
            })}
            <p className="muted">
              {plural(data.count, '{n} consumption', '{n} consumptions')}
              {win !== 'daily' && ` · ${plural(data.days, 'per day, over {n} day with consumptions', 'per day, over {n} days with consumptions')}`}
              {data.failed > 0 && <span className="warn"> · {t("{n} couldn't be computed", { n: data.failed })}</span>}
            </p>
          </section>
        )}
        {/* + and ✎ list the same words (plural), so switching between them changes nothing's size. */}
        <ActionBar
          add={[
            [t('Consumptions'), () => go(`/consumptions?${otherDay ? `day=${otherDay}&` : ''}new`)],
            [t('Targets'), () => go('/targets?new')],
            [t('Temp notes'), () => go('/notes?new')],
            [t('Foods'), () => go('/foods/new')],
          ]}
          modify={[
            [t('Consumptions'), () => go(`/consumptions${otherDay ? `?day=${otherDay}` : ''}`)],
            [t('Targets'), () => go('/targets')],
            [t('Temp notes'), () => go('/notes')],
            [t('Foods'), () => go('/foods')],
          ]}
        />
      </main>
    </>
  )
}
