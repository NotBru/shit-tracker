// The homescreen (Home.jsx; core.js home): the tracker picked on top, then food's dashboard, body's averages, the
// exercise dashboard or Money.
import { Screen } from '../host.js'
import { amountParts, barParts, macroParts, pad, pieLines, trendLines } from '../draw.js'
import { choiceParts } from '../widgets.js'
import { BucketEditor, BudgetEditor, RatesEditor, lockBox } from './money.js'

export class Home extends Screen {
  get title() {
    return 'Shit Tracker'
  }
  start() {
    this.view = this.query // food's window and day: its own route, as on the web (home's `query`)
    this.open = new Set() // spending categories unfolded
    this.watch('home', () => this.core.home(this.view))
    // Shared buckets sync while Money shows (as the apps' every 20 s; moneyShare.js).
    this.moneyTimer = setInterval(() => this.data.home?.money && !this.data.home.money.locked && this.core.moneySync().catch(() => {}), 20_000)
  }
  stop() {
    clearInterval(this.moneyTimer)
    super.stop()
  }
  setView(route) {
    const q = Object.fromEntries(new URLSearchParams(route.split('?')[1] ?? ''))
    this.view = q
    this.watch('home', () => this.core.home(this.view))
  }

  header(ui) {
    const h = this.data.home
    if (!h) return
    ui.line(
      h.trackers.flatMap((tr) => [ui.button(` ${tr.name} `, () => this.core.setTracker(tr.key), tr.key === h.tracker ? 'inverse bold' : 'cyan'), ' ']),
      '  ',
      ui.button(`👤 ${h.user}`, () => this.host.go('/users')),
      '  ',
      ui.button('EN|ES', () => this.core.nextLanguage()),
      '  ',
      ui.button('⚙ Config', () => this.host.go('/config')),
      '  ',
      ui.button(`▤ ${this.t('Data')}`, () => this.host.go('/data')),
      '  ',
      ui.button(`📈 ${this.t('Analysis')}`, () => this.host.go('/graphs')),
      h.version ? [`  ${h.version}`, 'grey'] : null,
    )
  }

  render(ui) {
    const h = this.data.home
    if (!h) return ui.line(['…', 'grey'])
    if (h.body) return this.body(ui, h.body)
    if (h.exercise) return this.exercise(ui, h.exercise)
    if (h.money) return this.money(ui, h.money)
    if (h.rows) return this.food(ui, h)
  }

  /** + and ✎: one button per list, as Home.jsx's ActionBar. */
  actions(ui, add, modify) {
    ui.blank()
    ui.line(['+ ', 'bold green'], add.flatMap(([label, route]) => [ui.button(label, () => this.host.go(route)), '  ']))
    ui.line(['✎ ', 'bold yellow'], modify.flatMap(([label, route]) => [ui.button(label, () => this.host.go(route)), '  ']))
  }

  // --- Food --------------------------------------------------------------------------------------------------------

