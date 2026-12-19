// Drawing bits shared by the screens: the views' colours, macro lines, bars, amounts, rich-text spans.

/** core.js colour names (the web's CSS classes) -> terminal styles. */
export const COLOR = {
  'c-prot': 'prot', 'c-fat': 'fat', 'c-carb': 'carb', 'c-kcal': 'kcal',
  ok: 'kcal', under: 'prot', over: 'prot', none: 'grey', warn: 'orange', kcal: 'kcal', prot: 'prot', fat: 'fat', carb: 'carb',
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
