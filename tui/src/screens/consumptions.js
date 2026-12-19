// Consumptions (Consumptions.jsx; core.js consumptions, consumptionEditor, saveConsumption, consumptionInfo): a day's,
// newest first; the editor over it; a consumption's info.
import { Screen } from '../host.js'
import { COLOR, macroParts, pad, spanParts } from '../draw.js'
import { checkParts, choiceParts, foodPicker, unitParts } from '../widgets.js'
import { FRESH_MS, FoodScreen, LabelSheet } from './foods.js'

export class Consumptions extends Screen {
  get title() {
    return this.t('Consumptions')
  }
  start() {
    this.day = this.query.day
    this.dayBox = ''
    this.watch('list', () => this.core.consumptions({ day: this.day }))
    if (this.query.new != null) queueMicrotask(() => this.edit({ day: this.day }))
  }
  setDay(route) {
    this.day = new URLSearchParams(route.split('?')[1]).get('day')
    this.watch('list', () => this.core.consumptions({ day: this.day }))
  }
  edit(open) {
    this.host.push(new ConsumptionEditor(this.host, {}, [], open))
  }
  render(ui) {
    const t = this.t
    const v = this.data.list
    if (!v) return ui.line(['…', 'grey'])
    ui.line(ui.button('◀', () => this.setDay(v.prev)), ' ', [v.title, 'bold'], ' ', ui.button('▶', () => this.setDay(v.next)), '   ',
      ui.input('day', this.dayBox, (x) => {
        this.dayBox = x
        this.host.draw()
      }, { placeholder: 'YYYY-MM-DD', width: 10, submit: () => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(this.dayBox.trim())) this.setDay(`?day=${this.dayBox.trim()}`)
        this.dayBox = ''
      } }), ['  ', null], [v.user, 'grey'])
    ui.blank()
    ui.line(ui.button(t('+ add consumption'), () => this.edit({ day: v.day }), 'green'))
    ui.blank()
    for (const r of v.rows) {
      ui.line(ui.button(r.label, () => this.host.go(r.open), 'bold cyan'), r.made ? [` ${r.made}`, 'yellow'] : null, '  ',
        ui.button('✎', () => this.edit({ id: r.id }), 'yellow'), ' ',
        ui.button('🗑', async () => {
          if (await this.host.ask(r.ask)) await this.core.deleteConsumption(r.id)
        }, 'red'))
      ui.line('  ', [r.line, 'grey'], '   ', macroParts(r.macros))
    }
    if (!v.rows.length) ui.line([t('Nothing logged this day.'), 'grey'])
  }
}

/**
 * The consumption editor (ConsumptionEditorSheet). `open`: core.js consumptionEditor's opening args ({id} or {day}).
 * The form is kept here as typed; the web app's logic says what it adds up to after each change.
 */
export class ConsumptionEditor extends Screen {
  constructor(host, query, parts, open) {
    super(host, query, parts)
    this.open = open
  }
  get title() {
    return this.reply?.view.title ?? '…'
  }
  start() {
    this.seq = 0
    this.host.run(async () => {
      const r = await this.core.consumptionEditor(this.open)
      this.reply = r
      this.form = r.form
      // A new one starts in the food search.
      if (r.view.isNew) this.host.term.focusInput('food')
    })
  }
  /** The view again for the form as it is now (`event`: [name, arg] of core.js editorEvents, which changes the form). */
  async refresh(event) {
    const seq = ++this.seq
    const r = await this.core.consumptionEditor({ consumption: this.reply.consumption, form: this.form, ...(event && { event }) })
    if (seq !== this.seq) return
    this.reply = r
    if (event) this.form = r.form
    this.host.draw()
  }
  pre(key) {
    return !!this.form.prefilled?.[key]
  }
  /** Sets a box (consumptionForm.js setBox: typed in, it's no longer the food's last). */
  set(key) {
    return (value) => {
      this.form = { ...this.form, [key]: value, ...(this.pre(key) && { prefilled: { ...this.form.prefilled, [key]: false } }) }
      this.host.draw()
      this.refresh()
    }
  }
  /** A box's options: italic while prefilled, blanked when the cursor goes in. */
  box(key, opts = {}) {
    return { ...opts, ...(this.pre(key) && { style: 'italic grey', focus: () => this.set(key)('') }) }
  }
  setComponent(i, key) {
    return (value) => {
      this.form = { ...this.form, components: this.form.components.map((c, j) => (j === i ? { ...c, [key]: value } : c)) }
      this.host.draw()
      this.refresh()
    }
  }

