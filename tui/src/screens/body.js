// Body (Body.jsx; core.js body, bodyEditor, saveBody, deleteBody): 7-day averages and maintenance on top, the
// entries newest first; the editor over it.
import { Screen } from '../host.js'
import { pad } from '../draw.js'

export class Body extends Screen {
  get title() {
    return this.t('Body')
  }
  start() {
    this.watch('body', () => this.core.body())
    if (this.query.new != null) this.whenLoaded = () => this.edit(null)
  }
  render(ui) {
    const t = this.t
    const v = this.data.body
    if (!v) return ui.line(['…', 'grey'])
    if (this.whenLoaded) {
      const f = this.whenLoaded
      this.whenLoaded = null
      queueMicrotask(f)
    }
    ui.line([t('Last 7 days'), 'bold underline'], ['  ', null], [v.user, 'grey'])
    for (const w of v.weeks) ui.line('  ', pad(w.label, 14), w.value ? [`${w.value} ${w.unit}`, 'bold'] : ['–', 'grey'], w.pm ? [` ${w.pm}`, 'grey'] : null)
    if (v.maint?.need) ui.para(v.maint.need, 'grey', 2)
    else for (const x of Object.values(v.maint ?? {})) if (typeof x === 'string') ui.para(x, null, 2)
    ui.blank()
    ui.line(ui.button(t('+ measurement'), () => this.edit(null), 'green'))
    ui.blank()
    for (const r of v.rows) {
      ui.line([pad(r.when, 17), 'grey'], ui.button(r.text || '–', () => this.edit(r.entry), 'cyan'), '  ',
        ui.button('🗑', async () => {
          if (await this.host.ask(t('Delete this entry?'))) await this.core.deleteBody(r.entry.id)
        }, 'red'))
    }
  }
  edit(entry) {
    const v = this.data.body
    this.host.push(new BodyEditor(this.host, {}, [], entry ?? { userId: v.userId, datetime: new Date().toISOString() }, v))
  }
}

class BodyEditor extends Screen {
  constructor(host, query, parts, entry, body) {
    super(host, query, parts)
    this.entry = entry
    this.body = body
    this.answers = {}
  }
  get title() {
    return this.form?.title ?? '…'
  }
  start() {
    this.form = this.core.bodyEditor(this.entry)
    queueMicrotask(() => this.host.term.focusInput(`v-${this.body.fields[0].key}`))
  }
  setText(key, part) {
    return (value) => {
      this.form = { ...this.form, texts: { ...this.form.texts, [key]: { ...this.form.texts[key], [part]: value } } }
      this.host.draw()
    }
  }
  setExtra(i, part) {
    return (value) => {
      this.form = { ...this.form, extra: this.form.extra.map((x, j) => (j === i ? { ...x, [part]: value } : x)) }
      this.host.draw()
    }
  }
  async save() {
    const t = this.t
    const r = await this.core.saveBody(this.entry, { texts: this.form.texts, extra: this.form.extra, datetime: this.form.datetime }, this.body.known, this.answers)
    if (r.alert) return this.host.say(r.alert, 'red')
    if (r.ask) {
      this.answers = { ...this.answers, [r.ask.label]: await this.host.ask(r.ask.text.split('\n')[0]) }
      return this.save()
    }
    this.host.back()
    this.host.say(t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const f = this.form
    ui.line(...ui.field(t('Date and time'), 'datetime', f.datetime, (v) => {
      this.form = { ...f, datetime: v }
      this.host.draw()
    }, { width: 16 }))
    ui.blank()
    const w = Math.max(...this.body.fields.map((x) => x.label.length)) + 1
    const placeholders = this.core.deltaPlaceholders(this.body.fields.map((x) => f.texts[x.key].value))
    this.body.fields.forEach((x, i) => {
      const typed = f.texts[x.key]
      ui.line([pad(x.label, w), 'grey'], ui.input(`v-${x.key}`, typed.value, this.setText(x.key, 'value'), { placeholder: x.last ?? '', width: 7 }), ` ${x.unit}  `,
        ['± ', 'grey'], ui.input(`d-${x.key}`, typed.delta, this.setText(x.key, 'delta'), { placeholder: placeholders[i], width: 5, skip: true }),
        x.hint ? [`  ${x.hint}`, 'grey'] : null)
    })
    f.extra.forEach((x, i) => {
      // Body.jsx NameCombo: while its name is being typed, the names used before that match it (core.js bodyNames);
      // picking one takes its spelling, and its unit if none is set. Enter takes the first.
      const hints = this.host.term.focus === `xl-${i}` && x.label.trim() ? this.core.bodyNames(x.label, this.body.known).slice(0, 8) : []
      const pick = (n) => {
        this.form = { ...this.form, extra: this.form.extra.map((e, j) => (j === i ? { ...e, label: n.label, unit: e.unit || n.unit } : e)) }
        queueMicrotask(() => this.host.term.focusInput(`xv-${i}`))
      }
      ui.line(ui.input(`xl-${i}`, x.label, this.setExtra(i, 'label'), { placeholder: t('Name'), width: w - 1, submit: hints.length ? () => pick(hints[0]) : undefined }), ' ',
        ui.input(`xv-${i}`, x.value, this.setExtra(i, 'value'), { width: 7 }), ' ',
        ui.input(`xu-${i}`, x.unit, this.setExtra(i, 'unit'), { placeholder: t('unit'), width: 4 }), '  ', ['± ', 'grey'],
        ui.input(`xd-${i}`, x.delta, this.setExtra(i, 'delta'), { placeholder: 'auto', width: 5, skip: true }), '  ',
        ui.button('✕', () => {
          this.form = { ...f, extra: f.extra.filter((_, j) => j !== i) }
        }, 'red'))
      if (hints.length) ui.line('  ', hints.map((n) => [n.near ? [`${t('did you mean')} `, 'grey'] : null, ui.button(`${n.label}${n.unit ? ` · ${n.unit}` : ''}`, () => pick(n), 'cyan'), '  ']))
    })
    // Names used before, to pick for a new row.
    ui.line(ui.button(t('+ measurement'), () => {
      this.form = { ...f, extra: [...f.extra, { label: '', unit: '', value: '', delta: '' }] }
      queueMicrotask(() => this.host.term.focusInput(`xl-${f.extra.length}`))
    }, 'green'), this.body.known.length ? ['  ', null] : null, this.body.known.slice(0, 8).map((k) => [ui.button(k.label, () => {
      this.form = { ...f, extra: [...f.extra, { label: k.label, unit: k.unit ?? '', value: '', delta: '' }] }
      queueMicrotask(() => this.host.term.focusInput(`xv-${f.extra.length}`))
    }, 'grey'), ' ']))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}
