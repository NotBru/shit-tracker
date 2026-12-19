// The exercise tracker's lists: Sets (Sets.jsx; core.js sets, setEditor, saveSet, deleteSet, exerciseSearch) and
// Sessions (Sessions.jsx; core.js sessions, sessionEditor, saveSession, deleteSession).
import { Screen } from '../host.js'
import { pad } from '../draw.js'

export class Sets extends Screen {
  get title() {
    return this.t('Sets')
  }
  start() {
    this.day = this.query.day
    this.unfolded = new Set()
    this.watch('sets', () => this.core.sets({ day: this.day, exercise: this.query.exercise }))
    if (this.query.new != null) this.whenLoaded = () => this.edit(this.data.sets.new)
  }
  setDay(route) {
    this.day = new URLSearchParams(route.split('?')[1]).get('day')
    this.watch('sets', () => this.core.sets({ day: this.day, exercise: this.query.exercise }))
  }
  edit(set) {
    this.host.push(new SetEditor(this.host, {}, [], set))
  }
  render(ui) {
    const t = this.t
    const v = this.data.sets
    if (!v) return ui.line(['…', 'grey'])
    if (this.whenLoaded) {
      const f = this.whenLoaded
      this.whenLoaded = null
      queueMicrotask(f)
    }
    ui.line(ui.button('◀', () => this.setDay(v.prev)), ' ', [v.title, 'bold'], ' ', ui.button('▶', () => this.setDay(v.next)), ['  ', null], [v.user, 'grey'])
    ui.blank()
    ui.line(ui.button(t('+ add set'), () => this.edit(v.new), 'green'))
    for (const s of v.sessions) {
      ui.blank()
      ui.line([s.name, 'bold underline'], s.time ? [`  ${s.time}`, 'grey'] : null)
      for (const e of s.exercises) {
        const key = `${s.key}|${e.key}`
        const open = this.unfolded.has(key)
        const toggle = () => (open ? this.unfolded.delete(key) : this.unfolded.add(key))
        ui.line('  ', ui.button(`${open ? '▾' : '▸'} ${e.label}`, toggle, 'bold cyan'))
        for (const g of e.groups) {
          // A circle per set (its hint edits it), ↻+ a new one like them, now.
          ui.line('    ', [g.text, open ? 'fat' : null], '  ', g.sets.flatMap((d) => [ui.button('●', () => this.edit(d.set), 'fat'), ' ']), ' ',
            ui.button('↻+', () => this.edit({ ...g.again, datetime: new Date().toISOString() }), 'green'))
        }
        if (open) {
          const rows = e.groups.flatMap((g) => g.sets.map((d) => [d, g.text])).sort(([a], [b]) => (a.set.datetime < b.set.datetime ? 1 : -1))
          for (const [d, text] of rows) ui.line('      ', ui.button(d.time, () => this.edit(d.set), 'cyan'), d.rest ? [`  ${d.rest}`, 'grey'] : null, `  ${text}`)
        }
      }
    }
  }
}