  /** "+ register food": a new food (named as typed) in its editor; once saved, it's picked here (`event(id)`). */
  register(text, event) {
    this.host.push(new FoodScreen(this.host, { for: 'consumption' }, [], {
      id: 'new', name: text || null,
      // A moment later, once the app's foods have it (its units, its label).
      onCreated: (id) => setTimeout(() => this.host.run(() => this.refresh(event(id))), FRESH_MS),
    }))
  }

  async save(confirmed = false) {
    const t = this.t
    const s = await this.core.saveConsumption({ consumption: this.reply.consumption, form: this.form }, confirmed)
    if (s.alert) return this.host.say(s.alert, 'red')
    if (s.confirm) {
      if (await this.host.ask(s.confirm)) return this.save(true)
      return
    }
    if (s.done) {
      this.host.back()
      this.host.say(t('Saved.'), 'green')
    }
  }

  render(ui) {
    const t = this.t
    if (!this.reply) return ui.line(['…', 'grey'])
    const v = this.reply.view
    const f = this.form
    ui.line(...ui.field(t('Date and time'), 'datetime', f.datetime, this.set('datetime'), { width: 16 }))
    if (v.isNew) ui.line(checkParts(ui, f.concoction, t('New concoction (made at this time)'), (on) => this.refresh(['concoction', on])))
    if (f.concoction) {
      ui.line(...ui.field(t('Name'), 'name', f.name, this.set('name'), { width: 24 }), '  ', ...ui.field(t('Brand'), 'brand', f.brand, this.set('brand'), { width: 16 }))
      ui.heading(t('Components'))
      f.components.forEach((c, i) => {
        const cv = v.components[i] ?? {}
        foodPicker(this, ui, `comp${i}`, cv.item, v.search, (id) => this.refresh(['component', [i, id]]),
          { label: `${i + 1}.`, register: (text) => this.register(text, (id) => ['component', [i, id]]) })
        ui.line('  ', ...ui.field(t('Amount'), `comp${i}-amount`, c.amount, this.setComponent(i, 'amount'), { width: 7 }),
          '  ', ...ui.field('±', `comp${i}-delta`, c.amountDelta, this.setComponent(i, 'amountDelta'), { placeholder: cv.deltaPlaceholder, width: 5, skip: true }),
          '  ', unitParts(this, ui, `comp${i}-unit`, cv.units, c.unit, this.setComponent(i, 'unit')),
          '  ', ui.button('✕', () => this.refresh(['removeComponent', i]), 'red'))
        if (cv.macros) ui.line('    ', macroParts(cv.macros))
      })
      ui.line(ui.button(t('+ add component'), () => this.refresh(['addComponent']), 'green'))
      if (v.total) ui.line([v.total, 'grey'])
    } else {
      foodPicker(this, ui, 'food', v.item, v.search, (id) => this.refresh(['pick', id]), { label: t('Item'), register: (text) => this.register(text, (id) => ['pick', id]) })
    }
    ui.line(...ui.field(v.amountLabel, 'amount', f.amount, this.set('amount'), this.box('amount', { placeholder: v.amountPlaceholder, width: 8 })),
      '  ', ...ui.field('± Δ', 'amountDelta', f.amountDelta, this.set('amountDelta'), this.box('amountDelta', { placeholder: v.deltaPlaceholder, width: 6, skip: true })),
      '  ', [`${t('Unit')} `, 'grey'], unitParts(this, ui, 'unit', v.units, f.unit, this.set('unit'), this.box('unit')))
    if (v.ownFood) {
      ui.line(...ui.field(t('Entry error, %'), 'entryError', f.entryError, this.set('entryError'), this.box('entryError', { placeholder: v.entryErrorPlaceholder, width: 5 })),
        ['  ', null], [t("how far the food may be from what's eaten; 0 if it's the product on the label"), 'grey'])
    }
    if (v.spendOptions?.length) ui.line([`${t('Spend category')} `, 'grey'], choiceParts(ui, v.spendOptions, f.spendCategory, this.set('spendCategory')))
    if (f.concoction) ui.line(...ui.field(t('Expires after (days)'), 'expiry', f.expiresAfterDays, this.set('expiresAfterDays'), { placeholder: v.expiryPlaceholder, width: 4 }))
    if (v.max) ui.line(ui.button(v.max, () => this.refresh(['max'])))
    ui.blank()
    if (v.preview) ui.line(macroParts(v.preview))
    if (v.details) ui.line(ui.button(`${this.details ? '▾' : '▸'} ${t('Details')}`, () => (this.details = !this.details)))
    if (v.details && this.details) {
      for (const d of v.details) ui.line('  ', [pad(d.label, 16), 'grey'], d.missing ? ['?', 'orange'] : [`${d.value} ${d.pm} ${d.unit}`, null])
    }
    ui.blank()
    ui.line(ui.button(` ${v.save} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()),
      v.isNew ? null : ['   ', ui.button(t('Delete'), async () => {
        if (!(await this.host.ask(t('Delete this entry?')))) return
        await this.core.deleteConsumption(this.reply.consumption.id)
        this.host.back()
      }, 'red')])
  }
}

/** A consumption's info (ConsumptionInfo.jsx; core.js consumptionInfo): amount, food, energy by macro, every nutrient. */
export class ConsumptionInfo extends Screen {
  get title() {
    return this.data.info?.title ?? this.t('Consumption')
  }
  start() {
    this.watch('info', () => this.core.consumptionInfo(this.parts[1], this.query.nutrient))
  }
  render(ui) {
    const t = this.t
    const v = this.data.info
    if (!v) return ui.line(['…', 'grey'])
    if (!v.found) return ui.line([t('This consumption was deleted.'), 'grey'])
    ui.line([v.subtitle, 'grey'], '   ', ui.button('✎', () => this.host.push(new ConsumptionEditor(this.host, {}, [], { id: this.parts[1] })), 'yellow'),
      v.itemId ? ['   ', ui.button(`🖨 ${t('Nutrition label')}`, () => this.host.push(new LabelSheet(this.host, {}, [], { itemId: v.itemId, logId: this.parts[1], per: '', unit: '' })))] : null)
    ui.blank()
    infoList(this, ui, v.list)
    ui.blank()
    ui.line(macroParts(v.macros))
    energy(ui, v.energy, t)
    ui.blank()
    nutrients(ui, v.table, t)
  }
}

/**
 * Info.kt InfoList (core.js consumptionInfo, foodInfo `list`): a label and its value (rich text; a link opens its
 * route), a tag, a line under it; notes on their own.
 */
export function infoList(screen, ui, list) {
  const w = Math.min(28, Math.max(14, ...list.map((l) => (l.note ? 0 : (l.label ?? '').length + 1))))
  for (const l of list) {
    if (l.note) {
      ui.para(spanText(l.text), 'grey')
      continue
    }
    const text = l.link ? [ui.button(spanText(l.text), () => screen.host.go(l.link), 'bold cyan'), l.more ? [` ${l.more}`, 'grey'] : null] : spanParts(l.text)
    ui.line([pad(l.label ?? '', w), 'grey'], text, l.tag ? [` ${l.tag}`, 'yellow'] : null, l.lead ? ['  ', spanParts(l.lead)] : null)
    if (l.sub) ui.line(' '.repeat(w + 1), [l.sub, 'grey'])
  }
}
const spanText = (spans) => (spans ?? []).map((s) => s.t).join('')

/** EnergyChart: energy by macro, as a legend with bars. */
export function energy(ui, e, t) {
  ui.blank()
  ui.line([t('Energy'), 'bold underline'], '  ', [`${e.total} ${e.totalPm}`, 'kcal'])
  const tone = { prot: 'prot', fat: 'fat', carb: 'carb', alcohol: 'violet' }
  // Columns as wide as their longest.
  const lw = Math.max(...e.legend.map((l) => l.label.length + (l.macro ? 0 : 2))) + 2
  const gw = Math.max(...e.legend.map((l) => `${l.g} g`.length)) + 2
  const kw = Math.max(...e.legend.map((l) => `${l.kcal} kcal`.length)) + 2
  for (const l of e.legend) {
    const share = parseFloat(l.pct) || 0
    ui.line(l.macro ? '' : '  ', [pad(l.label, l.macro ? lw : lw - 2), l.macro ? `bold ${COLOR[tone[l.tone]] ?? tone[l.tone] ?? ''}` : 'grey'],
      [pad(`${l.g} g`, gw), null], [pad(`${l.kcal} kcal`, kw), 'grey'], [pad(l.pct, 5), 'bold'],
      l.macro ? ['█'.repeat(Math.round(share / 5)), tone[l.tone] ?? 'grey'] : null)
  }
  ui.para(e.note, 'grey')
}

/** NutrientTable: every known nutrient, value ± and range, CV. */
export function nutrients(ui, table, t) {
  ui.line([t('Nutrients'), 'bold underline'])
  const w = Math.max(10, ...table.rows.map((r) => r.label.length)) + 1
  for (const r of table.rows) {
    ui.line([pad(r.label, w), 'grey'], r.missing ? ['? ', 'orange'] : null, [`${r.value} ${r.pm} ${r.unit}`, 'bold'], r.range ? [`  ${r.range}`, 'grey'] : null, r.cv ? [`  ${r.cv}`, 'grey'] : null)
  }
  if (table.missing) ui.para(t('? : not known for every food in it; the total counts only those known.'), 'orange')
}
