// Analysis: a nutrient's breakdown (Breakdown.jsx; core.js breakdown, breakdownGroup, renameGroup, ungroup), the foods
// ranked by it (Explore.jsx; core.js explore, exploreFind, explorePicked) and the time graphs (Graphs.jsx; core.js
// graphs, graphsReadout). The views say what goes where (bars and charts in fractions or % of their size); these
// only draw it in characters.
import { Screen } from '../host.js'
import { COLOR, pad, spanParts } from '../draw.js'
import { checkParts } from '../widgets.js'
import { energy } from './consumptions.js'

// --- Breakdown -----------------------------------------------------------------------------------------------------

/** `.bd-bar` in `w` cells: solid to the interval's low end, shaded to its high end, │ at the value. */
function bdBar(b, w, colour) {
  const cells = []
  const at = (x) => Math.round(x * w)
  const lo = at(b.err ? b.lo : b.mean)
  const hi = b.err ? at(b.hi) : lo
  for (let i = 0; i < w; i++) cells.push(i < lo ? ['█', colour] : i < hi ? ['▒', colour] : ['·', 'grey'])
  if (b.err) {
    const m = Math.min(w - 1, Math.max(0, Math.floor(b.mean * w)))
    cells[m] = ['│', 'bold white']
  }
  return joinRuns(cells)
}

/** Runs of one style as one part. */
function joinRuns(cells) {
  const out = []
  for (const [ch, st] of cells) {
    const last = out.at(-1)
    if (last && last[1] === st) last[0] += ch
    else out.push([ch, st])
  }
  return out
}

export class Breakdown extends Screen {
  get title() {
    return this.data.bd?.title ?? this.t('Breakdown')
  }
  start() {
    this.nutrient = this.parts[1]
    this.picked = new Set()
    this.open = new Set()
    this.names = {} // groups' names as typed
    this.groupName = ''
    this.watch('bd', () => this.core.breakdown(this.nutrient, this.query))
  }
  header(ui) {
    const v = this.data.bd
    if (!v) return
    ui.line([v.subtitle, 'grey'], v.unknown ? null : ['   ', ui.button(`🔍 ${this.t('Explore')}`, () => this.host.go(v.explore))])
  }
  render(ui) {
    const t = this.t
    const v = this.data.bd
    if (!v) return ui.line(['…', 'grey'])
    if (v.unknown) return ui.line([t('Unknown nutrient.'), 'grey'])
    const colour = COLOR[v.cls] ?? 'cyan'
    ui.line([v.total.value, `bold ${colour}`], ` ${v.total.unit} ${v.total.pm} `, [v.total.range, 'grey'])
    if (v.per) {
      ui.line(ui.button(` ${t('Total')} `, () => this.host.go(v.per.total, { replace: true }), v.per.kcal ? 'cyan' : 'inverse bold'), ' ',
        ui.button(` ${t('per 100 kcal')} `, () => this.host.go(v.per.perKcal, { replace: true }), v.per.kcal ? 'inverse bold' : 'cyan'))
    }
    const mode = v.views.some((x) => x.key === this.mode) ? this.mode : v.view
    ui.line(v.views.map((x) => [ui.button(` ${x.label} `, () => (this.mode = x.key), x.key === mode ? 'inverse bold' : 'cyan'), ' ']))
    ui.blank()
    if (v.empty) ui.line([v.empty, 'grey'])
    else if (mode === 'days') for (const d of v.days) this.row(ui, d, colour, false)
    else if (mode === 'quintiles') {
      const byKey = new Map(v.rows.map((r) => [r.key, r]))
      for (const q of v.quintiles) {
        ui.line([q.name, 'bold'], [q.info, 'grey'])
        for (const k of q.keys) if (byKey.has(k)) this.row(ui, byKey.get(k), colour, true)
        ui.blank()
      }
    } else for (const e of v.rows) this.row(ui, e, colour, true)
    if (v.notes || v.failed) ui.line(v.notes ? [`${v.notes} `, 'grey'] : null, v.failed ? [v.failed, 'orange'] : null)
    // Ticked entries: grouped from here.
    const ticked = v.rows.filter((e) => this.picked.has(e.key))
    if (mode !== 'days' && ticked.length) {
      ui.blank()
      const group = async () => {
        if (ticked.length < 2) return this.host.say(t('Tick two or more to group them.'), 'yellow')
        await this.core.breakdownGroup(this.nutrient, this.query, ticked.map((e) => e.key), this.groupName)
        this.picked.clear()
        this.groupName = ''
      }
      ui.line([t('{n} selected', { n: ticked.length }), 'bold'], '  ', ui.input('group-name', this.groupName, (x) => {
        this.groupName = x
        this.host.draw()
      }, { placeholder: t('Name (optional)'), width: 20, submit: group }), '  ', ui.button(t('Group'), group, ticked.length >= 2 ? 'inverse green' : 'grey'),
      '  ', ui.button(t('Clear'), () => {
        this.picked.clear()
        this.groupName = ''
      }))
    }
  }
  /** An entry: a tick (to group it), its name (a group folds open), value and share, its bar and the line under it. */
  row(ui, e, colour, tick) {
    const t = this.t
    const open = this.open.has(e.key)
    const toggle = (set, k) => (set.has(k) ? set.delete(k) : set.add(k))
    const press = e.group ? () => toggle(this.open, e.key) : () => e.link && this.host.go(e.link)
    ui.line(tick ? [ui.button(this.picked.has(e.key) ? '[x]' : '[ ]', () => toggle(this.picked, e.key), 'grey'), ' '] : null,
      ui.button(`${e.group ? (open ? '▾ ' : '▸ ') : ''}${e.label}`, press, 'bold cyan'), e.made ? [` ${e.made}`, 'yellow'] : null,
      '  ', [e.value, 'bold'], [e.more, 'grey'])
    ui.line(tick ? '    ' : '', bdBar(e.bar, Math.max(10, Math.min(50, ui.cols - 8)), colour))
    ui.line(tick ? '    ' : '', [e.sub, 'grey'])
    if (open) {
      const rename = () => this.core.renameGroup(e.groupId, this.names[e.key] ?? e.name ?? '')
      ui.line('      ', ui.input(`name-${e.key}`, this.names[e.key] ?? e.name ?? '', (x) => {
        this.names[e.key] = x
        this.host.draw()
      }, { placeholder: t('Group name'), width: 24, submit: rename }), '  ', ui.button(t('Rename'), rename), '  ',
      ui.button(t('Ungroup'), async () => {
        await this.core.ungroup(e.groupId)
        this.open.delete(e.key)
      }, 'red'))
      for (const m of e.members) {
        ui.line('      ', ui.button(m.label, () => this.host.go(m.link), 'cyan'), m.made ? [` ${m.made}`, 'yellow'] : null, '  ', [m.value, 'bold'], [m.more, 'grey'])
        ui.line('        ', [m.sub, 'grey'])
      }
    }
  }
}

