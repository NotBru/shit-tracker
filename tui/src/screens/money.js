// Money's screens and sheets (Money.jsx; core.js moneySheets, saveMoneyEntry, saveMove, bucketScreen, bucketEditor,
// setMoneyPassword…): +/− and ⇄, a bucket, its editor, the password. Behind the password like the apps' (MoneyGate).
import { Screen } from '../host.js'
import { amountParts, pad, qrLines } from '../draw.js'
import { checkParts, choiceParts, foodPicker } from '../widgets.js'

// money.js's, through app.js (loaded once the databases are back, as every app module).
let app
const isFood = (c) => app.isFood(c)
const categoryName = (c) => app.categoryName(c)

// Money.jsx CONCOCTIONS_LAST: the money food picker's `oldBefore` past every date, so concoctions are listed last.
const CONCOCTIONS_LAST = '\uffff'

/** The password box Money shows while it's locked (Money.jsx LockBox). */
export function lockBox(screen, ui) {
  const t = screen.t
  screen.password ??= ''
  const open = async () => {
    const ok = await screen.core.moneyUnlock(screen.password)
    screen.password = ''
    if (!ok) screen.host.say(t('Wrong password.'), 'red')
  }
  ui.line(['🔒 ', null], ...ui.field(t('Password'), 'money-password', screen.password, (v) => {
    screen.password = v
    screen.host.draw()
  }, { secret: true, submit: open, width: 16 }), '  ', ui.button(t('Open'), open))
}

/** A form kept on the screen: `set(key)` for a box, `put({…})` for several. */
class FormScreen extends Screen {
  constructor(host, ...rest) {
    super(host, ...rest)
    app = host.app
  }
  set(key, map = (v) => v) {
    return (v) => this.put({ [key]: map(v) })
  }
  put(patch) {
    this.form = { ...this.form, ...patch }
    this.host.draw()
    this.changed?.()
  }
}

