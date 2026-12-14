// The money tracker (design.md, Homescreen: money; Bucket screen): buckets of money in any currencies the user names,
// owned by one or more of the app's users, and their history. See docs/execution/2026-12-08-money.md and
// docs/execution/2026-12-08-shared-buckets.md.
//
// A bucket's balance in a currency is the sum of its history's amounts in it. History is only ever added to: + or −
// (an amount in, or out, maybe of a food bought), a move (out of one bucket, into another, maybe another currency), or
// the cancelling of one of those (its amounts reversed). An entry nobody else can have seen yet (not in the backup, not
// sent to a shared bucket's other members) is deleted instead.
//
// A bucket of several people (users of this app, or people it's shared with: moneyShare.js) also says what's whose.
// Money put in is the putter's (unless given to the bucket: then everyone's alike); money taken out to a bucket of
// one's own is the taker's; spending is everyone's alike, whoever wrote it down. Giving (part of) what's one's own to
// the bucket, paying someone (once they confirm it), and asking to delete the bucket (it goes once all have) are
// entries too, with no amount.

import Dexie from 'dexie'
import { db, getCurrentUser } from './db'
import { isShared, seen, setMembers, syncSoon } from './moneyShare'
import { toLocalInput } from './time'
import { getLang, t } from './i18n'

// --- Amounts ---------------------------------------------------------------------

/**
 * A typed amount as a number, NaN if it isn't one. Both separators: the last is the decimal one. One kind: repeated,
 * or once with exactly three digits after it (and not after a lone 0), it groups thousands ("1.500", "1,500": 1500,
 * in either language: money rarely has three decimals); else it's the decimal one ("18.5", "18,5", "0.125").
 */
export function parseAmount(text) {
  let s = String(text ?? '').replace(/\s/g, '')
  if (!s) return NaN
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',')
  if (dot >= 0 && comma >= 0) {
    const dec = dot > comma ? '.' : ','
    s = s.split(dec === '.' ? ',' : '.').join('').replace(dec, '.')
  } else if (dot >= 0 || comma >= 0) {
    const parts = s.split(dot >= 0 ? '.' : ',')
    const thousands = parts.length > 2 || (parts[1].length === 3 && /^[+-]?[1-9]\d{0,2}$/.test(parts[0]))
    s = thousands ? parts.join('') : parts.join('.')
  }
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN
}

/**
 * A number as typed back into an amount box: 6 significant digits, a dot for decimals, and never exactly three
 * decimals (parseAmount would read "2.125" as thousands: it becomes "2.1250").
 */
export function typedNumber(x) {
  const s = String(+x.toPrecision(6))
  return /\.\d{3}$/.test(s) ? `${s}0` : s
}

/** "1.500,5" (Spanish) or "1,500.5": up to two decimals. */
export const money = (x) => new Intl.NumberFormat(getLang() === 'es' ? 'es-AR' : 'en-US', { maximumFractionDigits: 2 }).format(x)
/** "+1.500 ARS", "−20 USD". */
export const signedMoney = (amount, currency) => `${amount < 0 ? '−' : '+'}${money(Math.abs(amount))} ${currency}`

