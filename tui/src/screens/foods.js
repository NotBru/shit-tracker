// Foods (Foods.jsx, FoodInfo.jsx, External.jsx, LabelSheet.jsx; core.js foods, foodEditor, saveFood, deleteFood,
// foodInfo, offSearch, offPick, labelSheet, labelImage): the list, a food's editor and Info tab, Open Food Facts, the
// nutrition label. The form is kept here as typed; the web app's foodForm.js says what it adds up to after each change.
import fs from 'node:fs'
import path from 'node:path'
import { Screen } from '../host.js'
import { SAVE_DIR } from '../browser.js'
import { macroParts, pad } from '../draw.js'
import { checkParts, choiceParts, foodPicker, unitParts } from '../widgets.js'
import { energy, infoList, nutrients } from './consumptions.js'

// How long the app's foods (core.js keeps them in a live query) take to have one just saved, at most.
export const FRESH_MS = 300

// The list stops here (CIQUAL and USDA make thousands): typing narrows it.
const MAX_ROWS = 300

export class Foods extends Screen {
  get title() {
    return this.t('Foods')
  }
  start() {
    this.q = ''
    this.watch('foods', () => this.core.foods(this.q))
  }
  render(ui) {
    const t = this.t
    const v = this.data.foods
    ui.line(ui.input('q', this.q, (x) => {
      this.q = x
      this.scroll = 0
      this.watch('foods', () => this.core.foods(this.q))
    }, { placeholder: t('Search foods…'), width: 30, submit: () => {} }))
    ui.line(ui.button(t('+ add new food'), () => this.host.go('/foods/new'), 'green'))
    ui.blank()
    if (!v) return ui.line(['…', 'grey'])
    for (const r of v.rows.slice(0, MAX_ROWS)) {
      ui.line(ui.button(r.label, () => this.host.go(`/foods/${encodeURIComponent(r.id)}`), 'bold cyan'),
        r.recipe ? [` · ${t('recipe')}`, 'grey'] : null, r.conflict ? [` · ⚠ ${t('same ID')}`, 'orange'] : null, r.made ? [` ${r.made}`, 'yellow'] : null,
        [`  ${r.per}`, 'grey'],
        r.readOnly ? null : ['  ', ui.button('🗑', async () => {
          if (await this.host.ask(t('Delete this food? Consumptions and recipes using it will show it as missing.'))) await this.core.deleteFood(r.id)
        }, 'red')])
      ui.line('  ', macroParts(r.macros))
    }
    if (v.rows.length > MAX_ROWS) ui.line([`… ${v.rows.length - MAX_ROWS} more: type to narrow the list`, 'grey'])
  }
}

/**
 * A food (`/foods/:id`, or "new"): its editor and, for one stored, its Info tab. `opts` when opened from another
 * editor: `id`, `name` (a new one's), `onCreated(id)` (a new one saved: that editor picks it), `component` (it's one of
 * a recipe's), `forWhat` (the line under the title).
 */
