import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getCurrentUser, itemLabel } from '../db'
import { loadContext } from '../calc'
import {
  addEntry, addTransfer, bucketForm, cancelEntry, joinLink, joinShared, loadBucket, loadBuckets, money,
  parseAmount, peekShared, removeBucket, saveBucket, shareBucket, shownBalances, signedMoney, syncBucket, syncShared, unitPrice,
} from '../money'
import { toLocalInput } from '../time'
import { DateTimeInput, Field, ItemPicker, Screen, enterSaves, go, replace } from '../components'
import { Qr } from './Backup'
import { plural, t } from '../i18n'

// The money tracker's screens (money.js): the homescreen's buckets, + / − and moving money (sheets), a bucket's
// history (and its editor, sharing), and joining a bucket someone shared.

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

/** The homescreen: the user's buckets, the last used first; each its balances. */
export function BucketList() {
  const data = useLiveQuery(async () => {
    const user = await getCurrentUser()
    return { user, list: await loadBuckets(user.id) }
  })
  const [editing, setEditing] = useState(false)
  useSharedSync()
  if (!data) return null
  return (
    <div className="money-home">
      {data.list.map(({ bucket, entries }) => (
        <button key={bucket.id} className="bucket-card" onClick={() => go(`/bucket/${bucket.id}`)}>
          <span className="bucket-name">{bucket.name}{bucket.shared && <span className="tag">{t('shared')}</span>}</span>
          <span className="bucket-balances">
            {shownBalances(bucket, entries).map(([c, v]) => <span key={c} className={v < 0 ? 'neg' : ''}><b>{money(v)}</b> {c}</span>)}
          </span>
        </button>
      ))}
      <ul className="list">
        <li className="add" onClick={() => setEditing(true)}>{t('+ add bucket')}</li>
      </ul>
      {editing && <BucketEditor bucket={null} userId={data.user.id} onClose={() => setEditing(false)} />}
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

/** + / −: money in or out of a bucket; out, maybe a food bought (and how much of it). */
export function EntrySheet({ onClose, bucketId }) {
  const buckets = useBuckets()
  const ctx = useLiveQuery(loadContext)
  const [form, setForm] = useState(null)
  useEffect(() => {
    if (form || !buckets) return
    const b = buckets.find((x) => x.bucket.id === bucketId) ?? buckets[0]
    setForm({ bucketId: b?.bucket.id ?? '', sign: -1, amount: '', currency: b?.bucket.currencies?.[0] ?? '', datetime: now(), note: '', product: null })
  }, [buckets])
  if (!buckets || !form) return null
  if (!buckets.length) return <NoBuckets onClose={onClose} />
  const set = (p) => setForm((f) => ({ ...f, ...p }))
  const pickBucket = (id) => {
    const b = buckets.find((x) => x.bucket.id === id)?.bucket
    set({ bucketId: id, ...(b?.currencies?.length && !b.currencies.includes(form.currency) && { currency: b.currencies[0] }) })
  }
  const setProduct = (p) => set({ product: { itemId: null, label: '', amount: '', unit: 'g', ...form.product, ...p } })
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
        {form.sign < 0 && ctx && (
          <Field label={t('Food bought (optional)')}>
            <ItemPicker ctx={ctx} value={form.product?.itemId ?? null}
              onChange={(id) => setProduct({ itemId: id, label: itemLabel(ctx.items.get(id)) })} />
            {form.product?.label && (
              <div className="row money-amount">
                <input inputMode="decimal" value={form.product.amount} placeholder={t('quantity')} aria-label={t('Quantity bought')}
                  onChange={(e) => setProduct({ amount: e.target.value })} />
                <input className="unit-box" value={form.product.unit} placeholder={t('unit')} aria-label={t('unit')}
                  onChange={(e) => setProduct({ unit: e.target.value })} />
                <button className="secondary" onClick={() => set({ product: null })}>{t('Unlink')}</button>
              </div>
            )}
          </Field>
        )}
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
  if (buckets.length < 2) return <NoBuckets onClose={onClose} />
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
                  onClick={() => { const p = parseAmount(form.price); set({ priceOf: form.priceOf === 'in' ? 'out' : 'in', price: p > 0 ? money(1 / p) : form.price }) }}>⇄</button>
              </div>
            )}
          </>
        )}
        <Field label={t('Date and time')}><DateTimeInput value={form.datetime} onChange={(datetime) => set({ datetime })} /></Field>
        <Field label={t('Note')}><input value={form.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

// --- A bucket's screen ---------------------------------------------------------------

/** Per person, the net of their entries (cancelled ones and their cancelling left out): [[name, [[currency, net]]]]. */
function byPerson(history) {
  const out = new Map()
  for (const e of history) {
    if (e.cancels || e.cancelledBy) continue
    const m = out.get(e.by || '?') ?? new Map()
    m.set(e.currency, (m.get(e.currency) ?? 0) + e.amount)
    out.set(e.by || '?', m)
  }
  return [...out].map(([name, m]) => [name, [...m]])
}

const when = (iso) => toLocalInput(new Date(iso)).replace('T', ' ')

const EditIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="chevron"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
)