class SetEditor extends Screen {
  constructor(host, query, parts, set) {
    super(host, query, parts)
    this.set = set
    this.exerciseId = set.exerciseId ?? null
    this.query_ = ''
    this.hits = []
  }
  get title() {
    return this.view?.title ?? '…'
  }
  args() {
    return { set: this.set, exerciseId: this.exerciseId, texts: this.texts, datetime: this.datetime }
  }
  start() {
    this.host.run(async () => {
      const v = await this.core.setEditor({ set: this.set, exerciseId: this.exerciseId })
      this.view = v
      this.texts = v.texts
      this.datetime = v.datetime
      this.focusFirst()
    })
  }
  /** The cursor in the first value with nothing in it (a reference exercise's added weight starts at 0), else the search. */
  focusFirst() {
    const v = this.view
    const empty = v.exercise && v.rows.find((r) => !(this.texts[r.key]?.value ?? r.default ?? '').trim())
    this.host.term.focusInput(empty ? `v-${empty.key}` : v.exercise && v.rows[0] ? `v-${v.rows[0].key}` : 'exercise')
  }
  async refresh() {
    this.view = await this.core.setEditor(this.args())
    this.host.draw()
  }
  put(key, part) {
    return (value) => {
      const row = this.view.rows.find((r) => r.key === key)
      // Nothing typed yet: the row's default stays (a ± typed first keeps the added weight's 0).
      const cur = this.texts[key] ?? { value: row?.default ?? '', delta: '' }
      this.texts = { ...this.texts, [key]: { ...cur, [part]: value } }
      this.host.draw()
      this.refresh()
    }
  }
  async search(q) {
    this.query_ = q
    this.host.draw()
    const hits = await this.core.exerciseSearch(q)
    if (q === this.query_) {
      this.hits = hits.slice(0, 12)
      this.host.draw()
    }
  }
  pick(id) {
    this.exerciseId = id
    this.query_ = ''
    this.hits = []
    this.host.run(async () => {
      await this.refresh()
      this.focusFirst()
    })
  }
  async save() {
    const r = await this.core.saveSet(this.args())
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const v = this.view
    if (!v) return ui.line(['…', 'grey'])
    ui.line(...ui.field(t('Date and time'), 'datetime', this.datetime, (x) => {
      this.datetime = x
      this.host.draw()
    }, { width: 16 }))
    ui.line([`${t('Exercise')} `, 'grey'], v.exercise ? [v.exercise.label, 'bold'] : [t('none'), 'grey'])
    ui.line('  ', ui.input('exercise', this.query_, (q) => this.search(q), { placeholder: t('Search exercises…'), width: 30, submit: () => this.hits[0] && this.pick(this.hits[0].id) }))
    for (const x of this.hits) ui.line('    ', ui.button(x.label, () => this.pick(x.id)), [` · ${x.fields}`, 'grey'])
    if (this.query_.trim() && !this.hits.length) ui.line('    ', [t('No match'), 'grey'])
    if (v.exercise) {
      ui.blank()
      const w = Math.max(...v.rows.map((r) => `${r.label} ${r.unit}`.length), 6) + 1
      for (const r of v.rows) {
        const typed = this.texts[r.key]
        ui.line(pad(r.label, w - r.unit.length - 1), [pad(r.unit, r.unit.length), 'grey'], ' ',
          ui.input(`v-${r.key}`, typed?.value ?? r.default ?? '', this.put(r.key, 'value'), { placeholder: r.last, width: 7 }), '  ', ['± ', 'grey'],
          ui.input(`d-${r.key}`, typed?.delta ?? '', this.put(r.key, 'delta'), { placeholder: r.deltaPlaceholder, width: 5, skip: true }),
          r.hint ? [`  ${r.hint}`, 'grey'] : null)
      }
    }
    if (v.preview) ui.line(v.preview.flatMap((f, i) => [i ? ' · ' : null, [f.name, 'grey'], ` ${f.text}`]))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()),
      v.isNew ? null : ['   ', ui.button(t('Delete'), async () => {
        if (!(await this.host.ask(t('Delete this set?')))) return
        await this.core.deleteSet(this.set.id)
        this.host.back()
      }, 'red')])
  }
}

export class Sessions extends Screen {
  get title() {
    return this.t('Sessions')
  }
  start() {
    this.watch('sessions', () => this.core.sessions())
    if (this.query.new != null) this.whenLoaded = () => this.edit(this.data.sessions.new)
  }
  edit(session) {
    this.host.push(new SessionEditor(this.host, {}, [], session))
  }
  render(ui) {
    const t = this.t
    const v = this.data.sessions
    if (!v) return ui.line(['…', 'grey'])
    if (this.whenLoaded) {
      const f = this.whenLoaded
      this.whenLoaded = null
      queueMicrotask(f)
    }
    ui.line([v.user, 'grey'])
    ui.line(ui.button(t('+ add session'), () => this.edit(v.new), 'green'))
    ui.blank()
    for (const r of v.rows) {
      ui.line(ui.button(r.name, () => this.edit(r.session), r.running ? 'bold yellow' : 'bold cyan'), '  ', [r.line, 'grey'], '  ',
        ui.button('🗑', async () => {
          if (await this.host.ask(r.deleteText)) await this.core.deleteSession(r.session.id)
        }, 'red'))
    }
  }
}

class SessionEditor extends Screen {
  constructor(host, query, parts, session) {
    super(host, query, parts)
    this.session = session
  }
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.view = this.core.sessionEditor(this.session)
    this.form = this.view.form
    queueMicrotask(() => this.host.term.focusInput(this.view.ending ? 'effort' : 'name'))
  }
  set(key) {
    return (v) => {
      this.form = { ...this.form, [key]: v }
      this.host.draw()
    }
  }
  async save() {
    const r = await this.core.saveSession(this.session, this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const f = this.form
    ui.line(...ui.field(t('Name'), 'name', f.name, this.set('name'), { width: 24 }))
    ui.line(...ui.field(t('Start'), 'start', f.start, this.set('start'), { width: 16 }), '  ',
      ...ui.field(t('End'), 'end', f.end, this.set('end'), { width: 16, placeholder: 'TBD' }))
    ui.line(...ui.field(t('Effort (session RPE 0–10)'), 'effort', f.effort, this.set('effort'), { width: 5 }))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}