/** "ars, usd , ARS" -> ["ARS", "USD"]: currency codes, upper case, each once. */
export const currencyList = (text) => [...new Set(String(text).split(/[\s,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))]

// --- Buckets ---------------------------------------------------------------------

/** Per currency, the sum of the entries' amounts (gifts, payments, deletion requests: none). */
export function balances(entries) {
  const out = {}
  for (const e of entries) if (!e.kind) out[e.currency] = (out[e.currency] ?? 0) + e.amount
  for (const [c, v] of Object.entries(out)) if (Math.abs(v) < 1e-9) out[c] = 0
  return out
}

/** The bucket's balances to show: its currencies, then any other it holds something in. [[currency, amount]]. */
export const shownBalances = (bucket, entries) => {
  const b = balances(entries)
  return [...new Set([...(bucket.currencies ?? []), ...Object.keys(b).filter((c) => b[c])])].map((c) => [c, b[c] ?? 0])
}

export const entriesOf = (bucketId) => db.money.where('[bucketId+datetime]').between([bucketId, Dexie.minKey], [bucketId, Dexie.maxKey]).toArray()

/**
 * Who a bucket is of: its owners here and, shared, everyone else in it (by key). A person's id: a user's id for one of
 * ours, else their key.
 */
export const memberIds = (bucket) => [...new Set([...(bucket.owners ?? []), ...(bucket.shared?.members ?? []).map((m) => m.userId ?? m.key)])]

/** [{id, name, local}]: the bucket's people, named as the user calls them (their people), else as they call themselves. */
export async function membersOf(bucket) {
  const [users, people] = await Promise.all([db.users.toArray(), db.people.toArray()])
  const named = new Map(people.map((p) => [p.key, p.name]))
  const sharedName = new Map((bucket.shared?.members ?? []).map((m) => [m.userId ?? m.key, m.name]))
  return memberIds(bucket).map((id) => {
    const user = users.find((u) => u.id === id)
    return { id, local: !!user, name: user?.name ?? named.get(id) ?? sharedName.get(id) ?? t('someone') }
  })
}

/** The user's buckets (archived ones apart), the last used first: [{bucket, entries, lastUsed}]. */
export async function loadBuckets(userId, { archived = false } = {}) {
  const buckets = (await db.buckets.toArray()).filter((b) => !b.gone && b.owners?.includes(userId) && !!b.archived === archived)
  const out = await Promise.all(buckets.map(async (bucket) => {
    const entries = await entriesOf(bucket.id)
    // Last used: its newest entry's time or when it was made (ids sort by creation).
    const lastUsed = entries.reduce((m, e) => (e.datetime > m ? e.datetime : m), bucket.updatedAt ?? '')
    return { bucket, entries, lastUsed }
  }))
  return out.sort((a, b) => (a.lastUsed < b.lastUsed ? 1 : -1))
}

/**
 * A bucket, its history (newest first, each entry with what cancelled it: `cancelledBy`, and a payment, its
 * confirmation: `confirmedBy`) and its people (membersOf).
 */
export async function loadBucket(id) {
  const bucket = await db.buckets.get(id)
  if (!bucket || bucket.gone) return null
  const entries = await entriesOf(id)
  const cancelled = new Map(entries.filter((e) => e.cancels).map((e) => [e.cancels, e]))
  const confirmed = new Map(entries.filter((e) => e.kind === 'confirm').map((e) => [e.of, e]))
  const history = entries.map((e) => ({ ...e, cancelledBy: cancelled.get(e.id) ?? null, confirmedBy: confirmed.get(e.id) ?? null }))
    .sort((a, b) => (a.datetime < b.datetime ? 1 : a.datetime > b.datetime ? -1 : a.id < b.id ? 1 : -1))
  return { bucket, entries, history, members: await membersOf(bucket) }
}

/** The editor's form for a bucket (null: a new one, owned by `userId`). */
export const bucketForm = (bucket, userId) => ({
  name: bucket?.name ?? '',
  currencies: (bucket?.currencies ?? []).join(', '),
  owners: bucket?.owners ?? [userId],
  // Keys of the user's people it's shared with (once in, they stay: see moneyShare.js).
  sharedWith: (bucket?.shared?.members ?? []).filter((m) => !m.userId).map((m) => m.key),
})

/** Saves a bucket (and shares it with whom `form.sharedWith` names: moneyShare.js setMembers): {alert} if it can't; else {id}. */
export async function saveBucket(bucket, form) {
  const name = form.name.trim()
  if (!name) return { alert: t('Name the bucket.') }
  if (!form.owners.length) return { alert: t('A bucket needs at least one owner.') }
  const rec = { name, currencies: currencyList(form.currencies), owners: form.owners, updatedAt: new Date().toISOString() }
  const id = bucket?.id ?? await db.buckets.add({ ...rec, shared: null })
  if (bucket?.id) await db.buckets.update(id, rec)
  if (form.sharedWith?.length || bucket?.shared) {
    const problem = await setMembers(id, form.sharedWith ?? [])
    if (problem) return { id, alert: problem }
  }
  syncSoon()
  return { id }
}

/** Deletes a bucket of no one else's here, and its history, once `question` is confirmed (null: no question). Whether it did. */
export async function removeBucket(bucket, question = t('Delete “{name}” and its history?', { name: bucket.name })) {
  if (question && !confirm(question)) return false
  await db.transaction('rw', db.buckets, db.money, async () => {
    await db.money.where('[bucketId+datetime]').between([bucket.id, Dexie.minKey], [bucket.id, Dexie.maxKey]).delete()
    await db.buckets.delete(bucket.id)
  })
  return true
}

/** Archives a bucket (out of the homescreen and the pickers, still synced), or brings it back. */
export const setArchived = (id, archived) => db.buckets.update(id, { archived })

// --- History ---------------------------------------------------------------------

const me = async () => (await getCurrentUser())?.id ?? ''
const nowIso = () => new Date().toISOString()

/** Whom an entry of `bucket`'s is split among: its people now (one alone: nobody, it needn't say). */
async function amongOf(bucketId) {
  const ids = memberIds(await db.buckets.get(bucketId))
  return ids.length > 1 ? ids : null
}

/**
 * + or −: `form` {id (changing that entry: entryForm), bucketId, sign (1 | -1), amount (text), currency, datetime
 * (local input), note, opening (an opening balance: what the bucket held before it was tracked, neither income nor
 * spending), pooled (+: given to the bucket), category (FOOD_OUT, FOOD_HOME, another's name, or '' for none: −, what it
 * went on; +, in a bucket of one person's, what it pays back), product ({itemId
 * (the Foods'), label (the item), amount (text), unit}) | null}. {alert} if it can't.
 */
export async function addEntry(form) {
  const amount = parseAmount(form.amount)
  if (!form.bucketId) return { alert: t('Pick a bucket.') }
  if (!(amount > 0)) return { alert: t('The amount must be a number above 0.') }
  const currency = currencyList(form.currency)[0]
  if (!currency) return { alert: t('Name the currency (ARS, USD…).') }
  // Without a category (Android's form, for now), a food bought is Food's. An opening balance has none. Money in takes
  // one when it pays back what went out on it (counted off its spending), in a bucket of one person's only: a shared
  // one's + is between its people.
  const opening = !!form.opening
  const among = await amongOf(form.bucketId)
  const category = opening || (form.sign > 0 && among) ? null
    : (form.category ?? (form.sign < 0 && form.product?.label ? FOOD : null)) || null
  let product = null
  if (category) {
    const p = form.product ?? {}
    const label = (p.label ?? '').trim(), typed = (p.amount ?? '').trim(), q = parseAmount(typed)
    if (typed && !(q > 0)) return { alert: t('The quantity bought must be a number above 0.') }
    // The Foods' item is a food; another's is free text, and a quantity alone ("1 month") is enough.
    if (isFood(category) ? label : label || q > 0) {
      product = { itemId: isFood(category) ? p.itemId ?? null : null, label, amount: q > 0 ? q : null, unit: (p.unit ?? '').trim() }
    }
  }
  const pooled = form.sign > 0 && !!form.pooled && !!among
  const old = form.id ? await db.money.get(form.id) : null
  if (form.id && !(old && canEdit(old, await db.buckets.get(old.bucketId)) && canEdit(old, await db.buckets.get(form.bucketId)))) {
    return { alert: t('Entries of shared buckets can’t be changed: cancel it instead.') }
  }
  const row = {
    bucketId: form.bucketId, datetime: new Date(form.datetime).toISOString(), currency, amount: form.sign * amount,
    note: form.note.trim(), by: old?.by ?? await me(), ...(category && { category }), product,
    ...((form.sign < 0 || pooled) && among && !opening && { among }), ...(pooled && !opening && { pooled }), ...(opening && { opening }),
  }
  if (old) await db.money.put({ id: old.id, ...row })
  else await db.money.add(row)
  syncSoon()
  return null
}

/**
 * Whether an entry can be changed: a + or − (an opening balance too), neither cancelled nor cancelling, of a bucket
 * nobody else is in (a shared bucket's history only grows: its people merge it by adding). Moves are cancelled instead.
 */
export const canEdit = (e, bucket) => !!bucket && !isShared(bucket) && !e.kind && !e.transfer && !e.cancels && !e.cancelledBy

/** The + / − sheet's form for changing `e`. */
export const entryForm = (e) => ({
  id: e.id, bucketId: e.bucketId, sign: e.amount < 0 ? -1 : 1, amount: typedNumber(Math.abs(e.amount)), currency: e.currency,
  datetime: toLocalInput(new Date(e.datetime)), note: e.note ?? '', opening: !!e.opening, pooled: !!e.pooled,
  category: categoryOf(e) ?? '', product: e.product ? { ...e.product, amount: e.product.amount != null ? typedNumber(e.product.amount) : '' } : null,
})

/**
 * A move: `form` {from, to (bucket ids), outAmount, outCurrency, inAmount, inCurrency (texts), datetime, note, pooled
 * (given to the bucket it goes into)}. Out of one, into the other (or the same one: an exchange); each side an entry,
 * tied by a transfer id. {alert} if it can't.
 */
export async function addTransfer(form) {
  if (!form.from || !form.to) return { alert: t('Pick both buckets.') }
  const out = parseAmount(form.outAmount), inn = parseAmount(form.inAmount)
  const outCurrency = currencyList(form.outCurrency)[0], inCurrency = currencyList(form.inCurrency)[0]
  if (!(out > 0) || !(inn > 0)) return { alert: t('The amounts must be numbers above 0.') }
  if (!outCurrency || !inCurrency) return { alert: t('Name the currency (ARS, USD…).') }
  // Within one bucket it's an exchange: it needs two currencies.
  if (form.from === form.to && outCurrency === inCurrency) return { alert: t('Within one bucket, pick two different currencies.') }
  const [a, b] = await db.buckets.bulkGet([form.from, form.to])
  const base = { datetime: new Date(form.datetime).toISOString(), note: form.note.trim(), by: await me() }
  const id = crypto.randomUUID()
  const among = form.pooled && await amongOf(b.id)
  await db.money.bulkAdd([
    { ...base, bucketId: a.id, currency: outCurrency, amount: -out, transfer: { id, counterpart: b.name } },
    { ...base, bucketId: b.id, currency: inCurrency, amount: inn, transfer: { id, counterpart: a.name }, ...(among && { among, pooled: true }) },
  ])
  syncSoon()
  return null
}

/** An entry with no amount (a gift, a payment, its confirmation, a deletion request). */
async function addMark(bucketId, mark) {
  await db.money.add({ bucketId, datetime: nowIso(), amount: 0, currency: '', note: '', ...mark })
  syncSoon()
}

/** Gives some of what's `by`'s in the bucket to it: everyone's alike from then on. {alert} if it can't. */
export async function addGift({ bucketId, by, amount, currency, note = '' }) {
  const value = parseAmount(amount)
  if (!(value > 0)) return { alert: t('The amount must be a number above 0.') }
  const c = currencyList(currency)[0]
  if (!c) return { alert: t('Name the currency (ARS, USD…).') }
  await addMark(bucketId, { kind: 'give', by, value, currency: c, note: note.trim(), among: await amongOf(bucketId) })
  return null
}

/** `by` paid `to` (outside the app): it counts once `to` confirms it. {alert} if it can't. */
export async function addPayment({ bucketId, by, to, amount, currency }) {
  const value = typeof amount === 'number' ? amount : parseAmount(amount)
  if (!(value > 0)) return { alert: t('The amount must be a number above 0.') }
  await addMark(bucketId, { kind: 'pay', by, to, value: Math.round(value * 100) / 100, currency })
  return null
}

/** The payee confirms a payment: it counts from then on. */
export const confirmPayment = (payment) => addMark(payment.bucketId, { kind: 'confirm', by: payment.to, of: payment.id, currency: payment.currency })

/** `by` asks for the bucket to be deleted: it is, everywhere, once everyone in it has (moneyShare.js). */
export const askToDelete = (bucketId, by) => addMark(bucketId, { kind: 'delete', by })

/**
 * Cancels an entry (a move: both sides), once confirmed: one nobody else can have seen yet is deleted; else an entry
 * reversing it is added, and both stay in the history. Whether it did.
 */
export async function cancelEntry(entry, question = t('Cancel this entry?')) {
  if (question && !confirm(question)) return false
  const sides = entry.transfer ? (await db.money.toArray()).filter((e) => e.transfer?.id === entry.transfer.id && !e.cancels) : [entry]
  const by = await me()
  for (const e of sides) {
    if (await seen(e)) {
      await db.money.add({
        bucketId: e.bucketId, datetime: nowIso(), currency: e.currency, amount: -e.amount, note: '', by, cancels: e.id,
        ...(e.transfer && { transfer: { id: e.transfer.id, counterpart: e.transfer.counterpart } }),
      })
    } else await db.money.delete(e.id)
    syncSoon()
  }
  return true
}

// --- Categories (of what money goes out on) -----------------------------------------

/**
 * The built-in categories, their item a food (the food database's): food eaten out, and food for home (groceries,
 * homemade). `FOOD`, the one Food from before them, stays only on old entries (and those of a shared bucket): shown,
 * never offered. Others are named by the user; one named "Food (…)" ("Comida (…)") is a Food too, `food:<its kind>`
 * ("food:luxuroid"). Consumptions and foods use the Foods too (`spendCategory`: where a meal was made, or what kind of
 * food it was; a food's the default of its consumptions).
 */
export const FOOD = 'food'
export const FOOD_OUT = 'food:out'
export const FOOD_HOME = 'food:home'
/** Whether a category's item is a food. */
export const isFood = (c) => c === FOOD || (typeof c === 'string' && c.startsWith(`${FOOD}:`))
const CATEGORIES = 'moneyCategories' // config row: the names of those made, synced

/** A category as shown. */
export const categoryName = (c) => (c === FOOD ? t('Food') : c === FOOD_OUT ? t('Food (outside)') : c === FOOD_HOME ? t('Food (homemade)')
  : isFood(c) ? t('Food ({kind})', { kind: c.slice(FOOD.length + 1) }) : c)

/** A consumption's or food's spend category picker: none, outside, homemade, then the Foods made (`made`: their keys). */
export const spendCategoryOptions = (made = []) => [
  { value: '', label: t('None') },
  ...[...new Set([FOOD_OUT, FOOD_HOME, ...made.filter((c) => c !== FOOD && isFood(c))])].map((c) => ({ value: c, label: categoryName(c) })),
]
/** spendCategoryOptions with the Foods made or used (loadCategories). */
export const loadSpendCategoryOptions = async () => spendCategoryOptions(await loadCategories())
/** A stored spend category, or undefined (none, the old Food, or not a Food). */
export const spendCategory = (c) => (c !== FOOD && isFood(c) ? c : undefined)

/**
 * A food's spend category: an own food's default, else the one it was last eaten with (`last`, a consumption), else a
 * reference food's (external.js referenceSpendCategory, which can't be changed, so the last consumption comes first).
 */
export function foodSpendCategory(food, last) {
  const own = food && !food.readOnly ? spendCategory(food.spendCategory) : undefined
  return own ?? spendCategory(last?.spendCategory) ?? spendCategory(food?.spendCategory) ?? ''
}

/**
 * The Food a money entry's food goes under when it was picked before a category: its spend category (its last
 * consumption by anyone), else the Food last used. Only a start: the category can be changed.
 */
export async function moneyFoodCategory(food) {
  let last = null
  if (food) for (const l of await db.logs.filter((x) => x.itemId === food.id).toArray()) if (!(last && last.datetime >= l.datetime)) last = l
  return foodSpendCategory(food, last) || (await loadCategories()).find(isFood)
}

/** An entry's category: a food bought before there were categories is Food's. */
export const categoryOf = (e) => e.category ?? (e.product ? FOOD : null)

/** The categories to pick from: the two Foods, those made, those used (in shared buckets too); the last used first. */
export async function loadCategories() {
  const made = (await db.config.get(CATEGORIES))?.value ?? []
  const last = new Map()
  for (const e of await db.money.toArray()) {
    const c = !e.cancels && categoryOf(e)
    if (c && !(last.get(c) >= e.datetime)) last.set(c, e.datetime)
  }
  const all = [...new Set([FOOD_OUT, FOOD_HOME, ...made, ...last.keys()])].filter((c) => c !== FOOD)
  return all.map((c, i) => ({ c, i, at: last.get(c) ?? '' })).sort((a, b) => b.at.localeCompare(a.at) || a.i - b.i).map((x) => x.c)
}

/**
 * Makes a category named `name`: {category} (an existing one when it's the same name but for case, the Foods' in
 * either language included), or {alert}. "Food (…)" or "Comida (…)" makes a Food: its item a food, and consumptions
 * and foods can take it.
 */
export async function addCategory(name) {
  const n = name.trim().replace(/\s+/g, ' ')
  if (!n) return { alert: t('Name the category.') }
  const same = (x) => x.toLocaleLowerCase() === n.toLocaleLowerCase()
  if (same('Food') || same(t('Food'))) return { alert: t('Pick {out} or {home}.', { out: categoryName(FOOD_OUT), home: categoryName(FOOD_HOME) }) }
  const kind = n.match(/^(?:food|comida)\s*\((.+)\)$/i)?.[1].trim()
  const k = kind?.toLocaleLowerCase()
  if (['out', 'outside', 'afuera'].includes(k)) return { category: FOOD_OUT }
  if (['home', 'homemade', 'casera'].includes(k)) return { category: FOOD_HOME }
  const key = kind ? `${FOOD}:${kind}` : n
  const known = (await loadCategories()).find((c) => same(categoryName(c)) || c.toLocaleLowerCase() === key.toLocaleLowerCase())
  if (known) return { category: known }
  const made = (await db.config.get(CATEGORIES))?.value ?? []
  await db.config.put({ key: CATEGORIES, value: [...made, key] })
  return { category: key }
}

/** What's been bought under a category other than Food: its items and units, the last used first (suggestions). */
export async function categoryItems(category) {
  const entries = (await db.money.toArray()).filter((e) => !e.cancels && categoryOf(e) === category && e.product)
  entries.sort((a, b) => b.datetime.localeCompare(a.datetime))
  const uniq = (xs) => [...new Set(xs.filter(Boolean))]
  return { items: uniq(entries.map((e) => e.product.label)), units: uniq(entries.map((e) => e.product.unit)) }
}

/** "Gym: membership · 1 month": an entry's category, item and quantity, or null. */
export function boughtText(e) {
  const c = categoryOf(e)
  if (!c) return null
  const p = e.product
  const qty = p?.amount ? `${money(p.amount)}${p.unit ? ` ${p.unit}` : ''}` : ''
  return [`${categoryName(c)}${p?.label ? `: ${p.label}` : ''}`, qty].filter(Boolean).join(' · ')
}

/** "Retacería · 2 m": what an entry went on (its item and quantity), or null; the Spending card's details. */
export function whatText(e) {
  const p = e.product
  const qty = p?.amount ? `${money(p.amount)}${p.unit ? ` ${p.unit}` : ''}` : ''
  return [p?.label, qty].filter(Boolean).join(' · ') || null
}

/** "per kg: 20.000 ARS": what something bought cost per unit (a − entry with a quantity). */
export function unitPrice(entry) {
  const p = entry.product
  if (!p?.amount) return null
  return { per: p.unit || t('unit'), price: Math.abs(entry.amount) / p.amount, currency: entry.currency }
}

// --- Whose is what -----------------------------------------------------------------

/** The entries that count: neither cancelled nor cancelling. */
export function live(entries) {
  const cancelled = new Set(entries.filter((e) => e.cancels).map((e) => e.cancels))
  return entries.filter((e) => !e.cancels && !cancelled.has(e.id))
}

/**
 * Per currency, what's each person's in the bucket: { [currency]: Map(person → amount) }, summing to its balance.
 * Put in: the putter's (given to the bucket: split among `among`). Taken out to another bucket: the taker's. Spent:
 * split among `among` (the bucket's people when it was written down). A gift moves its value from the giver's to
 * everyone's alike; a confirmed payment, from the payee's to the payer's.
 */
export function standings(entries, ids) {
  const list = live(entries)
  const confirmed = new Set(list.filter((e) => e.kind === 'confirm').map((e) => e.of))
  const out = {}
  const add = (c, id, v) => {
    out[c] ??= new Map(ids.map((x) => [x, 0]))
    out[c].set(id, (out[c].get(id) ?? 0) + v)
  }
  const split = (c, among, v) => {
    const people = among?.length ? among : ids
    for (const id of people) add(c, id, v / people.length)
  }
  for (const e of list) {
    if (e.kind === 'give') { add(e.currency, e.by, -e.value); split(e.currency, e.among, e.value) }
    else if (e.kind === 'pay') { if (confirmed.has(e.id)) { add(e.currency, e.by, e.value); add(e.currency, e.to, -e.value) } }
    else if (e.kind) continue
    else if (e.amount > 0) (e.pooled ? split(e.currency, e.among, e.amount) : add(e.currency, e.by, e.amount))
    else if (e.transfer) add(e.currency, e.by, e.amount)
    else split(e.currency, e.among, e.amount)
  }
  return out
}

/**
 * Who pays whom to even things up: per currency, the fewest payments (biggest debt to biggest credit first) that
 * leave everyone with as much in the bucket. [{currency, from, to, value}].
 */
export function settlement(standing) {
  const out = []
  for (const [currency, m] of Object.entries(standing)) {
    const fair = [...m.values()].reduce((a, b) => a + b, 0) / m.size
    const owe = [], owed = []
    for (const [id, v] of m) {
      const d = Math.round((v - fair) * 100) / 100
      if (d < 0) owe.push([id, -d])
      else if (d > 0) owed.push([id, d])
    }
    owe.sort((a, b) => b[1] - a[1])
    owed.sort((a, b) => b[1] - a[1])
    while (owe.length && owed.length) {
      const x = Math.min(owe[0][1], owed[0][1])
      if (x >= 0.01) out.push({ currency, from: owe[0][0], to: owed[0][0], value: Math.round(x * 100) / 100 })
      owe[0][1] -= x
      owed[0][1] -= x
      if (owe[0][1] < 0.005) owe.shift()
      if (owed[0][1] < 0.005) owed.shift()
    }
  }
  return out
}

/** Who has asked for the bucket to be deleted (and not taken it back): a Set of people. */
export const deleteAsks = (entries) => new Set(live(entries).filter((e) => e.kind === 'delete').map((e) => e.by))

// --- People ----------------------------------------------------------------------
// Whom a user shares buckets with: their public keys (moneyShare.js), whitelisted by hand. Theirs reach them by link.

/** The link that adds `name` (with `key`) to someone's people. */
export const personLink = (key, name) => `${location.origin}${location.pathname}#/person?key=${key}&name=${encodeURIComponent(name)}`

/** Adds someone to `userId`'s people (or renames them). {alert} if it can't. */
export async function addPerson(userId, key, name) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(key ?? '')) return { alert: t("That isn't a person's key.") }
  if (!name.trim()) return { alert: t('Name them.') }
  const had = await db.people.where('userId').equals(userId).filter((p) => p.key === key).first()
  if (had) await db.people.update(had.id, { name: name.trim() })
  else await db.people.add({ userId, key, name: name.trim() })
  syncSoon()
  return null
}