  food(ui, h) {
    const t = this.t
    ui.line(
      ui.button('‹', () => this.setView(h.prevWin)), ' ', [h.winName, 'bold'], ' ', ui.button('›', () => this.setView(h.nextWin)),
      '   ',
      h.daily ? ui.button('◀', () => this.setView(h.prevDay)) : null, ' ', [h.title, 'bold'], ' ',
      h.daily && h.nextDay ? ui.button('▶', () => this.setView(h.nextDay)) : null,
      h.todayView ? ['  ', ui.button(t('Today'), () => this.setView(h.todayView))] : null,
    )
    ui.blank()
    if (h.pie) this.pie(ui, h)
    const labelW = Math.max(...h.rows.map((r) => r.label.length), 8) + 1
    const valW = Math.max(...h.rows.map((r) => `${r.value} ${r.pm}`.length), 6) + 1
    const barW = Math.max(10, Math.min(40, ui.cols - labelW - valW - 30))
    for (const r of h.rows) {
      ui.line(
        ui.button(pad(r.label, labelW), () => this.host.go(r.open), r.color && { 'c-prot': 'prot', 'c-fat': 'fat', 'c-carb': 'carb', 'c-kcal': 'kcal' }[r.color]),
        [pad(`${r.value} ${r.pm}`, valW), 'bold'],
        barParts(r.bar, barW),
        r.rangeLine ? [`  ${r.rangeLine}`, r.bar?.status === 'ok' ? 'kcal' : r.bar?.status === 'none' ? 'grey' : 'prot'] : null,
        r.budget ? [`  Δ ${r.budget.text}`, r.budget.over ? 'prot' : 'kcal'] : null,
      )
      if (r.err) ui.line(' '.repeat(labelW + valW), [r.err, 'grey'])
    }
    ui.blank()
    ui.line([h.summary, 'grey'], h.failed ? [` · ${h.failed}`, 'orange'] : null)
    this.actions(ui,
      [[t('Consumptions'), h.addConsumption], [t('Targets'), '/targets?new'], [t('Temp notes'), '/notes?new'], [t('Foods'), '/foods/new']],
      [[t('Consumptions'), h.consumptions], [t('Targets'), '/targets'], [t('Temp notes'), '/notes'], [t('Foods'), '/foods']])
  }

  /**
   * The energy pie (Config: Energy chart), as the dashboard's first tile; under it, what a ring holds: the one at the
   * kcal typed (or stepped with − +), as a tap on the web's.
   */
  pie(ui, h) {
    const t = this.t
    const n = Math.max(16, Math.min(32, (this.host.term.rows - 12) & ~1))
    // Drawn again only for a new view (or size): not on every key.
    if (this.pieOf?.h !== h || this.pieOf.n !== n) {
      const sc = this.core.pieScene(n, n / 120)
      this.pieOf = { h, n, sc, lines: sc ? pieLines(sc) : [] }
    }
    const { sc, lines } = this.pieOf
    if (!sc) return
    for (const l of lines) ui.line('  ', l)
    const kcal = Number(this.pointed)
    const read = this.pointed && kcal >= 0 ? this.core.pieReadout(kcal) : null
    const step = (d) => {
      this.pointed = String(Math.max(0, Math.round(((Number(this.pointed) || Math.round(sc.full / 2)) + d) / 50) * 50))
    }
    ui.line([`${t('Ring at')} `, 'grey'], ui.input('pie-kcal', this.pointed ?? '', (x) => {
      this.pointed = x
      this.host.draw()
    }, { placeholder: 'kcal', width: 6 }), ' ', ui.button('−', () => step(-100)), ' ', ui.button('+', () => step(100)),
    read ? ['  ', [read.bold, 'bold'], read.text] : null)
    ui.blank()
  }

  // --- Body --------------------------------------------------------------------------------------------------------

  body(ui, b) {
    const t = this.t
    ui.heading(t('Last 7 days'))
    for (const w of b.weeks) ui.line(pad(w.label, 14), w.value ? [`${w.value} ${w.unit}`, 'bold'] : ['–', 'grey'], w.pm ? [` ${w.pm}`, 'grey'] : null)
    ui.blank()
    const m = b.maint
    if (m.need) ui.para(m.need, 'grey')
    else for (const [k, v] of Object.entries(m)) if (typeof v === 'string') ui.para(v)
    this.actions(ui, [[t('Body'), '/body?new']], [[t('Body'), '/body']])
  }

  // --- Exercise ------------------------------------------------------------------------------------------------

