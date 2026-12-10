import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getCurrentUser, itemLabel } from '../db'
import { loadContext } from '../calc'
import {
  addCategory, addEntry, addGift, addPayment, addPerson, addTransfer, askToDelete, boughtText, bucketForm, cancelEntry,
  categoryItems, categoryName, confirmPayment, deleteAsks, FOOD, live, loadBucket, loadBuckets, loadCategories, memberIds,
  money, parseAmount, typedNumber, removeBucket, removePerson, saveBucket, setArchived, settlement, shownBalances,
  signedMoney, standings, unitPrice,
} from '../money'
import { isShared, myPersonLink, syncShared, waiting } from '../moneyShare'
import { hasLock, isOpen, onLockChange, rightPassword, setLock, unlock } from '../moneyLock'
import { toLocalInput } from '../time'
import { DateTimeInput, Field, ItemPicker, Screen, Select, enterSaves, go, replace } from '../components'
import { Qr } from './Backup'
import { t } from '../i18n'

// The money tracker's screens (money.js, moneyShare.js): the homescreen's buckets, + / − and moving money (sheets), a
// bucket's history, whose is what and who owes whom (and its editor: sharing, archiving, deleting), and the people the
// user shares buckets with.

const SYNC_EVERY = 20000

/** Shared buckets synced now and every 20 s while `on`. */
function useSharedSync(on = true) {
  useEffect(() => {
    if (!on) return
    syncShared()
    const timer = setInterval(syncShared, SYNC_EVERY)
    return () => clearInterval(timer)
  }, [on])
}

/**
 * Money's screens behind the user's password (moneyLock.js): `children` once it's given, else a password box. `screen`:
 * for a route of its own (a bucket, People), so the box gets a screen with a back button.
 */
export function MoneyGate({ screen = false, children }) {
  const user = useLiveQuery(getCurrentUser)
  const [, bump] = useState(0)
  useEffect(() => onLockChange(() => bump((n) => n + 1)), [])
  if (!user) return null
  if (isOpen(user)) return children
  const box = <LockBox user={user} />
  return screen ? <Screen title={t('Money')}>{box}</Screen> : box
}

function LockBox({ user }) {
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState(false)
  const submit = (e) => {
    e.preventDefault()
    if (!unlock(user, password)) setWrong(true)
  }
  return (
    <form className="money-lock" onSubmit={submit}>
      <p>{t('Money is locked.')}</p>
      <input type="password" value={password} autoFocus autoComplete="current-password" placeholder={t('Password')} aria-label={t('Password')}
        onChange={(e) => { setPassword(e.target.value); setWrong(false) }} />
      {wrong && <p className="small warn-text" role="alert">{t('Wrong password.')}</p>}
      <button type="submit">{t('Unlock')}</button>
    </form>
  )
}

/**
 * Before Export or Import (Home.jsx DataMenu): the password of each user in `users` (those whose Money is locked), as
 * the files hold everyone's money; `named`: each box says whose (the app has several users). All right: `onDone`, in the tap itself (Import opens the file picker from it).
 */
export function DataLockSheet({ users, named, onDone, onClose }) {
  const [given, setGiven] = useState({})
  const [wrong, setWrong] = useState(null)
  function submit() {
    const bad = users.find((u) => !rightPassword(u, given[u.id] ?? ''))
    if (bad) return setWrong(bad.id)
    onDone()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(submit)}>
        <h2>{t('Money is locked.')}</h2>
        <p className="small muted">{t('Export and Import have the money in them: its password first.')}</p>
        {users.map((u, i) => (
          <Field key={u.id} label={named ? t('{name}’s password', { name: u.name }) : t('Password')}>
            <input type="password" value={given[u.id] ?? ''} autoFocus={i === 0} autoComplete="current-password"
              onChange={(e) => { setGiven({ ...given, [u.id]: e.target.value }); setWrong(null) }} />
            {wrong === u.id && <p className="small warn-text" role="alert">{t('Wrong password.')}</p>}
          </Field>
        ))}
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={submit}>{t('Unlock')}</button>
        </div>
      </div>
    </div>
  )
}

