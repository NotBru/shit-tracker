// The exercise tracker's lists: Sets (Sets.jsx; core.js sets, setEditor, saveSet, deleteSet, exerciseSearch),
// Sessions (Sessions.jsx; core.js sessions, sessionEditor, saveSession, deleteSession), Exercises (Exercises.jsx;
// core.js exercises, exerciseEditor, saveExercise, deleteExercise*) and their targets (ExerciseTargets.jsx; core.js
// exTargets, exTargetEditor, saveExTarget, deleteExTarget).
import { Screen } from '../host.js'
import { pad } from '../draw.js'
import { choiceParts } from '../widgets.js'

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
    ui.line('  ', ui.button(t('+ new exercise'), () => this.host.push(new ExerciseEditor(this.host, {}, [], { exercise: null, name: this.query_.trim(), onSaved: (id) => this.pick(id) })), 'green'))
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

export class Exercises extends Screen {
  get title() {
    return this.t('Exercises')
  }
  start() {
    this.q = ''
    this.watch('list', () => this.core.exercises(this.q))
    if (this.query.new != null) queueMicrotask(() => this.edit(null))
  }
  edit(exercise) {
    this.host.push(new ExerciseEditor(this.host, {}, [], { exercise, name: exercise ? '' : this.q.trim() }))
  }
  render(ui) {
    const t = this.t
    ui.line(ui.input('q', this.q, (x) => {
      this.q = x
      this.scroll = 0
      this.watch('list', () => this.core.exercises(this.q))
    }, { placeholder: t('Search exercises…'), width: 30, submit: () => {} }))
    ui.line(ui.button(t('+ add exercise'), () => this.edit(null), 'green'))
    ui.blank()
    const v = this.data.list
    if (!v) return ui.line(['…', 'grey'])
    for (const r of v.rows.slice(0, 300)) {
      ui.line(ui.button(r.label, () => this.edit(r.exercise), 'bold cyan'), r.readOnly ? null : ['  ', ui.button('🗑', async () => {
        if (await this.host.ask(await this.core.deleteExerciseQuestion(r.exercise))) await this.core.deleteExercise(r.exercise)
      }, 'red')])
      ui.line('  ', [r.fields, 'grey'])
    }
    if (v.rows.length > 300) ui.line([`… ${v.rows.length - 300} more: type to narrow the list`, 'grey'])
  }
}

/**
 * An exercise (Exercises.jsx ExerciseEditor): name, attributes, fields, effort, formulas, each formula checked as
 * typed; renaming a field renames it in the formulas (core.js exerciseEditor, from the names it last returned).
 * `opts`: `exercise` (null: a new one), `name` (a new one's), `onSaved(id)`.
 */