export class FoodScreen extends Screen {
  constructor(host, query, parts, opts = {}) {
    super(host, query, parts)
    this.opts = opts
    this.id = opts.id ?? parts[1]
    this.name = opts.name ?? query.name ?? null
    this.tab = query.tab === 'info' && this.id !== 'new' ? 'info' : 'edit'
    this.extraShown = []
    this.eps = {} // components' ε as typed (%), by index
    this.seq = 0
  }
  get title() {
    const v = this.reply?.view
    if (this.opts.component) return this.t('New component')
    return !v ? '…' : v.missing ? this.t('Edit food') : v.title
  }
  start() {
    this.load()
    if (this.tab === 'info') this.watchInfo()
  }
  /** The editor from the stored food (or a new one: from Open Food Facts' pick, if one is waiting). */
  load() {
    this.host.run(async () => {
      const r = await this.core.foodEditor({ id: this.id, name: this.name })
      this.reply = r
      this.form = r.form
      this.extraShown = []
      if (r.view.isNew && this.tab === 'edit') this.host.term.focusInput('name')
    })
  }
  watchInfo() {
    this.watch('info', () => this.core.foodInfo(this.id, this.per ?? null, this.unit ?? null, this.query.nutrient ?? null))
  }
  args(extra = {}) {
    return { id: this.id, name: this.name, form: this.form, extraShown: this.extraShown, ...extra }
  }
  /** The view again for the form as it is (`event`: [name, arg] of core.js foodEvents, which changes the form). */
  async refresh(event) {
    const seq = ++this.seq
    const r = await this.core.foodEditor(this.args(event ? { event } : {}))
    if (seq !== this.seq) return
    this.reply = r
    if (event) this.form = r.form
    this.host.draw()
  }
  put(form) {
    this.form = form
    this.host.draw()
    this.refresh()
  }
  set(key) {
    return (value) => this.put({ ...this.form, [key]: value })
  }
  setIn(list, i, key) {
    return (value) => this.put({ ...this.form, [list]: this.form[list].map((x, j) => (j === i ? { ...x, [key]: value } : x)) })
  }
  setNutrient(key, part) {
    return (value) => this.put({ ...this.form, nutrients: { ...this.form.nutrients, [key]: { text: '', delta: '', ...this.form.nutrients[key], [part]: value } } })
  }
  setAttribute(i, j) {
    return (value) => this.put({ ...this.form, attributes: this.form.attributes.map((p, k) => (k === i ? p.map((x, m) => (m === j ? value : x)) : p)) })
  }
  /** Runs an event, then puts the cursor in box `key` (a row just added). */
  async add(event, key) {
    await this.refresh(event)
    this.host.term.focusInput(key)
  }
  /** A food made from here ("+" in a component's search): that component once it's saved. */
  newComponent(i, text) {
    const t = this.t
    const name = this.form.name.trim()
    this.host.push(new FoodScreen(this.host, {}, [], {
      id: 'new', name: text, component: true, forWhat: name ? t('for “{name}”', { name }) : t('for the new food'),
      onCreated: (id) => this.created(['created', [i, id]]),
    }))
  }
  /** An event with a food just saved: a moment later, once the app's foods have it (its unit, its label). */
  created(event) {
    setTimeout(() => this.host.run(() => this.refresh(event)), FRESH_MS)
  }
  external() {
    this.host.push(new External(this.host, {}, [], { q: this.form.name.trim(), onPicked: () => this.load() }))
  }
  async save() {
    const t = this.t
    const s = await this.core.saveFood(this.args())
    if (s.alert) return this.host.say(s.alert, 'red')
    const made = this.id === 'new'
    this.host.back()
    this.host.say(t('Saved.'), 'green')
    if (made) this.opts.onCreated?.(s.id)
  }
  setTab(tab) {
    this.tab = tab
    this.scroll = 0
    if (tab === 'info' && !this.subs.has('info')) this.watchInfo()
  }

  header(ui) {
    if (this.opts.forWhat) ui.line([this.opts.forWhat, 'grey'])
    else if (this.query.for === 'consumption') ui.line([this.t('for the consumption'), 'grey'])
    const v = this.reply?.view
    if (!v || v.missing || v.isNew) return
    const t = this.t
    ui.line(ui.button(` ${t('Edit')} `, () => this.setTab('edit'), this.tab === 'edit' ? 'inverse bold' : 'cyan'), ' ',
      ui.button(` ${t('Info')} `, () => this.setTab('info'), this.tab === 'info' ? 'inverse bold' : 'cyan'),
      this.tab === 'info' ? ['   ', ui.button(`🖨 ${t('Nutrition label')}`, () => this.label())] : null)
  }