export function Bucket({ id }) {
  const data = useLiveQuery(() => loadBucket(id), [id])
  const users = useLiveQuery(() => db.users.toArray())
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [syncError, setSyncError] = useState(null)
  const shared = !!data?.bucket.shared
  useEffect(() => {
    if (!shared) return
    const run = () => syncBucket(data.bucket).then(() => setSyncError(null), (e) => setSyncError(t(e.message)))
    run()
    const timer = setInterval(run, SYNC_EVERY)
    return () => clearInterval(timer)
  }, [shared, id])
  if (data === null) return <Screen title={t('Bucket')}><p className="muted">{t('No such bucket here.')}</p></Screen>
  if (!data) return null
  const { bucket, history } = data
  const owners = bucket.owners.map((u) => users?.find((x) => x.id === u)?.name).filter(Boolean).join(', ')
  return (
    <Screen title={bucket.name} subtitle={[owners, shared && t('shared')].filter(Boolean).join(' · ')}
      right={<button className="icon" onClick={() => setEditing(true)} aria-label={t('Edit bucket')} title={t('Edit bucket')}><EditIcon /></button>}>
      <div className="bucket-top">
        {shownBalances(bucket, data.entries).map(([c, v]) => <p key={c} className={`bucket-total${v < 0 ? ' neg' : ''}`}><b>{money(v)}</b> {c}</p>)}
        {shared && (
          <div className="bucket-people small">
            {byPerson(history).map(([name, nets]) => (
              <span key={name}><b>{name}</b> {nets.map(([c, v]) => signedMoney(v, c)).join(', ')}</span>
            ))}
          </div>
        )}
        {syncError && <p className="small warn-text">{t('Sync failed: {error}', { error: syncError })}</p>}
      </div>
      <ul className="list">
        <li className="add" onClick={() => setAdding(true)}>{t('+ in or out')}</li>
      </ul>
      <ol className="money-history">
        {history.map((e) => <HistoryRow key={e.id} e={e} history={history} />)}
        {!history.length && <li className="muted">{t('Nothing in or out yet.')}</li>}
      </ol>
      {editing && <BucketEditor bucket={bucket} userId={null} onClose={() => setEditing(false)} />}
      {adding && <EntrySheet bucketId={bucket.id} onClose={() => setAdding(false)} />}
    </Screen>
  )
}