export class ExerciseEditor extends Screen {
  constructor(host, query, parts, opts) {
    super(host, query, parts)
    this.opts = opts
    this.seq = 0
  }
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.view = this.core.exerciseEditor({ exercise: this.opts.exercise, name: this.opts.name })
    this.form = this.view.form
    if (!this.opts.exercise || this.view.note) this.host.term.focusInput('name')
  }
  put(form) {
    // The view again from the names it last returned: a field renamed is renamed in the formulas.
    this.view = this.core.exerciseEditor({ exercise: this.opts.exercise, form, names: this.view.names })
    this.form = this.view.form
    this.host.draw()
  }
  set(key) {
    return (v) => this.put({ ...this.form, [key]: v })
  }
  setIn(list, i, key) {
    return (v) => this.put({ ...this.form, [list]: this.form[list].map((x, j) => (j === i ? { ...x, [key]: v } : x)) })
  }
  setAttribute(i, j) {
    return (value) => this.put({ ...this.form, attributes: this.form.attributes.map((p, k) => (k === i ? p.map((x, m) => (m === j ? value : x)) : p)) })
  }
  add(list, row, key) {
    this.put({ ...this.form, [list]: [...this.form[list], row] })
    this.host.term.focusInput(key)
  }
  async save() {
    const r = await this.core.saveExercise(this.opts.exercise, this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
    this.opts.onSaved?.(r.id)
  }
  render(ui) {
    const t = this.t
    const v = this.view
    const f = this.form
    if (v.note) ui.para(v.note, 'grey')
    ui.line(...ui.field(t('Name'), 'name', f.name, this.set('name'), { width: 30 }))
    ui.line([t('Attributes'), 'grey'])
    f.attributes.forEach(([k, x], i) => {
      ui.line('  ', ui.input(`attr${i}-k`, k, this.setAttribute(i, 0), { placeholder: t('key'), width: 12 }), ': ',
        ui.input(`attr${i}-v`, x, this.setAttribute(i, 1), { placeholder: t('value'), width: 16 }), '  ',
        ui.button('✕', () => this.put({ ...f, attributes: f.attributes.filter((_, j) => j !== i) }), 'red'))
    })
    ui.line('  ', ui.button(t('+ attribute'), () => this.add('attributes', ['', ''], `attr${f.attributes.length}-k`), 'green'))
    ui.blank()
    ui.heading(t('Fields'))
    ui.line([t('What each set records: reps, kg, s…'), 'grey'])
    f.fields.forEach((x, i) => {
      ui.line('  ', ui.input(`f-${x.key}`, x.name, this.setIn('fields', i, 'name'), { placeholder: t('reps'), width: 16 }), '  ',
        ui.input(`f-${x.key}-unit`, x.unit, this.setIn('fields', i, 'unit'), { placeholder: t('unit'), width: 8 }), '  ',
        ui.button('✕', () => this.put({ ...f, fields: f.fields.filter((_, j) => j !== i) }), 'red'))
    })
    ui.line('  ', ui.button(t('+ field'), () => this.add('fields', v.newField, `f-${v.newField.key}`), 'green'))
    ui.line([`${t('Effort')} `, 'grey'], choiceParts(ui, v.efforts, f.effort ?? '', this.set('effort')))
    ui.blank()
    ui.heading(t('Formulas'))
    ui.para(v.formulasHelp, 'grey')
    f.formulas.forEach((x, i) => {
      ui.line('  ', ui.input(`F-${x.key}`, x.name, this.setIn('formulas', i, 'name'), { placeholder: t('name'), width: 16 }), '  ',
        ui.input(`F-${x.key}-unit`, x.unit, this.setIn('formulas', i, 'unit'), { placeholder: t('unit'), width: 8 }), '  ',
        ui.button('✕', () => this.put({ ...f, formulas: f.formulas.filter((_, j) => j !== i) }), 'red'))
      ui.line('    = ', ui.input(`F-${x.key}-f`, x.formula, this.setIn('formulas', i, 'formula'), { placeholder: '{distance} / {time} * 60', width: 36 }))
      if (v.problems[i]) ui.line('    ', [v.problems[i], 'orange'])
    })
    ui.line('  ', ui.button(t('+ formula'), () => this.add('formulas', v.newFormula, `F-${v.newFormula.key}`), 'green'))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()),
      v.canDelete ? ['   ', ui.button(t('Delete'), async () => {
        if (!(await this.host.ask(await this.core.deleteExerciseQuestion(this.opts.exercise)))) return
        await this.core.deleteExercise(this.opts.exercise)
        this.host.back()
      }, 'red')] : null)
  }
}

export class ExerciseTargets extends Screen {
  get title() {
    return this.t('Exercise targets')
  }
  start() {
    this.watch('targets', () => this.core.exTargets())
    if (this.query.new != null) this.whenLoaded = () => this.edit(this.fresh())
  }
  /** A new target, from now (the view's may be minutes old). */
  fresh() {
    return { ...this.data.targets.new, validFrom: new Date().toISOString() }
  }
  edit(target) {
    this.host.push(new ExTargetEditor(this.host, {}, [], target, this.data.targets.help))
  }
  render(ui) {
    const t = this.t
    const v = this.data.targets
    if (!v) return ui.line(['…', 'grey'])
    if (this.whenLoaded) {
      const f = this.whenLoaded
      this.whenLoaded = null
      queueMicrotask(f)
    }
    ui.line([v.user, 'grey'])
    ui.line(ui.button(t('+ add target'), () => this.edit(this.fresh()), 'green'))
    for (const r of v.rows) {
      ui.blank()
      ui.line(ui.button(r.from, () => this.edit(r.target), 'bold cyan'), r.until ? [` ${r.until}`, 'grey'] : null,
        r.tagText ? [`  ${r.tagText}`, r.tag === 'active' ? 'green' : 'yellow'] : null, '  ',
        ui.button('🗑', async () => {
          if (await this.host.ask(t('Delete this target?'))) await this.core.deleteExTarget(r.target.id)
        }, 'red'))
      for (const b of r.blocks) {
        ui.line('  ', [b.label, 'bold'])
        for (const c of b.checks) {
          ui.line('    ', c.met ? [{ ok: '✓ ', no: '✗ ', broken: '⚠ ' }[c.met], { ok: 'green', no: 'red', broken: 'orange' }[c.met]] : '  ', c.formula, [` · ${c.window}`, 'grey'])
        }
      }
    }
  }
}