  render(ui) {
    const t = this.t
    const v = this.reply?.view
    if (!v) return ui.line(['…', 'grey'])
    if (v.missing) return ui.line([t('Food not found (deleted?).'), 'grey'])
    if (v.sameId) {
      ui.line(['⚠ ' + (v.sameId.length > 1 ? t('Same ID as {n} other foods with different values:', { n: v.sameId.length }) : t('Same ID as another food with different values:')), 'orange'])
      ui.line('  ', v.sameId.map((o) => [ui.button(`#${o}`, () => this.host.go(`/foods/${encodeURIComponent(o)}`)), ' ']))
    }
    if (this.tab === 'info') return this.renderInfo(ui)
    this.renderEdit(ui, v, this.form)
  }

  renderEdit(ui, v, f) {
    const t = this.t
    if (v.copyNote) ui.para(v.copyNote, 'grey')
    if (v.external) ui.line(ui.button(t('Search external databases…'), () => this.external()), '   ', ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'))
    if (v.source) ui.line([t('From {source}', { source: v.source.text }), 'grey'], [`  ${v.source.href}`, 'grey'], '  ', ui.button(t('unlink'), () => this.refresh(['unlink'])))
    ui.line(...ui.field(t('Name'), 'name', f.name, this.set('name'), { width: 30 }))
    ui.line(...ui.field(t('Brand'), 'brand', f.brand, this.set('brand'), { width: 20 }))
    ui.line([t('Attributes'), 'grey'])
    f.attributes.forEach(([k, x], i) => {
      ui.line('  ', ui.input(`attr${i}-k`, k, this.setAttribute(i, 0), { placeholder: t('key'), width: 12 }), ': ',
        ui.input(`attr${i}-v`, x, this.setAttribute(i, 1), { placeholder: t('value'), width: 16 }), '  ',
        ui.button('✕', () => this.put({ ...f, attributes: f.attributes.filter((_, j) => j !== i) }), 'red'))
    })
    ui.line('  ', ui.button(t('+ attribute'), () => {
      this.put({ ...f, attributes: [...f.attributes, ['', '']] })
      this.host.term.focusInput(`attr${f.attributes.length}-k`)
    }, 'green'))

    ui.blank()
    ui.heading(t('Units'))
    f.units.forEach((u, i) => {
      const ph = v.units[i] ?? {}
      ui.line('  ', ui.input(`u${i}-fromAmount`, u.fromAmount, this.setIn('units', i, 'fromAmount'), { width: 5 }),
        ' ± ', ui.input(`u${i}-fromDelta`, u.fromDelta, this.setIn('units', i, 'fromDelta'), { placeholder: ph.fromPlaceholder, width: 4, skip: true }),
        ' ', ui.input(`u${i}-fromUnit`, u.fromUnit, this.setIn('units', i, 'fromUnit'), { placeholder: t('slice'), width: 8 }),
        '  =  ', ui.input(`u${i}-toAmount`, u.toAmount, this.setIn('units', i, 'toAmount'), { width: 5 }),
        ' ± ', ui.input(`u${i}-toDelta`, u.toDelta, this.setIn('units', i, 'toDelta'), { placeholder: ph.toPlaceholder, width: 4, skip: true }),
        ' ', ui.input(`u${i}-toUnit`, u.toUnit, this.setIn('units', i, 'toUnit'), { placeholder: t('unit'), width: 6 }),
        '  ', ui.button('✕', () => this.refresh(['removeUnit', i]), 'red'))
    })
    ui.line('  ', ui.button(t('+ add unit'), () => this.add(['addUnit'], `u${f.units.length}-fromUnit`), 'green'))
    ui.line(['  g/kg/mg/oz/lb and ml/l/cl/dl/tsp/tbsp/cup convert automatically.', 'grey'])

    ui.blank()
    ui.line(checkParts(ui, f.isMade, t('Made at a specific time (concoction)'), this.set('isMade')))
    if (f.isMade) {
      ui.line('  ', ...ui.field(t('Made at'), 'madeAt', f.madeAt, this.set('madeAt'), { width: 16 }), '  ',
        ...ui.field(t('Expires after (days)'), 'expiry', f.expiresAfterDays, this.set('expiresAfterDays'), { placeholder: v.expiryPlaceholder, width: 4 }))
    }

    ui.blank()
    ui.heading(t('Components'))
    f.components.forEach((c, i) => {
      const cv = v.components[i] ?? {}
      foodPicker(this, ui, `c${i}`, cv.item, v.search, (id) => this.refresh(['component', [i, id]]),
        { label: `${i + 1}.`, register: (text) => this.newComponent(i, text) })
      ui.line('    ', ...ui.field(t('Amount'), `c${i}-amount`, c.amount, this.setIn('components', i, 'amount'), { width: 7 }),
        '  ', ...ui.field('±', `c${i}-delta`, c.amountDelta, this.setIn('components', i, 'amountDelta'), { placeholder: cv.deltaPlaceholder, width: 5, skip: true }),
        '  ', unitParts(this, ui, `c${i}-unit`, cv.units, c.unit, this.setIn('components', i, 'unit')),
        '  ', ...ui.field('ε %', `c${i}-eps`, this.eps[i] ?? cv.entryError, (x) => {
          this.eps[i] = x
          const n = Number(x.trim().replace(',', '.'))
          if (x.trim() && n >= 0) this.setIn('components', i, 'entryError')(n / 100)
          else this.host.draw()
        }, { width: 5, skip: true }),
        '  ', ui.button('✕', () => {
          this.eps = {}
          this.refresh(['removeComponent', i])
        }, 'red'))
      if (cv.macros) ui.line('    ', macroParts(cv.macros))
    })
    ui.line(ui.button(t('+ add component'), () => this.add(['addComponent'], `c${f.components.length}`), 'green'))

    ui.blank()
    ui.line(...ui.field(t('Per amount'), 'amount', f.amount, this.set('amount'), { placeholder: '1', width: 7 }),
      '  ', ...ui.field('± Δ', 'amountDelta', f.amountDelta, this.set('amountDelta'), { placeholder: v.deltaPlaceholder, width: 5, skip: true }),
      '  ', ...ui.field(t('Unit'), 'unit', f.unit, this.set('unit'), { placeholder: t('portion'), width: 8 }))
    if (v.auto?.problem) ui.para(v.auto.problem, 'grey')
    else if (v.auto) ui.line(ui.button(t('Auto'), () => this.refresh(['auto'])), '  ', [v.auto.text, 'grey'])
    ui.line(v.previewLabel, macroParts(v.preview))

    ui.blank()
    if (v.hasComponents) ui.line([t('Nutrients are inferred from the components.'), 'grey'])
    else {
      ui.heading(t('Nutrients'))
      const w = Math.max(12, ...v.nutrients.map((n) => `${n.label} ${n.unit}`.length)) + 1
      for (const n of v.nutrients) {
        const cur = f.nutrients[n.key] ?? { text: '', delta: '' }
        ui.line('  ', `${n.label} `, [pad(n.unit, Math.max(1, w - n.label.length - 1)), 'grey'],
          ui.input(`n-${n.key}`, cur.text, this.setNutrient(n.key, 'text'), { placeholder: n.placeholder, width: 8 }),
          ' ± ', ui.input(`n-${n.key}-d`, cur.delta, this.setNutrient(n.key, 'delta'), { placeholder: n.deltaPlaceholder, width: 6, skip: true }),
          n.core ? null : ['  ', ui.button('✕', () => {
            this.extraShown = this.extraShown.filter((k) => k !== n.key)
            this.refresh(['removeNutrient', n.key])
          }, 'red')])
      }
      if (v.adder.length) {
        if (this.adding) {
          ui.para(t('Pick a nutrient:'), 'grey', 2)
          for (let i = 0; i < v.adder.length; i += 5) {
            ui.line('    ', v.adder.slice(i, i + 5).map((n) => [ui.button(n.label, () => {
              this.adding = false
              this.extraShown = [...this.extraShown, n.key]
              this.add(null, `n-${n.key}`)
            }), '  ']))
          }
        } else ui.line('  ', ui.button(t('+ add nutrient'), () => (this.adding = true), 'green'))
      }
      ui.line([`${t('Category (how much its values vary)')} `, 'grey'], ui.button(v.category, () => (this.picking = !this.picking), 'bold cyan'))
      if (this.picking) {
        const options = this.core.categoryOptions()
        const groups = [...new Set(options.map((o) => o.group ?? ''))]
        for (const g of groups) {
          if (g) ui.line('    ', [g, 'grey'])
          const list = options.filter((o) => (o.group ?? '') === g)
          for (let i = 0; i < list.length; i += 4) {
            ui.line('      ', choiceParts(ui, list.slice(i, i + 4), f.category, (x) => {
              this.picking = false
              this.set('category')(x)
            }))
          }
        }
      }
    }
    if (v.spendOptions?.length) ui.line([`${t('Spend category (default)')} `, 'grey'], choiceParts(ui, v.spendOptions, f.spendCategory, this.set('spendCategory')))

    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()),
      v.canDelete ? ['   ', ui.button(t('Delete'), async () => {
        if (!(await this.host.ask(t('Delete this food? Consumptions and recipes using it will show it as missing.')))) return
        await this.core.deleteFood(this.id)
        this.host.back()
      }, 'red')] : null)
  }

  renderInfo(ui) {
    const t = this.t
    const v = this.data.info
    if (!v) return ui.line(['…', 'grey'])
    if (v.missing) return
    ui.line([`${t('per')} `, 'grey'], ui.input('per', this.per ?? v.per, (x) => {
      this.per = x
      this.watchInfo()
    }, { width: 7 }), '  ', choiceParts(ui, v.units.map((u) => ({ value: u, label: u })), this.unit ?? v.unit, (u) => {
      this.unit = u
      this.watchInfo()
    }))
    if (v.energy) energy(ui, v.energy, t)
    ui.blank()
    if (v.failed) ui.para(t("Some of it can't be computed (missing food or unit conversion)."), 'orange')
    if (v.table) nutrients(ui, v.table, t)
    ui.para(v.about, 'grey')
    ui.blank()
    ui.heading(t('Amounts'))
    infoList(this, ui, v.list)
  }

  label() {
    const v = this.data.info
    this.host.push(new LabelSheet(this.host, {}, [], { itemId: this.id, logId: this.query.log ?? null, per: this.per ?? v?.per ?? '', unit: this.unit ?? v?.unit ?? '' }))
  }
}