/** Takes someone off the user's people, once `question` is confirmed (null: none): nothing more is shared with them (buckets already are). */
export async function removePerson(person, question = t('Take {name} off your people? Buckets already shared with them stay shared.', { name: person.name })) {
  if (question && !confirm(question)) return false
  await db.people.delete(person.id)
  return true
}

// --- Budgets: limits on what goes out ------------------------------------------------------------------------------
// A budget: { id, userId, currency, limit, from, to } (days, "YYYY-MM-DD", both included, local time), in the config
// row `moneyBudgets` (synced). What counts: money out of the user's buckets in its currency, between its days: − entries
// (spending), not moves or exchanges, nor cancelled ones; in a bucket of several people, the user's share of it.
// See docs/execution/2026-12-11-money-budgets.md.

const BUDGETS = 'moneyBudgets'
const DAY = 864e5
const localMidnight = (day) => new Date(`${day}T00:00:00`).getTime()

/** The user's budgets, the latest first. */
export async function loadBudgets(userId) {
  const all = (await db.config.get(BUDGETS))?.value ?? []
  return all.filter((b) => b.userId === userId).sort((a, b) => b.from.localeCompare(a.from) || b.to.localeCompare(a.to))
}

/** Saves a budget from its editor (`form` {currency, limit (text), from, to}): {alert} if it can't. */
export async function saveBudget(budget, form) {
  const limit = parseAmount(form.limit)
  const currency = currencyList(form.currency)[0]
  if (!currency) return { alert: t('Name the currency (ARS, USD…).') }
  if (!(limit > 0)) return { alert: t('The limit must be a number above 0.') }
  if (!/^\d{4}-\d\d-\d\d$/.test(form.from ?? '') || !/^\d{4}-\d\d-\d\d$/.test(form.to ?? '')) return { alert: t('Pick the first and the last day.') }
  if (form.to < form.from) return { alert: t('The last day can’t be before the first.') }
  const all = (await db.config.get(BUDGETS))?.value ?? []
  const row = { id: budget.id ?? crypto.randomUUID(), userId: budget.userId, currency, limit, from: form.from, to: form.to }
  await db.config.put({ key: BUDGETS, value: [...all.filter((b) => b.id !== row.id), row] })
  return null
}