  exercise(ui, x) {
    const t = this.t
    if (x.compares) {
      ui.line([`${x.compareTitle} `, 'grey'], x.compares.flatMap((o) => [ui.button(o.label, () => this.core.setExerciseCompare(o.value), o.value === x.compare ? 'inverse bold' : 'cyan'), ' ']))
      ui.blank()
    }
    if (x.empty) ui.line([x.empty, 'grey'])
    for (const c of x.cards) {
      ui.line([c.label, 'bold'], [`  ${c.when}`, 'grey'])
      const w = Math.max(8, ...c.rows.map((r) => `${r.label}${r.unit ? ` (${r.unit})` : ''}`.length)) + 2
      for (const r of c.rows) {
        ui.line('  ', pad(`${r.label}${r.unit ? ` (${r.unit})` : ''}`, w), r.cells.flatMap((cell, i) => [
          i ? ['   std ', 'grey'] : null,
          c.single ? [cell.last, 'bold'] : [`${cell.prev} → `, 'grey'], c.single ? null : [cell.last, 'bold'],
          cell.diff ? [` ${cell.diff}`, cell.diff.startsWith('+') ? 'green' : cell.diff.startsWith('−') || cell.diff.startsWith('-') ? 'red' : 'grey'] : null,
        ]))
      }
      this.trend(ui, c)
      if (c.best.length) {
        ui.line(['  ', null], [t('Best set by'), 'grey'])
        const vec = (v) => v.map((p) => p.text).join(', ')
        for (const b of c.best) {
          ui.line('    ', pad(b.label, w - 2), b.prev ? [`${vec(b.prev)} → `, 'grey'] : null, [vec(b.last), 'bold'],
            [` ${{ up: '↑', down: '↓', same: '=' }[b.cmp]}`, { up: 'green', down: 'red', same: 'grey' }[b.cmp]])
        }
      }
      ui.blank()
    }
    this.actions(ui,
      [[t('Sets'), '/sets?new'], [t('Targets'), '/exercise-targets?new'], [t('Temp notes'), '/notes?tracker=exercise&new'], [t('Exercises'), '/exercises?new'], [t('Sessions'), '/sessions?new']],
      [[t('Sets'), '/sets'], [t('Targets'), '/exercise-targets'], [t('Temp notes'), '/notes?tracker=exercise'], [t('Exercises'), '/exercises'], [t('Sessions'), '/sessions']])
  }

  /** An exercise's trend (ExerciseDash.jsx Trend), folded: what's charted and over what span (the slider's stops). */
  trend(ui, c) {
    const t = this.t
    this.trends ??= {}
    const st = this.trends[c.id]
    ui.line('  ', ui.button(`${st ? '▾' : '▸'} ${t('Trend')}`, () => {
      this.trends[c.id] = st ? null : { key: c.preferred, stop: c.stop }
    }, 'grey'))
    if (!st || !c.charted.length) return
    const tr = this.core.exerciseTrend(c.id, st.key, st.stop)
    if (!tr) return
    ui.line('    ', choiceParts(ui, c.charted, st.key, (k) => (st.key = k)))
    ui.line('    ', ui.button('‹', () => (st.stop = Math.max(0, tr.stop - 1))), ' ', [tr.span, 'bold'], ' ', ui.button('›', () => (st.stop = Math.min(tr.stops - 1, tr.stop + 1))),
      ['   ● ', 'cyan'], [t('average'), 'grey'], tr.single ? null : [['   ▴ ', 'grey'], [t('max'), 'grey']])
    if (tr.empty) return ui.line('    ', [tr.empty, 'grey'])
    for (const l of trendLines(tr, Math.max(20, Math.min(60, ui.cols - 16)), 6)) ui.line('    ', l)
  }

  // --- Money -------------------------------------------------------------------------------------------------------