/** Sets, changes or removes the password Money asks for (both boxes empty: removed). */
function PasswordSheet({ user, onClose }) {
  const [form, setForm] = useState({ password: '', again: '' })
  const had = hasLock(user)
  async function save() {
    if (form.password !== form.again) return alert(t('The two passwords differ.'))
    if (form.password || had) await setLock(user, form.password)
    onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{had ? t('Change the password') : t('Set a password')}</h2>
        <p className="small muted">
          {t('Money asks for it before it shows, each time: after another tracker, or the app was in the background.')}
          {had && ` ${t('Leave both empty to remove it.')}`}
        </p>
        <Field label={t('Password')}>
          <input type="password" value={form.password} autoFocus autoComplete="new-password" onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <Field label={t('Again')}>
          <input type="password" value={form.again} autoComplete="new-password" onChange={(e) => setForm({ ...form, again: e.target.value })} />
        </Field>
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

/** The homescreen: the user's buckets, the last used first; each its balances. */
export function BucketList() {
  const data = useLiveQuery(async () => {
    const user = await getCurrentUser()
    return { user, list: await loadBuckets(user.id), archived: await loadBuckets(user.id, { archived: true }) }
  })
  const [editing, setEditing] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [password, setPassword] = useState(false)
  useSharedSync()
  if (!data) return null
  const card = ({ bucket, entries }) => (
    <button key={bucket.id} className="bucket-card" onClick={() => go(`/bucket/${bucket.id}`)}>
      <span className="bucket-name">{bucket.name || '…'}{isShared(bucket) && <span className="tag">{t('shared')}</span>}</span>
      <span className="bucket-balances">
        {shownBalances(bucket, entries).map(([c, v]) => <span key={c} className={signClass(v)}><b>{money(v)}</b> {c}</span>)}
      </span>
    </button>
  )
  return (
    <div className="money-home">
      {data.list.map(card)}
      <ul className="list">
        <li className="add" onClick={() => setEditing(true)}>{t('+ add bucket')}</li>
        <li className="link" onClick={() => go('/people')}>{t('People you share with')}</li>
        <li className="link" onClick={() => setPassword(true)}>{hasLock(data.user) ? t('Change the password') : t('Set a password')}</li>
        {data.archived.length > 0 && (
          <li className="link" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? '▾' : '▸'} {t('Archived ({n})', { n: data.archived.length })}
          </li>
        )}
      </ul>
      {showArchived && data.archived.map(card)}
      {editing && <BucketEditor bucket={null} user={data.user} onClose={() => setEditing(false)} />}
      {password && <PasswordSheet user={data.user} onClose={() => setPassword(false)} />}
    </div>
  )
}

/** The user's buckets for a picker, the last used first: [{bucket, entries}]. */
const useBuckets = () => useLiveQuery(async () => loadBuckets((await getCurrentUser()).id))

/** The currencies a bucket shows, then every other known: for a currency box's suggestions. */
function useCurrencies() {
  return useLiveQuery(async () => {
    const known = new Set((await db.buckets.toArray()).flatMap((b) => b.currencies ?? []))
    for (const e of await db.money.toArray()) known.add(e.currency)
    return [...known]
  }) ?? []
}

function CurrencyInput({ value, onChange, id }) {
  const known = useCurrencies()
  return (
    <>
      <input className="currency" value={value} list={id} placeholder="ARS" aria-label={t('Currency')} autoCapitalize="characters"
        onChange={(e) => onChange(e.target.value.toUpperCase())} />
      <datalist id={id}>{known.map((c) => <option key={c} value={c} />)}</datalist>
    </>
  )
}

function BucketSelect({ buckets, value, onChange, label }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {buckets.map(({ bucket }) => <option key={bucket.id} value={bucket.id}>{bucket.name}</option>)}
    </select>
  )
}

const now = () => toLocalInput(new Date())

/** A balance's colour class: green above zero, red below (a rounding speck is zero). */
export const signClass = (v) => (v >= 0.005 ? 'pos' : v <= -0.005 ? 'neg' : '')

/** Whether the bucket `id` (of `buckets`) is more than one person's. */
const severalIn = (buckets, id) => memberIds(buckets.find((x) => x.bucket.id === id)?.bucket ?? {}).length > 1

/** Money put into a bucket of several people: still the putter's, or given to the bucket (everyone's alike). */
function PooledSwitch({ value, onChange }) {
  return (
    <label className="switch-row">
      <input type="checkbox" role="switch" className="switch" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{t('Give it to the bucket')}<small className="muted"> · {t('everyone’s alike, not yours')}</small></span>
    </label>
  )
}

const NEW_CATEGORY = '\u0000new' // the category dropdown's "+ new category…"

/**
 * What money went out on: a category (Food, those made, "+ new category…" to make one) and, under it, the item with how
 * much of it: Food's a food from the database (its unit g by default), another's free text with what it had before as
 * suggestions, and a unit that may stay empty ("1 month", "2").
 */