/** Deletes a budget, once confirmed: whether it did. */
export async function removeBudget(budget, question = t('Delete this budget?')) {
  if (question && !confirm(question)) return false
  const all = (await db.config.get(BUDGETS))?.value ?? []
  await db.config.put({ key: BUDGETS, value: all.filter((b) => b.id !== budget.id) })
  return true
}

/**
 * What `entry` takes out for `userId`, in its currency: its amount (its share, in a bucket of several); money in with a
 * category pays it back (negative); else 0.
 */
function spentBy(entry, userId) {
  if (entry.transfer || entry.kind || entry.cancels || entry.opening) return 0
  if (entry.amount > 0) return entry.category && !entry.among && !entry.pooled ? -entry.amount : 0
  if (!(entry.amount < 0)) return 0
  if (entry.among?.length) return entry.among.includes(userId) ? -entry.amount / entry.among.length : 0
  return -entry.amount
}

/**
 * A budget at `now` (ms) over the user's buckets' entries (`entries`, all of them): its span (start, end: ms; days:
 * how many; left: whole days to go, today's included), what's been spent (`spent`, `points`: [{x (ms), y (spent up
 * to then)}]), what's left (`pending`), the pace so far (`perDay`, over the days gone, at least one) and where it
 * leads (`projected` at the end; `alive`: within the limit; else `runsOut`, ms), and what's left per day to the end.
 */