/** Money in or out of a bucket (EntrySheet): `sign` to start with, or `entryId` (changing that entry). */
export class EntrySheet extends FormScreen {
  constructor(host, query, parts) {
    super(host, query, parts)
    this.bucketId = query.bucket ?? null
    this.entryId = query.entry ?? null
    this.sign = Number(query.sign ?? -1)
  }
  get title() {
    const t = this.t
    return this.entryId ? t('Change the entry') : this.form?.sign > 0 ? t('Money in') : t('Money out')
  }
  start() {
    this.made = [] // categories made here
    this.naming = null // a new category's name, while it's typed
    this.past = { items: [], units: [] }
    this.watch('locked', async () => (await this.core.moneyPeople()).locked ?? false)
    this.host.run(async () => {
      const s = await this.core.moneySheets(this.bucketId, this.entryId)
      this.sheets = s
      this.form = this.entryId ? s.entry : { ...s.entry, sign: this.sign }
      this.picked = s.picked
      this.loadPast()
      this.host.term.focusInput('amount')
    })
  }
  get bucket() {
    return this.sheets.buckets.find((b) => b.id === this.form.bucketId)
  }
  async loadPast() {
    const c = this.form.category
    this.past = c && !isFood(c) ? await this.core.moneyCategoryItems(c) : { items: [], units: [] }
    this.host.draw()
  }
  categories() {
    const s = this.sheets
    const c = this.form.category
    const known = [...s.categories, ...this.made.filter((m) => !s.categories.some((x) => x.value === m.value))]
    // An old entry's Food, until it's changed to one of the two.
    const old = c && !known.some((x) => x.value === c) ? [{ value: c, label: categoryName(c) }] : []
    return [{ value: '', label: this.t('None') }, ...old, ...known]
  }
  pickCategory(c) {
    // Between the two Foods the food picked stays; another category starts its item afresh.
    if (isFood(c) && isFood(this.form.category)) this.put({ category: c })
    else {
      this.put({ category: c, product: null })
      this.picked = null
    }
    this.loadPast()
  }
  async makeCategory() {
    const r = await this.core.moneyCategoryAdd(this.naming ?? '')
    if (r.alert || !r.category) return this.host.say(r.alert ?? '', 'red')
    if (!this.categories().some((x) => x.value === r.category)) this.made.push({ value: r.category, label: categoryName(r.category) })
    this.naming = null
    this.pickCategory(r.category)
  }
  product(patch) {
    const food = this.form.category ? isFood(this.form.category) : true
    const base = this.form.product ?? { itemId: null, label: '', amount: '', unit: food ? 'g' : '' }
    this.put({ product: { ...base, ...patch } })
  }
  async save() {
    const r = await this.core.saveMoneyEntry(this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    if (this.data.locked) return lockBox(this, ui)
    const s = this.sheets
    const f = this.form
    if (!s) return ui.line(['…', 'grey'])
    if (!s.buckets.length) return ui.para(t('Add a bucket first: + add bucket, on the homescreen.'), 'yellow')
    ui.line(choiceParts(ui, [{ value: 1, label: `+ ${t('in')}` }, { value: -1, label: `− ${t('out')}` }], f.sign, (v) => this.put({ sign: v })))
    ui.line([`${t('Bucket')} `, 'grey'], choiceParts(ui, s.buckets.map((b) => ({ value: b.id, label: b.name })), f.bucketId, (id) => {
      const b = s.buckets.find((x) => x.id === id)
      const cur = f.currency
      this.put({ bucketId: id, currency: b?.currencies.length && !b.currencies.includes(cur) ? b.currencies[0] : cur })
    }))
    ui.line(...ui.field(t('Amount'), 'amount', f.amount, this.set('amount'), { width: 12 }), ' ',
      ui.input('currency', f.currency, this.set('currency', (v) => v.toUpperCase()), { width: 5, placeholder: 'ARS' }),
      (this.bucket?.currencies ?? []).filter((c) => c !== f.currency).map((c) => [' ', ui.button(c, () => this.put({ currency: c }), 'grey')]))
    ui.line(...ui.field(t('Date and time'), 'datetime', f.datetime, this.set('datetime'), { width: 16 }))
    // What it went on first (a category and what in it), then the note.
    if (!f.opening && f.sign < 0) this.bought(ui, true)
    // Money in, in a bucket of one person's: maybe what it pays back (counted off that category's spending).
    if (!f.opening && f.sign > 0 && !this.bucket?.several) {
      this.bought(ui, false)
      if (f.category) ui.line([t('Paid back: counted off this category’s spending.'), 'grey'])
    }
    ui.line(...ui.field(t('Note'), 'note', f.note, this.set('note'), { placeholder: t('What for…'), width: 30 }))
    ui.line(checkParts(ui, f.opening, t('Opening balance'), (on) => this.put({ opening: on })), ['  ', null], [t('what it held before you tracked it: not income or spending'), 'grey'])
    if (!f.opening && f.sign > 0 && this.bucket?.several) ui.line(checkParts(ui, f.pooled, t('Give it to the bucket'), (on) => this.put({ pooled: on })), ['  ', null], [t('everyone’s alike, not yours'), 'grey'])
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }

  /** Money.jsx BoughtFields: a category, and what in it with how much of it (a food, for the Foods). */
  bought(ui, foodFirst) {
    const t = this.t
    const f = this.form
    const category = f.category
    const product = f.product
    if (this.naming != null) {
      ui.line(...ui.field(t('Category'), 'category-name', this.naming, (v) => {
        this.naming = v
        this.host.draw()
      }, { placeholder: t('Gym, rent…'), width: 20, submit: () => this.makeCategory() }), '  ', ui.button(t('Add'), () => this.makeCategory(), 'green'), '  ',
      ui.button(t('Cancel'), () => (this.naming = null)))
      return
    }
    ui.line([`${t('Category')} `, 'grey'], choiceParts(ui, this.categories(), category, (c) => this.pickCategory(c)), ui.button(t('+ new category…'), () => {
      this.naming = ''
      queueMicrotask(() => this.host.term.focusInput('category-name'))
    }))
    if (!category && !foodFirst) return
    // What is a food: a Food's, or money out's before any category (the food picked brings its Food).
    const food = category ? isFood(category) : foodFirst
    if (food) {
      const picked = product?.itemId ? (this.picked?.id === product.itemId ? this.picked : { id: product.itemId, label: product.label }) : null
      foodPicker(this, ui, 'what-food', picked, { oldBefore: CONCOCTIONS_LAST }, async (id, hit) => {
        this.picked = hit ?? null
        if (category) return this.product({ itemId: id, label: hit?.label ?? '' })
        const c = (await this.core.moneyFoodCategory(id)).category ?? ''
        if (c && !this.categories().some((x) => x.value === c)) this.made.push({ value: c, label: categoryName(c) })
        const base = product ?? { itemId: null, label: '', amount: '', unit: 'g' }
        this.put({ category: c, product: { ...base, itemId: id, label: hit?.label ?? '' } })
      }, { label: t('What') })
    } else {
      ui.line(...ui.field(t('What'), 'what', product?.label ?? '', (v) => this.product({ label: v }), { placeholder: t('What, in {category}…', { category: categoryName(category) }), width: 24 }))
      const typed = (product?.label ?? '').trim().toLowerCase()
      const hints = this.past.items.filter((x) => x.toLowerCase() !== typed && (!typed || x.toLowerCase().includes(typed))).slice(0, 6)
      if (hints.length) ui.line('  ', hints.flatMap((h) => [ui.button(h, () => this.product({ label: h }), 'grey'), ' ']))
    }
    if (!food || product?.itemId) {
      ui.line('  ', ...ui.field(t('quantity'), 'qty', product?.amount ?? '', (v) => this.product({ amount: v }), { width: 8 }), ' ',
        ui.input('qty-unit', product?.unit ?? (food ? 'g' : ''), (v) => this.product({ unit: v }), { placeholder: t('unit'), width: 8 }),
        food ? ['  ', ui.button(t('Unlink'), () => {
          this.put({ product: null })
          this.picked = null
        })] : null,
        !food && this.past.units.length && !(product?.unit ?? '') ? this.past.units.slice(0, 6).map((u) => [' ', ui.button(u, () => this.product({ unit: u }), 'grey')]) : null)
    }
  }
}

/** Moving money between buckets, maybe changing currency (TransferSheet). */
export class MoveSheet extends FormScreen {
  get title() {
    return this.t('Move money')
  }
  start() {
    this.watch('locked', async () => (await this.core.moneyPeople()).locked ?? false)
    this.host.run(async () => {
      this.sheets = await this.core.moneySheets()
      this.form = this.sheets.move
      this.changed()
      this.host.term.focusInput('out')
    })
  }
  changed() {
    this.preview = this.core.movePreview(this.form)
  }
  async save() {
    const r = await this.core.saveMove(this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    if (this.data.locked) return lockBox(this, ui)
    const s = this.sheets
    const f = this.form
    if (!s) return ui.line(['…', 'grey'])
    if (!s.buckets.length) return ui.para(t('Add a bucket first: + add bucket, on the homescreen.'), 'yellow')
    const pv = this.preview
    const buckets = s.buckets.map((b) => ({ value: b.id, label: b.name }))
    ui.line([`${t('From')} `, 'grey'], choiceParts(ui, buckets, f.from, this.set('from')))
    ui.line('  ', ui.input('out', f.outAmount, this.set('outAmount'), { width: 12 }), ' ',
      ui.input('out-currency', f.outCurrency, (c) => {
        c = c.toUpperCase()
        this.put(f.inCurrency === f.outCurrency ? { outCurrency: c, inCurrency: c } : { outCurrency: c })
      }, { width: 5 }))
    ui.line([`${t('To')} `, 'grey'], choiceParts(ui, buckets, f.to, this.set('to')))
    ui.line('  ', pv?.exchange && f.mode === 'amount' ? ui.input('in', f.inAmount, this.set('inAmount'), { width: 12 }) : [pad(pv?.received ?? '–', 13), 'bold'], ' ',
      ui.input('in-currency', f.inCurrency, this.set('inCurrency', (v) => v.toUpperCase()), { width: 5 }))
    if (pv?.exchange) {
      ui.line(choiceParts(ui, [{ value: 'price', label: t('Price') }, { value: 'amount', label: t('Both amounts') }], f.mode, this.set('mode')))
      if (f.mode !== 'amount') {
        ui.line('  ', `1 ${pv.unitOf} = `, ui.input('price', f.price, this.set('price'), { width: 10 }), ` ${pv.otherOf}  `,
          ui.button('⇄', () => {
            this.form = this.core.moveSwap(this.form)
            this.changed()
          }))
      }
    }
    ui.line(...ui.field(t('Date and time'), 'datetime', f.datetime, this.set('datetime'), { width: 16 }))
    ui.line(...ui.field(t('Note'), 'note', f.note, this.set('note'), { width: 30 }))
    if (s.buckets.find((b) => b.id === f.to)?.several) ui.line(checkParts(ui, f.pooled, t('Give it to the bucket'), (on) => this.put({ pooled: on })))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}

/** A bucket (Money.jsx Bucket): balances, what's whose, who owes whom, its history; ✎ its editor. */
export class Bucket extends Screen {
  get title() {
    return this.data.b?.title ?? this.t('Bucket')
  }
  start() {
    this.id = this.parts[1]
    this.watch('b', () => this.core.bucketScreen(this.id))
  }
  render(ui) {
    const t = this.t
    const v = this.data.b
    if (!v) return ui.line(['…', 'grey'])
    if (v.locked) return lockBox(this, ui)
    if (v.missing) return ui.line([t('This bucket is gone.'), 'grey'])
    ui.line([v.subtitle, 'grey'], v.shared ? [`  ${t('shared')}`, 'grey'] : null, '  ', ui.button(v.shown ? '◉' : '◎', () => this.core.moneyEyeBucket(this.id)), '  ',
      ui.button(`✎ ${t('Edit')}`, () => this.host.push(new BucketEditor(this.host, {}, [], this.id)), 'yellow'))
    ui.line(v.balances.flatMap((a, i) => [i ? ' · ' : null, amountParts(a)]))
    ui.line(ui.button(`+ ${t('in')}`, () => this.host.go(`/money/entry?bucket=${this.id}&sign=1`), 'green'), '   ',
      ui.button(`− ${t('out')}`, () => this.host.go(`/money/entry?bucket=${this.id}&sign=-1`), 'red'))
    if (v.people.length) {
      ui.blank()
      for (const p of v.people) ui.line('  ', [pad(p.name, 14), 'grey'], p.amounts.flatMap((a, i) => [i ? ' · ' : null, amountParts(a)]))
    }
    if (v.waiting) ui.para(v.waiting, 'yellow')
    if (v.asks) ui.para(v.asks, 'orange')
    // Several people's: who owes whom (shown when asked, or while a payment waits) and giving to the bucket.
    if (v.several) {
      ui.blank()
      ui.line(ui.button(t('Who owes whom'), () => (this.settling = !this.settling), this.settling ? 'inverse' : 'cyan'), '   ',
        ui.button(t('Give to the bucket'), () => this.host.push(new GiftSheet(this.host, {}, [], v)), 'cyan'))
    }
    if (v.several && (this.settling || v.pending.length)) this.settle(ui, v)
    ui.blank()
    ui.heading(t('History'))
    for (const e of v.history) {
      const strike = e.cancelled ? ' strike' : ''
      ui.line(e.editable ? ui.button(pad(e.delta.text, 16), () => this.host.go(`/money/entry?entry=${e.id}`), `${e.delta.cls === 'neg' ? 'red' : e.delta.cls === 'pos' ? 'green' : 'white'}${strike}`)
        : [pad(e.delta.text, 16), `${e.delta.cls === 'neg' ? 'red' : e.delta.cls === 'pos' ? 'green' : ''}${strike}`],
      [e.what, e.cancelled ? 'grey strike' : e.cancelling ? 'grey italic' : null], e.price ? [`  ${e.price}`, 'grey'] : null, '  ',
      e.canCancel ? ui.button('✕', async () => {
        if (await this.host.ask(t('Cancel this entry?'))) await this.core.bucketCancel(e.id)
      }, 'red') : null)
      ui.line('  ', [e.meta, 'grey'])
    }
    if (!v.history.length) ui.line([t('Nothing in or out yet.'), 'grey'])
  }
  /** Money.jsx Settle: the payments that even things up, and those waiting for their payee. */
  settle(ui, v) {
    const t = this.t
    for (const p of v.settle) {
      ui.line('  ', p.text, ` ${p.amount}`, p.mine ? ['  ', ui.button(t('I paid it'), async () => {
        if (!(await this.host.ask(p.question))) return
        const r = await this.core.bucketPay(this.id, p.pay)
        if (r.alert) this.host.say(r.alert, 'red')
      }, 'green')] : null)
    }
    for (const p of v.pending) {
      ui.line('  ', p.text, ` ${p.amount}`, p.waiting ? [`  ${p.waiting}`, 'grey'] : null, p.canConfirm ? ['  ', ui.button(t('Confirm'), () => this.core.bucketConfirm(p.id), 'green')] : null)
    }
    if (v.even) ui.line('  ', [v.even, 'grey'])
  }
}

/** Money.jsx GiftSheet (core.js bucketGift): some of the user's in a bucket of several becomes everyone's alike. */
class GiftSheet extends FormScreen {
  constructor(host, query, parts, bucket) {
    super(host, query, parts)
    this.bucket = bucket
    this.form = { amount: '', currency: bucket.currencies?.[0] ?? '', note: '' }
  }
  get title() {
    return this.t('Give to the bucket')
  }
  start() {
    this.watch('locked', async () => (await this.core.moneyPeople()).locked ?? false)
    queueMicrotask(() => this.host.term.focusInput('amount'))
  }
  async save() {
    const r = await this.core.bucketGift(this.bucket.id, this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const f = this.form
    if (this.data.locked) return lockBox(this, ui)
    ui.para(t('Some of what’s yours in it becomes everyone’s alike.'), 'grey')
    ui.line(...ui.field(t('Amount'), 'amount', f.amount, this.set('amount'), { width: 12 }), ' ',
      ui.input('currency', f.currency, this.set('currency', (v) => v.toUpperCase()), { width: 5, placeholder: 'ARS' }),
      (this.bucket.currencies ?? []).filter((c) => c !== f.currency).map((c) => [' ', ui.button(c, () => this.put({ currency: c }), 'grey')]))
    ui.line(...ui.field(t('Note'), 'note', f.note, this.set('note'), { width: 30 }))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}

/** A bucket's editor (BucketEditor; `id` null: a new one). */
export class BucketEditor extends FormScreen {
  constructor(host, query, parts, id = null) {
    super(host, query, parts)
    this.id = id
  }
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.host.run(async () => {
      this.view = await this.core.bucketEditor(this.id)
      this.form = this.view.form
      this.host.term.focusInput('name')
    })
  }
  toggle(key, value) {
    const cur = this.form[key]
    this.put({ [key]: cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value] })
  }
  async save() {
    const r = await this.core.saveBucketForm(this.id, this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
  }
  render(ui) {
    const t = this.t
    const v = this.view
    const f = this.form
    if (!v) return ui.line(['…', 'grey'])
    ui.line(...ui.field(t('Name'), 'name', f.name, this.set('name'), { placeholder: t('Wallet, savings, with Ana…'), width: 24 }))
    ui.line(...ui.field(t('Currencies'), 'currencies', f.currencies, this.set('currencies', (x) => x.toUpperCase()), { placeholder: 'ARS, USD', width: 16 }))
    if (v.users.length) ui.line([`${t('Owners')} `, 'grey'], v.users.map((u) => [checkParts(ui, f.owners.includes(u.id), u.name, () => this.toggle('owners', u.id)), ' ']))
    ui.line([`${t('Shared with')} `, 'grey'], v.people.map((p) => [p.locked ? [`[x] ${p.name}`, 'grey'] : checkParts(ui, f.sharedWith.includes(p.key), p.name, () => this.toggle('sharedWith', p.key)), ' ']),
      v.others.map((o) => [`[x] ${o}`, 'grey']))
    ui.para(v.note, 'grey')
    if (!v.isNew) {
      ui.line(ui.button(v.archived ? t('Unarchive') : t('Archive'), async () => {
        await this.core.bucketArchive(this.id, !v.archived)
        this.host.back()
      }), '   ', v.asked ? [v.deleteLabel, 'grey'] : ui.button(v.deleteLabel, async () => {
        if (!(await this.host.ask(v.deleteQuestion ?? v.deleteLabel))) return
        const r = await this.core.bucketDelete(this.id)
        this.host.back()
        if (r.gone) this.host.back()
      }, 'red'))
    }
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}

/** Setting or changing Money's password (PasswordSheet). */
export class PasswordSheet extends Screen {
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.password = ''
    this.again = ''
    this.watch('locked', async () => (await this.core.moneyPeople()).locked ?? false)
    this.host.run(async () => {
      this.view = await this.core.moneyPasswordSheet()
      this.host.term.focusInput('pw')
    })
  }
  async save() {
    const r = await this.core.setMoneyPassword(this.password, this.again)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    if (this.data.locked) return lockBox(this, ui)
    if (!this.view) return ui.line(['…', 'grey'])
    ui.para(this.view.text, 'grey')
    ui.line(...ui.field(t('Password'), 'pw', this.password, (v) => {
      this.password = v
      this.host.draw()
    }, { secret: true, width: 16 }))
    ui.line(...ui.field(t('Again'), 'again', this.again, (v) => {
      this.again = v
      this.host.draw()
    }, { secret: true, width: 16 }))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}

/** A budget (BudgetEditorSheet; `id` null: a new one): currency, limit, from and to. */
export class BudgetEditor extends FormScreen {
  constructor(host, query, parts, id = null) {
    super(host, query, parts)
    this.id = id
  }
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.host.run(async () => {
      this.view = await this.core.budgetEditor(this.id)
      this.form = this.view.form
      this.host.term.focusInput('limit')
    })
  }
  async save() {
    const r = await this.core.saveBudgetForm(this.id, this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
  }
  render(ui) {
    const t = this.t
    const v = this.view
    const f = this.form
    if (!v) return ui.line(['…', 'grey'])
    ui.para(v.text, 'grey')
    ui.line(...ui.field(t('Limit'), 'limit', f.limit, this.set('limit'), { width: 12 }), ' ', ui.input('currency', f.currency, this.set('currency', (x) => x.toUpperCase()), { width: 5 }))
    ui.line(...ui.field(t('From'), 'from', f.from, this.set('from'), { placeholder: 'YYYY-MM-DD', width: 10 }), '  ',
      ...ui.field(t('To'), 'to', f.to, this.set('to'), { placeholder: 'YYYY-MM-DD', width: 10 }))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()),
      v.canDelete ? ['   ', ui.button(t('Delete'), async () => {
        if (!(await this.host.ask(v.question))) return
        await this.core.deleteBudget(this.id)
        this.host.back()
      }, 'red')] : null)
  }
}

/** The currency spending and the runway count in, and each other currency's rate (ViewEditor). */
export class RatesEditor extends FormScreen {
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.host.run(async () => {
      this.view = await this.core.moneyViewEditor()
      this.form = { currency: this.view.currency, rates: Object.fromEntries(this.view.rates.map((r) => [r.currency, r.value])) }
      this.host.term.focusInput('currency')
    })
  }
  async save() {
    const r = await this.core.saveMoneyView(this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
  }
  render(ui) {
    const t = this.t
    const v = this.view
    const f = this.form
    if (!v) return ui.line(['…', 'grey'])
    ui.para(v.text, 'grey')
    ui.line(...ui.field(t('Currency'), 'currency', f.currency, this.set('currency', (x) => x.toUpperCase()), { width: 5 }))
    for (const r of v.rates) {
      ui.line('  ', `1 ${pad(r.currency, 4)} = `, ui.input(`rate-${r.currency}`, f.rates[r.currency] ?? '', (x) => this.put({ rates: { ...f.rates, [r.currency]: x } }), { placeholder: r.placeholder, width: 12 }), ` ${f.currency}`)
    }
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}

/** People you share with (Money.jsx People; core.js moneyPeople, addPersonFrom, dropPerson): add by link, your own. */
export class People extends Screen {
  get title() {
    return this.t('People you share with')
  }
  start() {
    this.link = ''
    this.name = ''
    this.watch('people', () => this.core.moneyPeople())
    // Shared buckets sync while this shows, as on the homescreen.
    this.timer = setInterval(() => this.data.people?.list?.length && this.core.moneySync().catch(() => {}), 20_000)
  }
  stop() {
    clearInterval(this.timer)
    super.stop()
  }
  async add() {
    const r = await this.core.addPersonFrom(this.link, this.name)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.link = ''
    this.name = ''
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const v = this.data.people
    if (!v) return ui.line(['…', 'grey'])
    if (v.locked) return lockBox(this, ui)
    ui.line([v.user, 'grey'])
    ui.blank()
    for (const p of v.list) {
      ui.line([p.name, 'bold'], [`  ${p.short}`, 'grey'], '  ', ui.button(t('Remove {name}', { name: p.name }), async () => {
        if (await this.host.ask(p.question)) await this.core.dropPerson(p.id)
      }, 'red'))
    }
    if (!v.list.length) ui.para(t('Nobody yet. Add someone by their link, and give them yours.'), 'grey')
    ui.blank()
    ui.heading(t('Add someone: their link or key'))
    ui.line(ui.input('link', this.link, (x) => {
      this.link = x
      this.host.draw()
    }, { placeholder: 'https://…#/person?key=…', width: 40, submit: () => this.add() }))
    ui.line(ui.input('name', this.name, (x) => {
      this.name = x
      this.host.draw()
    }, { placeholder: t('Their name (as you call them)'), width: 30, submit: () => this.add() }), '  ', ui.button(t('Add'), () => this.add(), 'inverse green'))
    ui.blank()
    ui.heading(t('Your link'))
    if (v.noBackup) ui.para(v.noBackup, 'orange')
    if (v.mine) {
      ui.para(t('Whoever adds you with it can share buckets with you, and you see them once you’ve added them too.'), 'grey')
      ui.line(ui.button(this.qr ? t('Hide the QR code') : t('Show the QR code'), () => (this.qr = !this.qr)))
      if (this.qr) for (const row of qrLines(v.mine.qr)) ui.line('  ', [row, 'white'])
      ui.line([v.mine.link, 'bold'])
    }
  }
}

/** Someone's link opened here (Money.jsx PersonLink, `/person?key=…&name=…`): adding them to the user's people. */
export class Person extends Screen {
  get title() {
    return this.t('Add someone')
  }
  start() {
    this.name = this.query.name ?? ''
    this.watch('intro', () => this.core.personIntro())
  }
  async add() {
    const r = await this.core.addPersonFrom(this.query.key ?? '', this.name)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.go('/people', { replace: true })
  }
  render(ui) {
    const t = this.t
    const v = this.data.intro
    if (!v) return ui.line(['…', 'grey'])
    if (v.locked) return lockBox(this, ui)
    ui.para(v.text)
    ui.blank()
    ui.line(...ui.field(t('Their name (as you call them)'), 'name', this.name, (x) => {
      this.name = x
      this.host.draw()
    }, { width: 24, submit: () => this.add() }))
    ui.blank()
    ui.line(ui.button(` ${t('Add')} `, () => this.add(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.go('/people', { replace: true })))
  }
}