function HistoryRow({ e, history }) {
  const cancelled = e.cancelledBy
  const target = e.cancels && history.find((x) => x.id === e.cancels)
  const price = unitPrice(e)
  const what = [
    e.transfer && (e.amount < 0 ? t('to {name}', { name: e.transfer.counterpart ?? t('another bucket') }) : t('from {name}', { name: e.transfer.counterpart ?? t('another bucket') })),
    e.product && `${e.product.label}${e.product.amount ? ` · ${money(e.product.amount)} ${e.product.unit}` : ''}`,
    e.note,
  ].filter(Boolean).join(' · ')
  return (
    <li className={`money-entry${cancelled ? ' cancelled' : ''}${e.cancels ? ' cancelling' : ''}`}>
      <div className="money-entry-main">
        <span className={`money-delta ${e.amount < 0 ? 'neg' : 'pos'}`}>{signedMoney(e.amount, e.currency)}</span>
        <span className="money-what">
          {e.cancels ? t('Cancels {what}', { what: target ? `${signedMoney(target.amount, target.currency)} ${when(target.datetime)}` : t('an entry') }) : what}
          {price && <small className="muted"> · {money(price.price)} {price.currency}/{price.per}</small>}
        </span>
        {!e.cancels && !cancelled && (
          <button className="icon trash" aria-label={t('Cancel this entry')} title={t('Cancel this entry')} onClick={() => cancelEntry(e)}>✕</button>
        )}
      </div>
      <span className="muted small">{when(e.datetime)}{e.by && ` · ${e.by}`}{cancelled && ` · ${t('cancelled')}`}</span>
    </li>
  )
}

/** A bucket's name, currencies, owners; sharing it; deleting it. */
function BucketEditor({ bucket, userId, onClose }) {
  const users = useLiveQuery(() => db.users.toArray())
  const [form, setForm] = useState(() => bucketForm(bucket, userId))
  const [secret, setSecret] = useState(bucket?.shared?.secret ?? null)
  const [sharing, setSharing] = useState(false)
  const set = (p) => setForm((f) => ({ ...f, ...p }))
  const toggleOwner = (id) => set({ owners: form.owners.includes(id) ? form.owners.filter((x) => x !== id) : [...form.owners, id] })
  async function save() {
    const r = await saveBucket(bucket, form)
    if (r.alert) return alert(r.alert)
    onClose()
  }
  async function share() {
    setSharing(true)
    try {
      setSecret(await shareBucket(bucket))
    } catch (e) {
      alert(t(e.message))
    } finally {
      setSharing(false)
    }
  }
  async function remove() {
    if (await removeBucket(bucket)) { onClose(); replace('/') }
  }
  const link = secret && joinLink(secret)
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
        {bucket && (
          <Field label={t('Shared')}>
            {link ? (
              <div className="share-box">
                <p className="small muted">{t('Whoever opens this link (or scans it) can see and add to this bucket, and nothing else.')}</p>
                <Qr text={link} label={t('QR code of the link to the bucket')} />
                <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label={t('Link to the bucket')} />
                <button className="secondary" onClick={() => navigator.clipboard?.writeText(link)}>{t('Copy the link')}</button>
              </div>
            ) : (
              <button className="secondary" disabled={sharing} onClick={share}>{sharing ? t('Sharing…') : t('Share this bucket')}</button>
            )}
          </Field>
        )}
        <div className="row actions">
          {bucket && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

/** Joining a bucket someone shared (their link: `#/money-join?secret=…`). */
export function MoneyJoin({ secret }) {
  const [state, setState] = useState({ loading: true })
  const user = useLiveQuery(getCurrentUser)
  useEffect(() => {
    if (!secret) return setState({ error: t('The link has no secret.') })
    peekShared(secret).then((x) => setState(x), (e) => setState({ error: t(e.message) }))
  }, [secret])
  async function join() {
    try {
      go(`/bucket/${await joinShared(secret)}`)
    } catch (e) {
      alert(t(e.message))
    }
  }
  return (
    <Screen title={t('Shared bucket')}>
      {state.loading && <p className="muted">{t('Looking it up…')}</p>}
      {state.error && <p className="warn-text">{state.error}</p>}
      {state.bucket && (
        <>
          <p>{t('“{name}”, with {count} in its history.', { name: state.bucket.name, count: plural(state.count, '{n} movement', '{n} movements') })}</p>
          <p className="muted small">{t('It becomes {user}’s here, and stays in sync with whoever shared it.', { user: user?.name ?? '' })}</p>
          <div className="row actions"><button onClick={join}>{t('Join')}</button></div>
        </>
      )}
    </Screen>
  )
}