/** A target (ExerciseTargets.jsx TargetEditor): valid from, then per exercise its checks, each with its window. */
class ExTargetEditor extends Screen {
  constructor(host, query, parts, target, help) {
    super(host, query, parts)
    this.target = target
    this.help = help
    this.seq = 0
  }
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.host.run(async () => {
      this.view = await this.core.exTargetEditor({ target: this.target })
      this.validFrom = this.view.validFrom
      this.blocks = this.view.blocks
    })
  }
  async put(blocks) {
    this.blocks = blocks
    this.host.draw()
    const seq = ++this.seq
    const v = await this.core.exTargetEditor({ target: this.target, blocks })
    if (seq === this.seq) {
      this.view = v
      this.host.draw()
    }
  }
  setBlock(i, patch) {
    return this.put(this.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)))
  }
  setCheck(i, k, patch) {
    return this.setBlock(i, { checks: this.blocks[i].checks.map((c, m) => (m === k ? { ...c, ...patch } : c)) })
  }
  async save() {
    const r = await this.core.saveExTarget(this.target, this.validFrom, this.blocks)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const v = this.view
    if (!v) return ui.line(['…', 'grey'])
    ui.line(...ui.field(t('Valid from'), 'from', this.validFrom, (x) => {
      this.validFrom = x
      this.host.draw()
    }, { width: 16 }))
    ui.para(this.help, 'grey')
    this.blocks.forEach((b, i) => {
      ui.blank()
      const picked = v.exercises.find((o) => o.value === b.exerciseId)
      ui.line(ui.button(`${this.choosing === i ? '▾' : '▸'} ${picked?.label ?? t('Pick an exercise')}`, () => (this.choosing = this.choosing === i ? null : i), 'bold cyan'),
        '  ', ui.button('✕', () => this.put(this.blocks.filter((_, j) => j !== i)), 'red'))
      if (this.choosing === i) {
        // A box to narrow them (the reference databases' are many); its first match on Enter.
        const q = (this.pickQ ?? '').trim().toLowerCase()
        const shown = v.exercises.filter((o) => o.value && (!q || o.label.toLowerCase().includes(q))).slice(0, 30)
        const choose = (o) => {
          this.choosing = null
          this.pickQ = ''
          this.setBlock(i, { exerciseId: o.value })
        }
        ui.line('    ', ui.input(`xq${i}`, this.pickQ ?? '', (x) => {
          this.pickQ = x
          this.host.draw()
        }, { placeholder: t('Search exercises…'), width: 24, submit: () => shown[0] && choose(shown[0]) }))
        for (const o of shown) {
          ui.line('    ', ui.button(o.label, () => choose(o), o.value === b.exerciseId ? 'inverse' : 'cyan'))
        }
      }
      b.checks.forEach((c, k) => {
        ui.line('  ', ui.input(`chk${i}-${k}`, c.formula, (x) => this.setCheck(i, k, { formula: x }), { placeholder: 'sum({reps}) >= 100', width: 30 }), '  ',
          choiceParts(ui, v.windows, c.window, (w) => this.setCheck(i, k, { window: w })), ' ',
          ui.button('✕', () => this.setBlock(i, { checks: b.checks.filter((_, m) => m !== k) }), 'red'))
        const problem = v.problems[i]?.[k]
        if (problem) ui.line('    ', [problem, 'orange'])
      })
      ui.line('  ', ui.button(t('+ check'), () => {
        this.setBlock(i, { checks: [...b.checks, { formula: '', window: 'day' }] })
        this.host.term.focusInput(`chk${i}-${b.checks.length}`)
      }, 'green'))
    })
    ui.blank()
    ui.line(ui.button(t('+ exercise'), () => {
      this.choosing = this.blocks.length
      this.pickQ = ''
      this.put([...this.blocks, { exerciseId: '', checks: [{ formula: '', window: 'day' }] }])
      this.host.term.focusInput(`xq${this.choosing}`)
    }, 'green'))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()),
      v.isNew ? null : ['   ', ui.button(t('Delete'), async () => {
        if (!(await this.host.ask(t('Delete this target?')))) return
        await this.core.deleteExTarget(this.target.id)
        this.host.back()
      }, 'red')])
  }
}