// --- Explore -------------------------------------------------------------------------------------------------------

// The list stops here; one found by name shows from just above it.
const EXPLORE_ROWS = 200

export class Explore extends Screen {
  get title() {
    return this.data.ex?.title ?? this.t('Explore')
  }
  start() {
    this.nutrient = this.parts[1]
    this.off = []
    this.loggedOnly = false
    this.q = ''
    this.match = -1
    this.pickedId = null
    this.chartOpen = true
    this.load()
  }
  load() {
    this.watch('ex', () => this.core.explore(this.nutrient, this.off, this.loggedOnly))
    this.find()
  }
  async find() {
    const q = this.q
    const i = q.trim() ? await this.core.exploreFind(this.nutrient, this.off, this.loggedOnly, q) : -1
    if (q !== this.q) return
    this.match = i
    this.host.draw()
  }
  pick(id) {
    this.pickedId = id
    this.host.draw()
  }
  header(ui) {
    ui.line([this.t('Explore'), 'grey'])
  }
  render(ui) {
    const t = this.t
    const v = this.data.ex
    if (!v) return ui.line(['…', 'grey'])
    if (v.unknown) return ui.line([v.empty, 'grey'])
    const rows = v.rows
    const picked = rows.find((r) => r.id === this.pickedId) ?? rows[0]
    if (picked && this.top?.id !== picked.id && this.asked !== picked.id) {
      this.asked = picked.id
      this.core.explorePicked(this.nutrient, picked.id).then((top) => {
        this.top = top && { ...top, id: picked.id }
        this.host.draw()
      })
    }
    const top = this.top?.id === picked?.id ? this.top : null
    if (top) {
      ui.line(ui.button(this.chartOpen ? '▾' : '▸', () => (this.chartOpen = !this.chartOpen), 'grey'), ' ',
        ui.button(top.label, () => this.host.go(top.link), 'bold cyan'), [top.per, 'grey'])
      if (this.chartOpen) energy(ui, top.chart, t)
      ui.blank()
    }
    ui.line(ui.input('find', this.q, (x) => {
      this.q = x
      this.host.draw()
      this.find()
    }, { placeholder: t('Find in the list'), width: 30, submit: () => this.match >= 0 && this.pick(rows[this.match].id) }),
    this.q.trim() && this.match < 0 ? ['  ', [t('Not in the list.'), 'grey']] : null)
    // Filters, folded.
    const on = v.dbs.filter((d) => d.on).map((d) => d.label || d.name).join(', ') || '–'
    ui.line(ui.button(`${this.filtersOpen ? '▾' : '▸'} ${t('Databases')}: ${on}${this.loggedOnly ? ` · ${t('Logged only')}` : ''}`, () => (this.filtersOpen = !this.filtersOpen), 'grey'))
    if (this.filtersOpen) {
      ui.line('  ', v.dbs.map((d) => [checkParts(ui, d.on, d.label || d.name, (x) => {
        this.off = x ? this.off.filter((n) => n !== d.name) : [...this.off, d.name]
        this.load()
      }), '  ']), '   ', checkParts(ui, this.loggedOnly, t('Logged only'), (x) => {
        this.loggedOnly = x
        this.load()
      }))
    }
    ui.blank()
    if (!rows.length) return ui.line([v.empty, 'grey'])
    // The rows in sight: the first ones, or from just above the match (right under the box, where the cursor is).
    const from = this.match >= 0 ? Math.max(0, this.match - 2) : 0
    if (from) ui.line([`… ${from} above`, 'grey'])
    const w = Math.min(50, Math.max(20, ...rows.slice(from, from + EXPLORE_ROWS).map((r) => r.label.length + 1)))
    rows.slice(from, from + EXPLORE_ROWS).forEach((r, k) => {
      const i = from + k
      const style = r.id === picked?.id ? 'bold inverse' : i === this.match ? 'bold yellow' : 'cyan'
      ui.line(ui.button(pad(r.label, w), () => this.pick(r.id), style), [r.value, 'bold'], [` ${r.pm}`, 'grey'])
      ui.line('  ', [r.text, 'grey'])
    })
    if (rows.length > from + EXPLORE_ROWS) ui.line([`… ${rows.length - from - EXPLORE_ROWS} more: find one by name`, 'grey'])
  }
}