function BoughtFields({ ctx, category, product, onChange }) {
  const categories = useLiveQuery(loadCategories)
  const past = useLiveQuery(() => (category && category !== FOOD ? categoryItems(category) : null), [category])
  const [naming, setNaming] = useState(null) // the new category's name, while it's typed
  if (!categories) return null
  const setProduct = (p) => onChange({ product: { itemId: null, label: '', amount: '', unit: category === FOOD ? 'g' : '', ...product, ...p } })
  const pick = (c) => (c === NEW_CATEGORY ? setNaming('') : onChange({ category: c, product: null }))
  async function make() {
    const r = await addCategory(naming)
    if (r.alert) return alert(r.alert)
    setNaming(null)
    onChange({ category: r.category, product: null })
  }
  const options = [
    { value: '', label: t('None') },
    ...categories.map((c) => ({ value: c, label: categoryName(c) })),
    { value: NEW_CATEGORY, label: t('+ new category…') },
  ]
  const shown = category === FOOD ? !!product?.label : !!category
  return (
    <>
      <Field label={t('Category')}>
        {naming === null
          ? <Select value={category ?? ''} options={options} onChange={pick} aria-label={t('Category')} />
          : (
            <div className="row money-amount" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); make() } }}>
              <input value={naming} autoFocus placeholder={t('Gym, rent…')} aria-label={t('New category')} onChange={(e) => setNaming(e.target.value)} />
              <button onClick={make}>{t('Add')}</button>
              <button className="secondary" onClick={() => setNaming(null)}>{t('Cancel')}</button>
            </div>
          )}
      </Field>
      {category && (
        <Field label={category === FOOD ? t('Food bought (optional)') : t('Item (optional)')}>
          {category === FOOD
            ? ctx && <ItemPicker ctx={ctx} value={product?.itemId ?? null} onChange={(id) => setProduct({ itemId: id, label: itemLabel(ctx.items.get(id)) })} />
            : (
              <>
                <input value={product?.label ?? ''} list="money-items" placeholder={t('What, in {category}…', { category })} aria-label={t('Item bought')}
                  onChange={(e) => setProduct({ label: e.target.value })} />
                <datalist id="money-items">{past?.items.map((x) => <option key={x} value={x} />)}</datalist>
              </>
            )}
          {shown && (
            <div className="row money-amount">
              <input inputMode="decimal" value={product?.amount ?? ''} placeholder={t('quantity')} aria-label={t('Quantity bought')}
                onChange={(e) => setProduct({ amount: e.target.value })} />
              <input className="unit-box" value={product?.unit ?? (category === FOOD ? 'g' : '')} list={category === FOOD ? undefined : 'money-units'}
                placeholder={t('unit')} aria-label={t('unit')}
                onChange={(e) => setProduct({ unit: e.target.value })} />
              {category !== FOOD && <datalist id="money-units">{past?.units.map((x) => <option key={x} value={x} />)}</datalist>}
              {category === FOOD && <button className="secondary" onClick={() => onChange({ product: null })}>{t('Unlink')}</button>}
            </div>
          )}
        </Field>
      )}
    </>
  )
}