  money(ui, m) {
    const t = this.t
    if (m.locked) return lockBox(this, ui)
    // Spending.
    const s = m.spending
    ui.line([s.title, 'bold underline'], '  ', ui.button(s.shown ? '◉ hide' : '◎ show', () => this.core.moneyEyeSpending()), '  ',
      s.periods.flatMap((p) => [ui.button(p.label, () => this.core.moneyPeriod(p.value), p.value === s.period ? 'inverse bold' : 'cyan'), ' ']))
    ui.line(amountParts(s.total))
    if (s.empty) ui.line([s.empty, 'grey'])
    const nameW = Math.max(10, ...s.rows.map((r) => r.name.length)) + 1
    for (const r of s.rows) {
      const open = this.open.has(r.name)
      ui.line(ui.button(pad(`${open ? '▾' : '▸'} ${r.name}`, nameW + 2), () => {
        if (open) this.open.delete(r.name)
        else this.open.add(r.name)
      }), [pad(r.amount, 12), 'bold'], [pad(r.share, 5), 'grey'], ['█'.repeat(Math.max(1, Math.round(r.bar * 20))), 'orange'])
      if (open) for (const e of r.entries) ui.line('    ', [pad(e.when, 12), 'grey'], pad(e.amount, 12), e.what ?? [e.note, 'grey'])
    }
    if (s.missing) ui.line([s.missing, 'orange'])
    ui.blank()
    // Runway.
    const r = m.runway
    ui.line(ui.button(r.title, () => this.host.push(new RatesEditor(this.host, {}, [])), 'bold underline'), '  ', r.until ? [r.until, 'bold'] : [r.none, 'grey'], r.days ? [`  ${r.days}`, 'grey'] : null)
    ui.line([r.line, 'grey'])
    if (r.missing) ui.line([r.missing, 'orange'])
    ui.blank()
    // Budgets.
    for (const b of m.budgets) this.budget(ui, b)
    ui.line(ui.button(t('+ add budget'), () => this.host.push(new BudgetEditor(this.host, {}, [], null)), 'green'))
    if (m.past.length) {
      ui.line(ui.button(`${this.pastOpen ? '▾' : '▸'} ${m.pastTitle}`, () => (this.pastOpen = !this.pastOpen), 'grey'))
      if (this.pastOpen) for (const b of m.past) this.budget(ui, b)
    }
    ui.blank()
    // Buckets.
    ui.line(ui.button(`${m.bucketsOpen ? '▾' : '▸'} ${m.bucketsTitle}`, () => this.core.moneyBucketsFold(), 'bold'), '  ',
      ui.button(m.allShown ? '◉ hide all' : '◎ show all', () => this.core.moneyEyeAll()))
    if (m.bucketsOpen) {
      for (const b of m.buckets) this.bucket(ui, b)
      if (m.archived.length) {
        ui.line(['  archived', 'grey'])
        for (const b of m.archived) this.bucket(ui, b)
      }
      ui.line('  ', ui.button(t('+ add bucket'), () => this.host.push(new BucketEditor(this.host, {}, [], null)), 'green'))
    }
    ui.blank()
    ui.line(['+ ', 'bold green'], ui.button(t('Money in or out'), () => this.host.go('/money/entry')), '   ', ['⇄ ', 'bold yellow'], ui.button(t('Move money'), () => this.host.go('/money/move')),
      '   ', ui.button(m.password, () => this.host.go('/money/password')), '   ', ui.button(t('People you share with'), () => this.host.go('/people')))
  }

  budget(ui, b) {
    ui.line(ui.button(b.title, () => this.host.push(new BudgetEditor(this.host, {}, [], b.id)), 'bold'), [`  ${b.span}`, 'grey'], b.tag ? [`  ${b.tag}`, 'grey'] : null)
    ui.line('  ', amountParts(b.left), [b.leftNote, 'grey'])
    if (b.status) ui.line('  ', [b.status, b.alive ? 'green' : 'red'], [b.statusNote, 'grey'])
  }

  bucket(ui, b) {
    ui.line('  ', ui.button(b.name, () => this.host.go(`/bucket/${b.id}`), 'bold cyan'), b.shared ? [' (shared)', 'grey'] : null, '  ',
      ui.button(b.shown ? '◉' : '◎', () => this.core.moneyEyeBucket(b.id)), '  ',
      b.balances.flatMap((a, i) => [i ? ' · ' : null, amountParts(a)]))
  }

}
