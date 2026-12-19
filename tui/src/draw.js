// Drawing bits shared by the screens: the views' colours, macro lines, bars, amounts, rich-text spans.

/** core.js colour names (the web's CSS classes) -> terminal styles. */
export const COLOR = {
  'c-prot': 'prot', 'c-fat': 'fat', 'c-carb': 'carb', 'c-kcal': 'kcal',
  ok: 'kcal', under: 'prot', over: 'prot', none: 'grey', warn: 'orange', kcal: 'kcal', prot: 'prot', fat: 'fat', carb: 'carb',
  range: 'cyan', accent: 'blue',
}

/** core.js macroLine: "P 12 ±1 · F 5 · C 30 · 230 kcal", each part in its colour. */
export function macroParts(m) {
  if (!m) return []
  if (!m.ok) return [['nutrients unknown', 'orange']]
  const out = []
  m.parts.forEach((p, i) => {
    if (i) out.push([' · ', 'grey'])
    out.push([p.text, COLOR[p.color]])
    if (p.pm) out.push([` ${p.pm}`, 'grey'])
    if (p.after) out.push([p.after, COLOR[p.color]])
  })
  return out
}

/**
 * A dashboard bar (core.js home rows' `bar`, in % of its width) as `w` cells: the fill solid up to the interval's low
 * end, shaded through it, each piece in its region's colour; the target's min and max as ticks over the track.
 */
export function barParts(bar, w) {
  if (!bar) return []
  const cells = []
  const at = (pct) => Math.min(w - 1, Math.max(0, Math.floor((pct / 100) * w)))
  for (let i = 0; i < w; i++) {
    const mid = ((i + 0.5) / w) * 100
    const piece = (bar.pieces ?? []).find((p) => mid >= p.from && mid < p.to)
    if (piece) cells.push([piece.hatched ? '▒' : '█', bar.dummy ? 'grey' : COLOR[piece.region] ?? 'grey'])
    else cells.push(['·', 'grey'])
  }
  for (const x of [bar.minAt, bar.maxAt]) {
    if (x == null) continue
    const i = at(x)
    const filled = cells[i][0] !== '·'
    cells[i] = [filled ? cells[i][0] : '│', filled ? `${cells[i][1]} underline` : 'white']
  }
  // Runs of one style as one part.
  const out = []
  for (const [ch, st] of cells) {
    const last = out.at(-1)
    if (last && last[1] === st) last[0] += ch
    else out.push([ch, st])
  }
  return out
}

/** A money amount (core.js moneyAmount): green above zero, red below. */
export const amountParts = (a) => [[a.amount, a.pos ? 'green' : a.neg ? 'red' : null], ` ${a.currency}`]

/** core.js rich text spans ({t, b, m, c}) as parts. */
export const spanParts = (spans) => (spans ?? []).map((s) => [s.t, [s.b && 'bold', s.m && 'grey', s.c && COLOR[s.c]].filter(Boolean).join(' ')])

/** `s` padded with spaces to `n` columns. */
export const pad = (s, n) => {
  s = String(s ?? '')
  return s.length >= n ? `${s} ` : s + ' '.repeat(n - s.length)
}

/** A QR code's rows ("1" dark) two to a line, in half blocks, with its quiet zone. Dark modules as the terminal's background. */
export function qrLines(rows) {
  const n = rows.length
  const dark = (r, c) => r >= 0 && r < n && c >= 0 && c < n && rows[r][c] === '1'
  const out = []
  for (let r = -2; r < n + 2; r += 2) {
    let s = ''
    for (let c = -2; c < n + 2; c++) {
      const top = !dark(r, c), bottom = !dark(r + 1, c)
      s += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' '
    }
    out.push(s)
  }
  return out
}

// --- Pictures in half blocks: two pixels a character, in 24-bit colour -------------------------------------------

const rgb = (c) => c.map((x) => Math.round(Math.max(0, Math.min(255, x)))).join(',')
const mixRgb = (a, b, w) => a.map((x, i) => x * (1 - w) + b[i] * w)

/** Pixels (rows of [r, g, b] or null for nothing) as lines of parts: ▀ with the top pixel as its colour, the bottom as its background. */
export function pixelLines(px) {
  const out = []
  for (let y = 0; y < px.length; y += 2) {
    const cells = []
    for (let x = 0; x < px[y].length; x++) {
      const top = px[y][x]
      const bottom = px[y + 1]?.[x] ?? null
      cells.push(top && bottom ? ['▀', `fg=${rgb(top)} bg=${rgb(bottom)}`] : top ? ['▀', `fg=${rgb(top)}`] : bottom ? ['▄', `fg=${rgb(bottom)}`] : [' ', null])
    }
    const parts = []
    for (const [ch, st] of cells) {
      const last = parts.at(-1)
      if (last && last[1] === st) last[0] += ch
      else parts.push([ch, st])
    }
    out.push(parts)
  }
  return out
}