/** Search Open Food Facts (External.jsx): searched on Enter; a pick goes back to the new food's editor, prefilled. */
export class External extends Screen {
  constructor(host, query, parts, opts = {}) {
    super(host, query, parts)
    this.q = opts.q ?? query.q ?? ''
    this.onPicked = opts.onPicked
    this.state = 'idle'
  }
  get title() {
    return this.t('Search Open Food Facts')
  }
  start() {
    this.host.term.focusInput('q')
  }
  async search() {
    if (!this.q.trim() || this.state === 'loading' || this.state === 'picking') return
    this.state = 'loading'
    this.host.draw()
    try {
      this.result = await this.core.offSearch(this.q)
      this.state = 'done'
    } catch (e) {
      this.failed = e?.message ?? this.t("Couldn't search.")
      this.state = 'failed'
    }
    this.host.draw()
  }
  async pick(i) {
    if (this.state === 'picking') return
    this.state = 'picking'
    this.host.draw()
    try {
      await this.core.offPick(i)
    } catch (e) {
      this.state = 'done'
      return this.host.say(e?.message ?? String(e), 'red')
    }
    if (this.onPicked) {
      this.host.back()
      this.onPicked()
    } else this.host.go('/foods/new', { replace: true })
  }
  render(ui) {
    const t = this.t
    ui.line(ui.input('q', this.q, (x) => {
      this.q = x
      this.host.draw()
    }, { placeholder: t('Product name or barcode (all digits)…'), width: 36, submit: () => this.search() }), '  ',
    ui.button(this.core.offButton(this.q), () => this.search(), 'inverse'))
    ui.blank()
    if (this.state === 'loading') ui.line([t('Searching Open Food Facts…'), 'grey'])
    else if (this.state === 'picking') ui.line([t('Loading the product…'), 'grey'])
    else if (this.state === 'failed') ui.para(this.failed, 'orange')
    else if (this.state === 'done') {
      if (!this.result.rows.length) ui.line([this.result.empty, 'grey'])
      this.result.rows.forEach((r, i) => {
        ui.line(ui.button(r.name, () => this.pick(i), 'bold cyan'), [`  ${r.per}`, 'grey'])
        if (r.subtitle) ui.line('  ', [r.subtitle, 'grey'])
        ui.line('  ', macroParts(r.macros))
      })
    }
    ui.blank()
    ui.para(t('Data: {off}, community-made, ODbL. Values per 100 g/ml as on the label; check them against your pack.', { off: 'Open Food Facts (https://world.openfoodfacts.org/)' }), 'grey')
  }
}