export function budgetStatus(budget, entries, userId, now = Date.now()) {
  const start = localMidnight(budget.from)
  const end = localMidnight(budget.to) + DAY
  const cancelled = new Set(entries.filter((e) => e.cancels).map((e) => e.cancels))
  const out = entries
    .filter((e) => e.currency === budget.currency && !cancelled.has(e.id))
    .map((e) => ({ x: Date.parse(e.datetime), v: spentBy(e, userId) }))
    .filter((p) => p.v && p.x >= start && p.x < end && p.x <= now)
    .sort((a, b) => a.x - b.x)
  let y = 0
  const points = out.map((p) => ({ x: p.x, y: (y += p.v) }))
  const spent = y
  const days = Math.round((end - start) / DAY)
  const until = Math.min(Math.max(now, start), end)
  const gone = Math.max(1, (until - start) / DAY)
  const perDay = spent / gone
  const projected = now >= end ? spent : spent + perDay * ((end - until) / DAY)
  const alive = projected <= budget.limit
  const runsOut = !alive && perDay > 0 ? start + (budget.limit / perDay) * DAY : null
  const left = Math.max(0, Math.ceil((end - Math.max(now, start)) / DAY))
  const pending = budget.limit - spent
  return {
    start, end, days, left, spent, points, pending, perDay, projected, alive, runsOut,
    perDayLeft: left ? Math.max(0, pending) / left : 0, running: now >= start && now < end, over: now >= end,
  }
}