// --- Time graphs ----------------------------------------------------------------------------------------------------

const CHART_ROWS = 8
const ZONE_BG = 'bg=24,58,34' // the target's range
const WEEK_BG = 'bg=48,52,62' // the 7-day average's band
const BOTH_BG = 'bg=44,78,58'

export class Graphs extends Screen {
  get title() {
    return this.t('Time graphs')
  }
  start() {
    this.view = { days: this.query.days, end: this.query.end }
    this.daysBox = null
    this.watch('g', () => this.core.graphs(this.view))
  }
  /** The window: `days` (the default left out), `end` (today left out), as the route keeps them. */
  setView(days, end) {
    const v = this.data.g
    this.view = { ...(days !== v.defaultDays && { days: String(days) }), ...(end && end < v.today && { end }) }
    this.daysBox = null
    this.sel = null
    this.watch('g', () => this.core.graphs(this.view))
  }
  /** The day read out under every chart: picked, else the last one. */
  shown(v) {
    return v.list.includes(this.sel) ? this.sel : v.list.at(-1)
  }
  readouts(v, day) {
    const key = `${v.last} ${v.span} ${day}`
    if (this.readKey !== key) {
      this.readKey = key
      this.core.graphsReadout(this.view, day).then((r) => {
        if (this.readKey !== key) return
        this.read = r
        this.host.draw()
      }).catch(() => {})
    }
    return this.read ?? {}
  }
  header(ui) {
    const v = this.data.g
    if (!v) return
    const t = this.t
    ui.line([v.subtitle, 'grey'])
    // The slider's stops, as many lines as they take.
    let row = []
    let w = 0
    v.stops.forEach((s, i) => {
      if (w + s.label.length + 1 > ui.cols && row.length) {
        ui.line(row)
        row = []
        w = 0
      }
      row.push(ui.button(s.label, () => this.setView(s.days, v.last), i === v.stop ? 'inverse bold' : 'cyan'), ' ')
      w += s.label.length + 1
    })
    ui.line(row)
    const shift = Math.max(1, Math.round(v.span / 2))
    const move = (d) => this.setView(v.span, this.host.app.addDays(v.last, d))
    ui.line(ui.input('days', this.daysBox ?? String(v.span), (x) => {
      this.daysBox = x
      const n = Number(x)
      if (Number.isInteger(n) && n >= 1 && n <= v.maxDays) this.setView(n, v.last)
      else this.host.draw()
    }, { width: 4 }), [` ${t('days')}  `, 'grey'],
    ui.button('«', () => move(-shift)), ' ', ui.button('»', () => move(shift)), '  ',
    v.last !== v.today ? ui.button(t('Today'), () => this.setView(v.span, null)) : null, '   ',
    [`${t('Day')} `, 'grey'], ui.button('◂', () => this.step(v, -1)), ' ', [this.shown(v), 'bold'], ' ', ui.button('▸', () => this.step(v, 1)))
  }
  step(v, d) {
    const i = v.list.indexOf(this.shown(v))
    this.sel = v.list[Math.min(v.list.length - 1, Math.max(0, i + d))]
  }
  render(ui) {
    const v = this.data.g
    if (!v) return ui.line(['…', 'grey'])
    const day = this.shown(v)
    const read = this.readouts(v, day)
    for (const c of v.charts) this.chart(ui, c, v, day, read[c.key])
  }
  /** A chart: per day a column (the target's range, the interval shaded, the estimate ━; a measure's dot ●), the
   * 7-day average as a band behind, the gridlines' values at the left; the day read out under it. */
  chart(ui, c, v, day, read) {
    const t = this.t
    ui.blank()
    ui.line([c.label, `bold ${COLOR[c.cls] ?? ''}`], [` ${c.unit}`, 'grey'], ['   ', null], [' ', WEEK_BG], [` ${t('7-day average')}`, 'grey'])
    const n = v.list.length
    const yw = Math.max(4, ...c.grid.map((g) => g.text.length)) + 1
    const room = Math.max(10, ui.cols - yw - 2)
    // Columns: a day each (up to 3 cells wide when there's room), or several days a cell.
    const per = n <= room ? Math.max(1, Math.min(3, Math.floor(room / n))) : 0
    const W = per ? n * per : room
    const dayAt = (x) => (per ? Math.floor(x / per) : Math.min(n - 1, Math.floor((x * n) / W)))
    const picked = v.list.indexOf(day)
    const H = CHART_ROWS
    const gridRow = new Map(c.grid.map((g) => [Math.min(H - 1, Math.max(0, Math.round((1 - g.at / 100) * H - 0.5))), g.text]))
    for (let r = 0; r < H; r++) {
      const lo = ((H - 1 - r) / H) * 100
      const hi = ((H - r) / H) * 100
      const mid = (lo + hi) / 2
      const cells = []
      for (let x = 0; x < W; x++) {
        const i = dayAt(x)
        const col = c.columns[i]
        const wk = c.week[i + 1] // the average's point at this day's middle (the first is the day before)
        const inWeek = wk && 100 - wk.hi <= hi && 100 - wk.lo >= lo
        const inZone = col.zones.some((z) => z.from <= hi && z.to >= lo)
        let bg = inZone && inWeek ? BOTH_BG : inZone ? ZONE_BG : inWeek ? WEEK_BG : ''
        let ch = gridRow.has(r) ? '┈' : ' '
        let fg = 'grey'
        const piece = col.pieces.find((p) => p.from < hi && p.to > lo)
        if (piece) [ch, fg] = ['▒', COLOR[piece.region] ?? 'grey']
        if (col.mean != null && col.mean >= lo && (col.mean < hi || (r === 0 && col.mean <= hi))) [ch, fg] = ['━', 'bold white']
        if (col.dot) {
          if (col.dot.lo != null && col.dot.hi != null && Math.min(col.dot.lo, col.dot.hi) < hi && Math.max(col.dot.lo, col.dot.hi) > lo) [ch, fg] = ['│', 'white']
          if (col.dot.at >= lo && (col.dot.at < hi || (r === 0 && col.dot.at <= hi))) [ch, fg] = ['●', 'bold white']
        }
        if (i === picked && ch === ' ') bg ||= 'bg=34,38,46'
        cells.push([ch, `${fg} ${bg}`.trim()])
      }
      ui.line([`${(gridRow.get(r) ?? '').padStart(yw - 1)} `, 'grey'], joinRuns(cells))
    }
    // Under the chart: the picked day marked, then a few dates.
    const marks = Array.from({ length: W }, (_, x) => (dayAt(x) === picked ? '▲' : ' ')).join('')
    ui.line(' '.repeat(yw), [marks, 'yellow'])
    const dates = Array(W).fill(' ')
    v.xLabels.forEach((l, k) => {
      const len = l.text.length
      const at = k === 0 ? 0 : k === v.xLabels.length - 1 ? W - len : Math.round(l.at * W - len / 2)
      for (let j = 0; j < len; j++) if (at + j >= 0 && at + j < W) dates[at + j] = l.text[j]
    })
    ui.line(' '.repeat(yw), [dates.join(''), 'grey'])
    if (read) {
      ui.line(read.link ? ui.button('›', () => this.host.go(read.link)) : ' ', ' ', spanParts(read.line1))
      ui.line('  ', spanParts(read.line2))
    }
  }
}