/**
 * The nutrition label (LabelSheet.jsx; core.js labelSheet, labelImage): what it's for (what was eaten, the food's
 * amount, or any typed), and its PNG (label.js draws it, on a canvas here too) saved to a file.
 */
export class LabelSheet extends Screen {
  constructor(host, query, parts, opts) {
    super(host, query, parts)
    this.opts = opts
    this.seq = 0
  }
  get title() {
    return this.t('Nutrition label')
  }
  start() {
    this.host.run(async () => {
      const { itemId, logId, per, unit } = this.opts
      this.view = await this.core.labelSheet(itemId, logId, per, unit)
      if (!this.view) return this.host.say(this.t('Food not found (deleted?).'), 'red')
      this.pick = this.view.start
      await this.image()
    })
  }
  async image() {
    const seq = ++this.seq
    const img = await this.core.labelImage(this.opts.itemId, this.opts.logId, this.pick)
    if (seq !== this.seq) return
    this.img = img
    this.file = null
    this.host.draw()
  }
  set(patch) {
    this.pick = { ...this.pick, key: 'custom', ...patch }
    this.host.draw()
    this.image()
  }
  save() {
    const t = this.t
    if (!this.img) return
    const file = path.resolve(SAVE_DIR, this.file ?? this.img.name)
    try {
      fs.writeFileSync(file, Buffer.from(this.img.png, 'base64'))
      this.host.say(t('Saved to {file}', { file }), 'green')
    } catch (e) {
      this.host.say(e.message, 'red')
    }
  }
  render(ui) {
    const t = this.t
    const v = this.view
    if (!v) return ui.line(['…', 'grey'])
    ui.line(v.presets.map((p) => [ui.button(p.label, () => {
      this.pick = p
      this.image()
    }, this.pick.key === p.key ? 'inverse bold' : 'cyan'), '  ']))
    ui.line([`${t('per')} `, 'grey'], ui.input('per', this.pick.text, (x) => this.set({ text: x }), { width: 7, submit: () => this.save() }), '  ',
      choiceParts(ui, v.units.map((u) => ({ value: u, label: u })), this.pick.unit, (u) => this.set({ unit: u })))
    ui.blank()
    if (!this.img) return ui.line([t('Type an amount.'), 'grey'])
    ui.line(...ui.field(t('File'), 'file', this.file ?? this.img.name, (x) => {
      this.file = x
      this.host.draw()
    }, { width: 40, submit: () => this.save() }), ['  ', null], [`(${t('in {dir}', { dir: SAVE_DIR })})`, 'grey'])
    ui.blank()
    ui.line(ui.button(` ${t('Save image')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Close'), () => this.host.back()))
  }
}