/** + / −: money in or out of a bucket; out, maybe what on (a category, an item, how much of it). */
export function EntrySheet({ onClose, bucketId, sign = -1 }) {
  const buckets = useBuckets()
  const ctx = useLiveQuery(loadContext)
  const [form, setForm] = useState(null)
  useEffect(() => {
    if (form || !buckets) return
    const b = buckets.find((x) => x.bucket.id === bucketId) ?? buckets[0]
    setForm({ bucketId: b?.bucket.id ?? '', sign, amount: '', currency: b?.bucket.currencies?.[0] ?? '', datetime: now(), note: '', category: '', product: null })
  }, [buckets])
  if (!buckets || !form) return null
  if (!buckets.length) return <NoBuckets onClose={onClose} />
  const set = (p) => setForm((f) => ({ ...f, ...p }))
  const pickBucket = (id) => {
    const b = buckets.find((x) => x.bucket.id === id)?.bucket
    set({ bucketId: id, ...(b?.currencies?.length && !b.currencies.includes(form.currency) && { currency: b.currencies[0] }) })
  }
  async function save() {
    const problem = await addEntry(form)
    if (problem) return alert(problem.alert)
    onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{form.sign > 0 ? t('Money in') : t('Money out')}</h2>
        <div className="row sign-toggle" role="radiogroup" aria-label={t('In or out')}>
          <button role="radio" aria-checked={form.sign > 0} className={form.sign > 0 ? 'on in' : 'secondary'} onClick={() => set({ sign: 1 })}>+ {t('in')}</button>
          <button role="radio" aria-checked={form.sign < 0} className={form.sign < 0 ? 'on out' : 'secondary'} onClick={() => set({ sign: -1 })}>− {t('out')}</button>
        </div>
        <Field label={t('Bucket')}><BucketSelect buckets={buckets} value={form.bucketId} onChange={pickBucket} label={t('Bucket')} /></Field>
        <Field label={t('Amount')}>
          <div className="row money-amount">
            <input inputMode="decimal" value={form.amount} autoFocus aria-label={t('Amount')} onChange={(e) => set({ amount: e.target.value })} />
            <CurrencyInput id="entry-currencies" value={form.currency} onChange={(currency) => set({ currency })} />
          </div>
        </Field>
        <Field label={t('Date and time')}><DateTimeInput value={form.datetime} onChange={(datetime) => set({ datetime })} /></Field>
        <Field label={t('Note')}><input value={form.note} placeholder={t('What for…')} onChange={(e) => set({ note: e.target.value })} /></Field>
        {form.sign > 0 && severalIn(buckets, form.bucketId) && <PooledSwitch value={!!form.pooled} onChange={(pooled) => set({ pooled })} />}
        {form.sign < 0 && <BoughtFields ctx={ctx} category={form.category} product={form.product} onChange={set} />}
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

function NoBuckets({ onClose }) {
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <p>{t('Add a bucket first: + add bucket, on the homescreen.')}</p>
        <div className="row actions"><button onClick={onClose}>{t('OK')}</button></div>
      </div>
    </div>
  )
}

/**
 * The amount a move puts in: the same when the currency is; else what was typed, or from a price: "1 A = p B" (A the
 * currency the price is of: in or out).
 */
export function receivedAmount(form) {
  const out = parseAmount(form.outAmount)
  if (form.outCurrency === form.inCurrency) return out
  if (form.mode === 'amount') return parseAmount(form.inAmount)
  const p = parseAmount(form.price)
  return form.priceOf === 'in' ? out / p : out * p
}

/** The move form with its price the other way round ("1 USD = 1200 ARS" -> "1 ARS = 0.000833333 USD"). */
export function swappedPrice(form) {
  const p = parseAmount(form.price)
  return { priceOf: form.priceOf === 'in' ? 'out' : 'in', price: p > 0 ? typedNumber(1 / p) : form.price }
}

/** Moving money from one bucket to another, maybe changing currency: both amounts, or one and a price. */
export function TransferSheet({ onClose }) {
  const buckets = useBuckets()
  const [form, setForm] = useState(null)
  useEffect(() => {
    if (form || !buckets) return
    const [a, b] = [buckets[0]?.bucket, buckets[1]?.bucket ?? buckets[0]?.bucket]
    setForm({
      from: a?.id ?? '', to: b?.id ?? '', outAmount: '', outCurrency: a?.currencies?.[0] ?? '', inCurrency: a?.currencies?.[0] ?? '',
      mode: 'price', inAmount: '', price: '', priceOf: 'in', datetime: now(), note: '',
    })
  }, [buckets])
  if (!buckets || !form) return null
  if (!buckets.length) return <NoBuckets onClose={onClose} />
  const set = (p) => setForm((f) => ({ ...f, ...p }))
  const exchange = form.outCurrency && form.inCurrency && form.outCurrency !== form.inCurrency
  const received = receivedAmount(form)
  const [unitOf, otherOf] = form.priceOf === 'in' ? [form.inCurrency, form.outCurrency] : [form.outCurrency, form.inCurrency]
  async function save() {
    const problem = await addTransfer({ ...form, inAmount: Number.isFinite(received) ? String(received) : '' })
    if (problem) return alert(problem.alert)
    onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{t('Move money')}</h2>
        <Field label={t('From')}>
          <BucketSelect buckets={buckets} value={form.from} onChange={(from) => set({ from })} label={t('From')} />
          <div className="row money-amount">
            <input inputMode="decimal" value={form.outAmount} autoFocus aria-label={t('Amount out')} onChange={(e) => set({ outAmount: e.target.value })} />
            <CurrencyInput id="out-currencies" value={form.outCurrency} onChange={(c) => set({ outCurrency: c, ...(form.inCurrency === form.outCurrency && { inCurrency: c }) })} />
          </div>
        </Field>
        <Field label={t('To')}>
          <BucketSelect buckets={buckets} value={form.to} onChange={(to) => set({ to })} label={t('To')} />
          <div className="row money-amount">
            {exchange && form.mode === 'amount'
              ? <input inputMode="decimal" value={form.inAmount} aria-label={t('Amount in')} onChange={(e) => set({ inAmount: e.target.value })} />
              : <output className="money-received" aria-label={t('Amount in')}>{Number.isFinite(received) && received > 0 ? money(received) : '–'}</output>}
            <CurrencyInput id="in-currencies" value={form.inCurrency} onChange={(inCurrency) => set({ inCurrency })} />
          </div>
        </Field>
        {exchange && (
          <>
            <div className="row sign-toggle" role="radiogroup" aria-label={t('Exchange by')}>
              <button role="radio" aria-checked={form.mode === 'price'} className={form.mode === 'price' ? 'on' : 'secondary'} onClick={() => set({ mode: 'price' })}>{t('Price')}</button>
              <button role="radio" aria-checked={form.mode === 'amount'} className={form.mode === 'amount' ? 'on' : 'secondary'} onClick={() => set({ mode: 'amount' })}>{t('Both amounts')}</button>
            </div>
            {form.mode === 'price' && (
              <div className="row money-price">
                <span className="nowrap">1 {unitOf} =</span>
                <input inputMode="decimal" value={form.price} aria-label={t('Price')} onChange={(e) => set({ price: e.target.value })} />
                <span>{otherOf}</span>
                <button className="icon" aria-label={t('Swap the price')} title={t('Swap the price')}
                  onClick={() => set(swappedPrice(form))}>⇄</button>
              </div>
            )}
          </>
        )}
        <Field label={t('Date and time')}><DateTimeInput value={form.datetime} onChange={(datetime) => set({ datetime })} /></Field>
        <Field label={t('Note')}><input value={form.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        {severalIn(buckets, form.to) && <PooledSwitch value={!!form.pooled} onChange={(pooled) => set({ pooled })} />}
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

// --- A bucket's screen ---------------------------------------------------------------

const when = (iso) => toLocalInput(new Date(iso)).replace('T', ' ')

const EditIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="chevron"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
)

/** Payments not confirmed yet (nor taken back). */
export const pendingPayments = (entries) => {
  const list = live(entries)
  const confirmed = new Set(list.filter((e) => e.kind === 'confirm').map((e) => e.of))
  return list.filter((e) => e.kind === 'pay' && !confirmed.has(e.id))
}

export function Bucket({ id }) {
  const data = useLiveQuery(async () => {
    const d = await loadBucket(id)
    return d && { ...d, user: await getCurrentUser(), waiting: await waiting(d.bucket) }
  }, [id])
  const [editing, setEditing] = useState(false)
  const [sheet, setSheet] = useState(null) // 'in' | 'out' | 'gift'
  const [settling, setSettling] = useState(false)
  const [syncError, setSyncError] = useState(null)
  const shared = isShared(data?.bucket)
  useEffect(() => {
    if (!shared) return
    const run = () => syncShared().then((errors) => setSyncError(errors.join(' · ') || null), (e) => setSyncError(t(e.message)))
    run()
    const timer = setInterval(run, SYNC_EVERY)
    return () => clearInterval(timer)
  }, [shared, id])
  if (data === null) return <Screen title={t('Bucket')}><p className="muted">{t('No such bucket here.')}</p></Screen>
  if (!data) return null
  const { bucket, entries, history, members, user } = data
  const name = (pid) => members.find((m) => m.id === pid)?.name ?? t('someone')
  const several = members.length > 1
  const standing = several ? standings(entries, members.map((m) => m.id)) : {}
  const asks = deleteAsks(entries)
  const pending = pendingPayments(entries)
  return (
    <Screen title={bucket.name} subtitle={[members.map((m) => m.name).join(', '), bucket.archived && t('archived')].filter(Boolean).join(' · ')}
      right={<button className="icon" onClick={() => setEditing(true)} aria-label={t('Edit bucket')} title={t('Edit bucket')}><EditIcon /></button>}>
      <div className="bucket-top">
        {shownBalances(bucket, entries).map(([c, v]) => <p key={c} className={`bucket-total ${signClass(v)}`}><b>{money(v)}</b> {c}</p>)}
        {several && (
          <div className="bucket-people small" aria-label={t('Whose it is')}>
            {members.map((m) => {
              const own = Object.entries(standing).map(([c, mm]) => [c, mm.get(m.id) ?? 0]).filter(([, v]) => Math.abs(v) >= 0.005)
              return (
                <span key={m.id}><b>{m.name}</b>{' '}
                  {own.length ? own.map(([c, v], i) => <span key={c} className={signClass(v)}>{i > 0 && ', '}{money(v)} {c}</span>) : '0'}
                </span>
              )
            })}
          </div>
        )}
        {data.waiting && <p className="small muted">{t('Waiting for everyone in it to open Money once: the bucket syncs after.')}</p>}
        {asks.size > 0 && <p className="small warn-text">{t('Asked to delete it: {names}. It goes once everyone has.', { names: [...asks].map(name).join(', ') })}</p>}
        {syncError && <p className="small warn-text">{t('Sync failed: {error}', { error: syncError })}</p>}
      </div>
      {several && (
        <div className="row bucket-actions">
          <button className={settling ? 'on' : 'secondary'} aria-expanded={settling} onClick={() => setSettling(!settling)}>{t('Who owes whom')}</button>
          <button className="secondary" onClick={() => setSheet('gift')}>{t('Give to the bucket')}</button>
        </div>
      )}
      {several && (settling || pending.length > 0) && (
        <Settle settle={settling ? settlement(standing) : []} pending={pending} bucketId={bucket.id} me={user.id} name={name} />
      )}
      <ul className="list in-out">
        <li className="add" onClick={() => setSheet('in')}>+ {t('in')}</li>
        <li className="add" onClick={() => setSheet('out')}>− {t('out')}</li>
      </ul>
      <ol className="money-history">
        {history.map((e) => <HistoryRow key={e.id} e={e} history={history} name={name} />)}
        {!history.length && <li className="muted">{t('Nothing in or out yet.')}</li>}
      </ol>
      {editing && <BucketEditor bucket={bucket} user={user} asked={asks.has(user.id)} onClose={() => setEditing(false)} />}
      {(sheet === 'in' || sheet === 'out') && <EntrySheet bucketId={bucket.id} sign={sheet === 'in' ? 1 : -1} onClose={() => setSheet(null)} />}
      {sheet === 'gift' && <GiftSheet bucket={bucket} by={user.id} onClose={() => setSheet(null)} />}
    </Screen>
  )
}

/**
 * Who owes whom: the payments that would even things up (the payer, if it's the user, says they paid it), and the
 * payments waiting for their payee to confirm them.
 */
function Settle({ settle, pending, bucketId, me, name }) {
  return (
    <div className="settle">
      {settle.map((p) => (
        <div key={`${p.currency} ${p.from} ${p.to}`} className="settle-row">
          <span>{t('{from} pays {to}', { from: name(p.from), to: name(p.to) })} <b>{money(p.value)} {p.currency}</b></span>
          {p.from === me && (
            <button className="secondary" onClick={() => {
              if (confirm(t('Did you pay {to} {amount}? It counts once they confirm it.', { to: name(p.to), amount: `${money(p.value)} ${p.currency}` }))) addPayment({ bucketId, by: me, to: p.to, amount: p.value, currency: p.currency })
            }}>{t('I paid it')}</button>
          )}
        </div>
      ))}
      {settle.length === 0 && pending.length === 0 && <p className="muted small">{t('Everyone’s even.')}</p>}
      {pending.map((e) => (
        <div key={e.id} className="settle-row">
          <span>{t('{from} paid {to}', { from: name(e.by), to: name(e.to) })} <b>{money(e.value)} {e.currency}</b>
            {e.to !== me && <small className="muted"> · {t('waiting for {name} to confirm', { name: name(e.to) })}</small>}</span>
          {e.to === me && <button onClick={() => confirmPayment(e)}>{t('Confirm')}</button>}
        </div>
      ))}
    </div>
  )
}

/**
 * A history entry as shown: {delta: {text, cls (pos | neg | '')}, what, price, meta (when · who · cancelled),
 * cancelled, cancelling, canCancel}. `name`: a person's name by id.
 */
export function historyLine(e, history, name) {
  const cancelled = !!e.cancelledBy
  const target = e.cancels && history.find((x) => x.id === e.cancels)
  const price = unitPrice(e)
  // Both sides of a move in this history: an exchange within the bucket.
  const exchange = e.transfer && !e.cancels && history.some((x) => x.id !== e.id && !x.cancels && x.transfer?.id === e.transfer.id)
  const describe = (x) => (x.kind ? markText(x, name) : `${signedMoney(x.amount, x.currency)} ${when(x.datetime)}`)
  const what = e.cancels ? t('Cancels {what}', { what: target ? describe(target) : t('an entry') }) : e.kind ? markText(e, name) : [
    exchange ? t('exchange') : e.transfer && (e.amount < 0 ? t('to {name}', { name: e.transfer.counterpart ?? t('another bucket') }) : t('from {name}', { name: e.transfer.counterpart ?? t('another bucket') })),
    boughtText(e),
    e.pooled && t('given to the bucket'),
    e.note,
  ].filter(Boolean).join(' · ')
  const delta = e.kind ? { text: e.value ? `${money(e.value)} ${e.currency}` : '·', cls: '' }
    : e.cancels && target?.kind ? { text: '·', cls: '' }
      : { text: signedMoney(e.amount, e.currency), cls: e.amount < 0 ? 'neg' : 'pos' }
  return {
    delta, what, price: price && `${money(price.price)} ${price.currency}/${price.per}`,
    meta: `${when(e.datetime)}${e.by ? ` · ${name(e.by)}` : ''}${cancelled ? ` · ${t('cancelled')}` : ''}`,
    cancelled, cancelling: !!e.cancels, canCancel: !e.cancels && !cancelled,
  }
}

function HistoryRow({ e, history, name }) {
  const l = historyLine(e, history, name)
  return (
    <li className={`money-entry${l.cancelled ? ' cancelled' : ''}${l.cancelling ? ' cancelling' : ''}`}>
      <div className="money-entry-main">
        <span className={`money-delta ${l.delta.cls}`}>{l.delta.text}</span>
        <span className="money-what">
          {l.what}
          {l.price && <small className="muted"> · {l.price}</small>}
        </span>
        {l.canCancel && (
          <button className="icon trash" aria-label={t('Cancel this entry')} title={t('Cancel this entry')} onClick={() => cancelEntry(e)}>✕</button>
        )}
      </div>
      <span className="muted small">{l.meta}</span>
    </li>
  )
}

/** What an entry with no amount says: a gift, a payment (and whether it's confirmed), a confirmation, a deletion request. */
export function markText(e, name) {
  if (e.kind === 'give') return [t('{name} gave it to the bucket', { name: name(e.by) }), e.note].filter(Boolean).join(' · ')
  if (e.kind === 'pay') return `${t('{from} paid {to}', { from: name(e.by), to: name(e.to) })}${e.confirmedBy ? '' : ` · ${t('not confirmed yet')}`}`
  if (e.kind === 'confirm') return t('{name} confirmed the payment', { name: name(e.by) })
  if (e.kind === 'delete') return t('{name} asked to delete the bucket', { name: name(e.by) })
  return ''
}

/** Giving some of what's one's own in the bucket to it: everyone's alike from then on. */
function GiftSheet({ bucket, by, onClose }) {
  const [form, setForm] = useState({ amount: '', currency: bucket.currencies?.[0] ?? '', note: '' })
  const set = (p) => setForm((f) => ({ ...f, ...p }))
  async function save() {
    const problem = await addGift({ bucketId: bucket.id, by, ...form })
    if (problem) return alert(problem.alert)
    onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{t('Give to the bucket')}</h2>
        <p className="small muted">{t('Some of what’s yours in it becomes everyone’s alike.')}</p>
        <Field label={t('Amount')}>
          <div className="row money-amount">
            <input inputMode="decimal" value={form.amount} autoFocus aria-label={t('Amount')} onChange={(e) => set({ amount: e.target.value })} />
            <CurrencyInput id="gift-currencies" value={form.currency} onChange={(currency) => set({ currency })} />
          </div>
        </Field>
        <Field label={t('Note')}><input value={form.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

/**
 * A bucket's name, currencies, owners; whom of the user's people it's shared with (nobody leaves once in); archiving;
 * deleting (shared: asking to, it goes once everyone has).
 */
function BucketEditor({ bucket, user, asked, onClose }) {
  const users = useLiveQuery(() => db.users.toArray())
  const people = useLiveQuery(() => (user ? db.people.where('userId').equals(user.id).toArray() : []), [user?.id])
  const [form, setForm] = useState(() => bucketForm(bucket, user?.id))
  const [saving, setSaving] = useState(false)
  const set = (p) => setForm((f) => ({ ...f, ...p }))
  const toggleOwner = (id) => set({ owners: form.owners.includes(id) ? form.owners.filter((x) => x !== id) : [...form.owners, id] })
  const inAlready = new Set((bucket?.shared?.members ?? []).filter((m) => !m.userId).map((m) => m.key))
  const toggleShare = (key) => set({ sharedWith: form.sharedWith.includes(key) ? form.sharedWith.filter((x) => x !== key) : [...form.sharedWith, key] })
  const shared = isShared(bucket)
  async function save() {
    setSaving(true)
    try {
      const r = await saveBucket(bucket, form)
      if (r.alert) return alert(r.alert)
      onClose()
    } finally {
      setSaving(false)
    }
  }
  async function remove() {
    if (shared) {
      if (confirm(t('Ask to delete “{name}”? It goes, for everyone, once everyone in it has asked too.', { name: bucket.name }))) {
        await askToDelete(bucket.id, user.id)
        onClose()
      }
    } else if (await removeBucket(bucket)) { onClose(); replace('/') }
  }
  const others = (bucket?.shared?.members ?? []).filter((m) => !m.userId && !people?.some((p) => p.key === m.key))
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{bucket ? t('Edit bucket') : t('New bucket')}</h2>
        <Field label={t('Name')}><input value={form.name} autoFocus={!bucket} placeholder={t('Wallet, savings, with Ana…')} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={t('Currencies')}><input value={form.currencies} placeholder="ARS, USD" autoCapitalize="characters" onChange={(e) => set({ currencies: e.target.value })} /></Field>
        {users && users.length > 1 && (
          <Field label={t('Owners')}>
            <ul className="switch-list">
              {users.map((u) => (
                <li key={u.id}><label><input type="checkbox" role="switch" className="switch" checked={form.owners.includes(u.id)} onChange={() => toggleOwner(u.id)} /> {u.name}</label></li>
              ))}
            </ul>
          </Field>
        )}
        <Field label={t('Shared with')}>
          <ul className="switch-list">
            {(people ?? []).map((p) => (
              <li key={p.id}><label>
                <input type="checkbox" role="switch" className="switch" disabled={inAlready.has(p.key)}
                  checked={form.sharedWith.includes(p.key)} onChange={() => toggleShare(p.key)} /> {p.name}
              </label></li>
            ))}
            {others.map((m) => <li key={m.key}><label><input type="checkbox" role="switch" className="switch" disabled checked /> {m.name || t('someone')}</label></li>)}
          </ul>
          <p className="small muted">
            {people?.length ? t('Each sees and adds to this bucket only. Once in, they stay.') : t('Nobody to share with yet:')}{' '}
            <a href="#/people" onClick={onClose}>{t('People you share with')}</a>
          </p>
        </Field>
        {bucket && (
          <div className="row bucket-manage">
            <button className="secondary" onClick={() => { setArchived(bucket.id, !bucket.archived); onClose() }}>{bucket.archived ? t('Unarchive') : t('Archive')}</button>
            <button className="danger" disabled={asked} onClick={remove}>{shared ? (asked ? t('Asked to delete') : t('Ask to delete')) : t('Delete')}</button>
          </div>
        )}
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button disabled={saving} onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

// --- People ------------------------------------------------------------------------

/** A person from what's pasted (their link, or their key) and a name typed (else the link's): {key, name}. */
export function personFrom(text, typed = '') {
  const m = text.trim().match(/[?&]key=([A-Za-z0-9_-]{43})(?:&name=([^&]*))?/)
  if (!m) return { key: text.trim(), name: typed }
  return { key: m[1], name: typed.trim() || (m[2] ? decodeURIComponent(m[2]) : '') }
}

/** Whom the user shares buckets with (their keys, added by hand), and the user's own key for others to add. */
export function People() {
  const user = useLiveQuery(getCurrentUser)
  const people = useLiveQuery(() => (user ? db.people.where('userId').equals(user.id).sortBy('name') : []), [user?.id])
  const [mine, setMine] = useState(undefined)
  const [form, setForm] = useState({ link: '', name: '' })
  useEffect(() => {
    if (user) myPersonLink(user).then(setMine)
  }, [user?.id, user?.name])
  useSharedSync(!!people?.length)
  if (!user || !people) return null
  async function add() {
    const { key, name } = personFrom(form.link, form.name)
    const problem = await addPerson(user.id, key, name)
    if (problem) return alert(problem.alert)
    setForm({ link: '', name: '' })
  }
  return (
    <Screen title={t('People you share with')} subtitle={user.name}>
      <ul className="list people-list">
        {people.map((p) => (
          <li key={p.id} className="with-trash">
            <span className="list-body">{p.name}<small className="muted">{p.key.slice(0, 8)}…</small></span>
            <button className="icon trash" aria-label={t('Remove {name}', { name: p.name })} title={t('Remove {name}', { name: p.name })} onClick={() => removePerson(p)}>✕</button>
          </li>
        ))}
        {!people.length && <li className="muted">{t('Nobody yet. Add someone by their link, and give them yours.')}</li>}
      </ul>
      <Field label={t('Add someone: their link or key')}>
        <input value={form.link} placeholder="https://…#/person?key=…" onChange={(e) => setForm({ ...form, link: e.target.value })} />
        <input value={form.name} placeholder={t('Their name (as you call them)')} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <button onClick={add}>{t('Add')}</button>
      </Field>
      <Field label={t('Your link')}>
        {mine === null && <p className="warn-text small">{t('Set up the backup first: sharing goes through it.')}</p>}
        {mine && (
          <div className="share-box">
            <p className="small muted">{t('Whoever adds you with it can share buckets with you, and you see them once you’ve added them too.')}</p>
            <Qr text={mine.link} label={t('QR code of your link')} />
            <input readOnly value={mine.link} onFocus={(e) => e.target.select()} aria-label={t('Your link')} />
            <button className="secondary" onClick={() => navigator.clipboard?.writeText(mine.link)}>{t('Copy the link')}</button>
          </div>
        )}
      </Field>
    </Screen>
  )
}

/** Someone's link (`#/person?key=…&name=…`): adding them to the current user's people. */
export function PersonLink({ personKey, name: given }) {
  const user = useLiveQuery(getCurrentUser)
  const [name, setName] = useState(given ?? '')
  async function add() {
    const problem = await addPerson(user.id, personKey, name)
    if (problem) return alert(problem.alert)
    replace('/people')
  }
  return (
    <Screen title={t('Add someone')}>
      <p>{t('Add them to {user}’s people? Buckets they share with {user} then show up here, and {user} can share buckets with them.', { user: user?.name ?? '' })}</p>
      <Field label={t('Their name (as you call them)')}><input value={name} autoFocus onChange={(e) => setName(e.target.value)} /></Field>
      <div className="row actions">
        <button className="secondary" onClick={() => replace('/people')}>{t('Cancel')}</button>
        <button disabled={!user} onClick={add}>{t('Add')}</button>
      </div>
    </Screen>
  )
}