/**
 * The user's buckets in the order the homescreen lists them: the most entries in the last 7 days first; those with
 * none, the last used first. `list`: loadBuckets' [{bucket, entries, lastUsed}].
 */
export function byWeeklyUse(list, now = Date.now()) {
  const since = new Date(now - 7 * DAY).toISOString()
  const week = (x) => x.entries.filter((e) => e.amount && !e.cancels && e.datetime >= since).length
  return list.map((x) => ({ ...x, week: week(x) }))
    .sort((a, b) => b.week - a.week || (a.lastUsed < b.lastUsed ? 1 : a.lastUsed > b.lastUsed ? -1 : 0))
}

// --- Rates, spending by category, runway ----------------------------------------------------------------------------
// One currency to see everything in (the user's `moneyView` row: {userId, currency, rates}; ARS by default), each other
// currency at a rate: the one the user set, else the last exchange or move between the two they wrote down (through
// others too: USDC → USD → ARS), USDC and USDT being USD. See docs/execution/2026-12-12-money-runway.md.

const VIEW = 'moneyView'
const PEGGED = [['USDC', 'USD'], ['USDT', 'USD']]

/** The user's view: {currency, rates: {[currency]: base per unit, as set}}. */
export async function loadView(userId) {
  const v = ((await db.config.get(VIEW))?.value ?? []).find((x) => x.userId === userId)
  return { currency: v?.currency ?? 'ARS', rates: v?.rates ?? {} }
}