/**
 * The energy pie (pie.js pieScene, as Home.jsx PieCanvas paints it): calories as the radius (square: the height), the
 * macros' shares as turns. Its pixels: the levels, the bars' edges, the eaten ring's arcs and its parts outside the
 * target, the macros' error ranges, the ring's edges, the targets' dashed edges.
 */
export function pieLines(sc) {
  const { n, S, square } = sc
  const R = n / 2
  const at = square
    ? (px, py) => [n - py, px / (2 * n)]
    : (px, py) => {
      const t = Math.atan2(px - R, -(py - R)) / (2 * Math.PI)
      return [Math.hypot(px - R, py - R), t < 0 ? t + 1 : t]
    }
  const xy = square ? (t, L) => [2 * t * n, n - L] : (t, L) => [R + L * Math.sin(t * 2 * Math.PI), R - L * Math.cos(t * 2 * Math.PI)]
  const inArc = (t, from, to) => (t >= from && t <= to) || (!square && ((t - 1 >= from && t - 1 <= to) || (t + 1 >= from && t + 1 <= to)))
  const px = []
  for (let y = 0; y < n; y++) {
    const row = []
    for (let x = 0; x < n; x++) {
      const [L, t] = at(x + 0.5, y + 0.5)
      if (L > S || L < 0) {
        row.push(null)
        continue
      }
      const segs = sc.levels[Math.min(sc.levels.length - 1, Math.floor(L))]
      let c = (segs.find((sg) => t < sg.to) ?? segs.at(-1)).c
      if (sc.barEdges.some((e) => Math.abs(L - e) < 0.5)) c = sc.barLine
      if (Math.abs(L - sc.mid) <= Math.max(0.5, sc.thick / 2)) for (const a of sc.arcs) if (inArc(t, a.from, a.to)) c = a.c
      for (const d of sc.dims) if (L >= d.L0 && L <= d.L1 && inArc(t, d.from, d.to)) c = d.c
      for (const e of sc.errs) {
        const pts = e.pts
        if (L < pts[0].L || L > pts.at(-1).L) continue
        const j = Math.max(0, pts.findIndex((p) => p.L >= L) - 1)
        const [p, q] = [pts[j], pts[j + 1] ?? pts[j]]
        const w = q.L > p.L ? (L - p.L) / (q.L - p.L) : 0
        if (inArc(t, p.from + (q.from - p.from) * w, p.to + (q.to - p.to) * w)) c = (x + y) % 3 === 0 ? e.hatch : mixRgb(c, e.c, 0.4)
      }
      if (sc.edges.some((e) => Math.abs(L - e) < 0.5)) c = [255, 255, 255]
      row.push(c)
    }
    px.push(row)
  }
  // The macros' targets' edges, dashed: straight from 0 kcal, then as they curve.
  const dot = (t, L) => {
    const [x, y] = xy(t, L)
    const r = px[Math.floor(y)]
    if (r?.[Math.floor(x)] && Math.floor(L) % 3 !== 2) r[Math.floor(x)] = mixRgb(r[Math.floor(x)], [255, 255, 255], 0.55)
  }
  for (const ln of sc.lines) for (let L = ln.L0; L <= ln.L1; L += 0.5) dot(ln.t, L)
  for (const curve of sc.curves) {
    for (let i = 1; i < curve.length; i++) {
      const [a, b] = [curve[i - 1], curve[i]]
      if (!a || !b) continue
      for (let s = 0; s <= 4; s++) dot(a.t + ((b.t - a.t) * s) / 4, a.L + ((b.L - a.L) * s) / 4)
    }
  }
  return pixelLines(px)
}

/**
 * An exercise's trend (core.js exerciseTrend): each session's average ● and max ▴ (0–1 across and up) on `w` × `h`
 * characters, the ticks' values at the left.
 */
export function trendLines(tr, w, h) {
  const yw = Math.max(...tr.ticks.map((k) => k.text.length), 2) + 1
  const grid = Array.from({ length: h }, () => Array.from({ length: w }, () => [' ', null]))
  const rowOf = (y) => Math.min(h - 1, Math.max(0, Math.round((1 - y) * (h - 1))))
  const colOf = (x) => Math.min(w - 1, Math.max(0, Math.round(x * (w - 1))))
  const labels = new Map(tr.ticks.map((k) => [rowOf(k.y), k.text]))
  for (const r of labels.keys()) for (let x = 0; x < w; x++) grid[r][x] = ['┈', 'grey']
  for (const p of tr.points) {
    if (!tr.single) grid[rowOf(p.max)][colOf(p.x)] = ['▴', 'grey']
    grid[rowOf(p.avg)][colOf(p.x)] = ['●', 'cyan']
  }
  const lines = grid.map((cells, r) => [[`${(labels.get(r) ?? '').padStart(yw - 1)} `, 'grey'], ...cells])
  lines.push([' '.repeat(yw), [tr.start + ' '.repeat(Math.max(1, w - tr.start.length - tr.end.length)) + tr.end, 'grey']])
  return lines
}