/** Saves the view from its editor (`form` {currency, rates: {[currency]: text}}; blank: the recorded one). {alert} if it can't. */
export async function saveView(userId, form) {
  const currency = currencyList(form.currency)[0]
  if (!currency) return { alert: t('Name the currency (ARS, USD…).') }
  const rates = {}
  for (const [c, text] of Object.entries(form.rates ?? {})) {
    if (!String(text).trim() || c === currency) continue
    const r = parseAmount(text)
    if (!(r > 0)) return { alert: t('The rate of {currency} must be a number above 0.', { currency: c }) }
    rates[c] = r
  }
  const all = (await db.config.get(VIEW))?.value ?? []
  await db.config.put({ key: VIEW, value: [...all.filter((x) => x.userId !== userId), { userId, currency, rates }] })
  return null
}

/** The last rate written down between each two currencies (exchanges, moves): [{a, b, rate (b per a), at}]. */
export function recordedRates(entries) {
  const cancelled = new Set(entries.filter((e) => e.cancels).map((e) => e.cancels))
  const sides = new Map()
  for (const e of entries) {
    if (!e.transfer || e.cancels || cancelled.has(e.id)) continue
    sides.set(e.transfer.id, [...(sides.get(e.transfer.id) ?? []), e])
  }
  const last = new Map()
  for (const pair of sides.values()) {
    const out = pair.find((e) => e.amount < 0), inn = pair.find((e) => e.amount > 0)
    if (!out || !inn || out.currency === inn.currency) continue
    const k = [out.currency, inn.currency].sort().join('>')
    if (!(last.get(k)?.at > out.datetime)) last.set(k, { a: out.currency, b: inn.currency, rate: inn.amount / -out.amount, at: out.datetime })
  }
  return [...last.values()]
}

/**
 * Rates into `view.currency`: {base, rateOf(currency) (base per unit, or null), rates: [{currency, rate, from: 'set' |
 * 'recorded'}]} for `currencies`. Set rates first; the rest along the recorded ones and the pegs.
 */
export function converter(view, entries, currencies = []) {
  const base = view.currency
  const edges = new Map()
  const edge = (a, b, r) => edges.set(a, [...(edges.get(a) ?? []), [b, r]])
  for (const { a, b, rate } of recordedRates(entries)) { edge(a, b, rate); edge(b, a, 1 / rate) }
  for (const [a, b] of PEGGED) { edge(a, b, 1); edge(b, a, 1) }
  for (const [c, r] of Object.entries(view.rates)) { edge(c, base, r); edge(base, c, 1 / r) }
  // Base per unit of each currency: walking out from the base (a set rate wins over a path).
  const found = new Map([[base, 1]])
  for (const [c, r] of Object.entries(view.rates)) found.set(c, r)
  const queue = [base, ...Object.keys(view.rates)]
  while (queue.length) {
    const c = queue.shift()
    for (const [d, r] of edges.get(c) ?? []) {
      if (found.has(d)) continue
      found.set(d, found.get(c) / r) // 1 d = (1/r) c = found(c)/r base
      queue.push(d)
    }
  }
  const rateOf = (c) => found.get(c) ?? null
  return {
    base, rateOf,
    rates: currencies.filter((c) => c !== base).map((c) => ({ currency: c, rate: rateOf(c), from: view.rates[c] ? 'set' : 'recorded' })),
  }
}

/** The month, the last 30 days, the year, or everything: [from, to) in ms. */
export function periodSpan(period, now = Date.now()) {
  const d = new Date(now)
  if (period === '30d') return [now - 30 * DAY, now + 1]
  if (period === 'year') return [new Date(d.getFullYear(), 0, 1).getTime(), now + 1]
  if (period === 'all') return [0, now + 1]
  return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), now + 1]
}

/**
 * What the user spent per category between `from` and `to` (ms), in the base currency: {total, rows: [{category
 * (null: none), amount, n, entries: [{entry, amount (counted, in the base currency)}] (newest first)}] (the most first), missing: [currencies spent in with no rate]}. As budgets count it: −
 * entries, the user's share in a bucket of several, not moves, opening balances or cancelled ones.
 */
export function spendingByCategory(entries, userId, conv, from, to) {
  const cancelled = new Set(entries.filter((e) => e.cancels).map((e) => e.cancels))
  const by = new Map(), missing = new Set()
  let total = 0
  for (const e of entries) {
    const v = cancelled.has(e.id) ? 0 : spentBy(e, userId)
    const x = Date.parse(e.datetime)
    if (!v || x < from || x >= to) continue
    const r = conv.rateOf(e.currency)
    if (r == null) { missing.add(e.currency); continue }
    const c = categoryOf(e)
    const row = by.get(c) ?? { category: c, amount: 0, n: 0, entries: [] }
    row.amount += v * r
    row.n++
    row.entries.push({ entry: e, amount: v * r })
    by.set(c, row)
    total += v * r
  }
  // A category's entries as the categories: the most first (then the newest); `items`: those of one what merged.
  for (const row of by.values()) {
    row.entries.sort((a, b) => b.amount - a.amount || b.entry.datetime.localeCompare(a.entry.datetime))
    row.items = mergedItems(row.entries)
  }
  return { total, rows: [...by.values()].sort((a, b) => b.amount - a.amount), missing: [...missing] }
}

/**
 * A category's entries ([{entry, amount}]) with the same what merged (the same food, or the same item by name; what's
 * paid back on it counted off; those with no what each alone): [{id (the first's), datetime (the last), what (its
 * text: "Flat White ×2 · 3 u", over the money out: the quantities summed when all in one unit; null: none), note,
 * amount, n (how many went out)}], the most first, then the newest.
 */
export function mergedItems(entries) {
  const by = new Map()
  for (const { entry: e, amount } of entries) {
    const p = e.product
    const key = p?.label ? (p.itemId ? `#${p.itemId}` : p.label.trim().toLocaleLowerCase()) : `=${e.id}`
    const m = by.get(key) ?? { id: e.id, datetime: e.datetime, note: e.note ?? '', amount: 0, list: [] }
    m.amount += amount
    m.list.push(e)
    if (e.datetime > m.datetime) m.datetime = e.datetime
    by.set(key, m)
  }
  return [...by.values()].map(({ list: all, ...m }) => {
    const out = all.filter((e) => e.amount < 0)
    const list = out.length ? out : all
    if (list.length === 1) return { ...m, what: whatText(list[0]), n: out.length }
    const units = new Set(list.map((e) => e.product.unit ?? ''))
    const qty = units.size === 1 && list.every((e) => e.product.amount) ? list.reduce((s, e) => s + e.product.amount, 0) : null
    const unit = [...units][0]
    const what = [`${list[0].product.label} ×${list.length}`, qty ? `${money(qty)}${unit ? ` ${unit}` : ''}` : ''].filter(Boolean).join(' · ')
    return { ...m, what, n: out.length }
  }).sort((a, b) => b.amount - a.amount || b.datetime.localeCompare(a.datetime))
}

/**
 * How long the money lasts: everything the user has in their buckets (their share of one of several; archived ones
 * too) in the base currency, over the pace of their spending in the last 30 days (since their first entry, if later;
 * a day at least). {money, perDay, days (null: no spending), until (ms), since (ms), missing: [currencies held with no
 * rate]}.
 */
export function runway(list, userId, conv, now = Date.now()) {
  let money = 0
  const missing = new Set()
  const entries = list.flatMap((x) => x.entries)
  for (const { bucket, entries: es } of list) {
    const ids = memberIds(bucket)
    const mine = ids.length > 1
      ? Object.fromEntries(Object.entries(standings(es, ids)).map(([c, m]) => [c, m.get(userId) ?? 0]))
      : balances(es)
    for (const [c, v] of Object.entries(mine)) {
      if (Math.abs(v) < 0.005) continue
      const r = conv.rateOf(c)
      if (r == null) missing.add(c)
      else money += v * r
    }
  }
  const first = entries.filter((e) => !e.opening && !e.kind && e.amount).reduce((m, e) => Math.min(m, Date.parse(e.datetime)), now)
  const since = Math.max(now - 30 * DAY, first)
  const spent = spendingByCategory(entries, userId, conv, since, now + 1)
  for (const c of spent.missing) missing.add(c)
  const perDay = spent.total / Math.max(1, (now - since) / DAY)
  const days = perDay > 0 ? Math.max(0, money) / perDay : null
  return { money, perDay, days, until: days == null ? null : now + days * DAY, since, missing: [...missing] }
}
