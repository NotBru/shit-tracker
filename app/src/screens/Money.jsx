import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getCurrentUser, itemLabel } from '../db'
import { loadContext } from '../calc'
import {
  addCategory, addEntry, addGift, addPayment, addPerson, addTransfer, askToDelete, boughtText, bucketForm, budgetStatus,
  byWeeklyUse, canEdit, cancelEntry, categoryItems, categoryName, confirmPayment, converter, deleteAsks, entryForm, isFood, live,
  loadBucket, loadBuckets, loadBudgets, loadCategories, loadView, memberIds, money, moneyFoodCategory, parseAmount, periodSpan, typedNumber,
  removeBucket, removeBudget, removePerson, runway, saveBucket, saveBudget, saveView, setArchived, settlement,
  shownBalances, signedMoney, spendingByCategory, standings, unitPrice,
} from '../money'
import { isShared, myPersonLink, syncShared, waiting } from '../moneyShare'
import { allShown, areBucketsOpen, hasLock, isOpen, isShown, isSpendingShown, onLockChange, rightPassword, setLock, toggleAll, toggleBucket, toggleBuckets, toggleSpending, unlock } from '../moneyLock'
import { toDateStr, toLocalInput } from '../time'
import { DateTimeInput, Field, ItemPicker, Screen, Select, enterSaves, go, replace } from '../components'
import { Qr } from './Backup'
import { getLang, t } from '../i18n'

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
 * for a route of its own (a bucket, People), so the box gets a screen with a back button. Once given, `children` stay
 * mounted, hidden, while it's asked again (the app hidden a moment): a sheet half filled in is there as it was.
 */
export function MoneyGate({ screen = false, children }) {
  const user = useLiveQuery(getCurrentUser)
  const [, bump] = useState(0)
  const [openedFor, setOpenedFor] = useState(null) // the user Money was opened for here: its screens stay mounted
  useEffect(() => onLockChange(() => bump((n) => n + 1)), [])
  const open = !!user && isOpen(user)
  useEffect(() => { if (open && openedFor !== user.id) setOpenedFor(user.id) }, [open, user?.id])
  if (!user) return null
  const box = <LockBox user={user} />
  const kept = (open || openedFor === user.id) && <div className="money-gate" hidden={!open}>{children}</div>
  return (
    <>
      {!open && (screen ? <Screen title={t('Money')}>{box}</Screen> : box)}
      {kept}
    </>
  )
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

/** Re-renders on the lock's and the eyes' changes (moneyLock.js). */
function useEyes() {
  const [, bump] = useState(0)
  useEffect(() => onLockChange(() => bump((n) => n + 1)), [])
}

/** An amount, or dots while its eye is shut. */
const HIDDEN = '•••••'
const shownMoney = (v, shown) => (shown ? money(v) : HIDDEN)

const EyeIcon = ({ open }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="eye">
    <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {!open && <path d="M4 4l16 16" />}
  </svg>
)

/** An eye: shows the amounts it's for, or hides them again. */
function EyeButton({ shown, onClick, label, className = '' }) {
  const text = shown ? t('Hide {what}', { what: label }) : t('Show {what}', { what: label })
  return (
    <button className={`icon eye-button ${className}`} aria-pressed={shown} aria-label={text} title={text}
      onClick={(e) => { e.stopPropagation(); onClick() }}><EyeIcon open={shown} /></button>
  )
}

/**
 * The homescreen: the eye for every amount, the budgets (each with its chart), and the buckets, folded: the most used
 * this week first, then the last used; each its balances behind its own eye.
 */
export function BucketList() {
  const data = useLiveQuery(async () => {
    const user = await getCurrentUser()
    const list = await loadBuckets(user.id)
    const archived = await loadBuckets(user.id, { archived: true })
    const entries = [...list, ...archived].flatMap((x) => x.entries)
    const view = await loadView(user.id)
    const held = [...new Set([...list, ...archived].flatMap((x) => [...(x.bucket.currencies ?? []), ...x.entries.map((e) => e.currency)]))].filter(Boolean)
    return { user, list: byWeeklyUse(list), archived, budgets: await loadBudgets(user.id), entries, view, conv: converter(view, entries, held) }
  })
  const [period, setPeriod] = useState('month')
  const [viewing, setViewing] = useState(false) // the view's editor (currency, rates)
  const [editing, setEditing] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [showPast, setShowPast] = useState(false)
  const [budget, setBudget] = useState(null) // the budget being edited ({}: a new one)
  const [password, setPassword] = useState(false)
  useSharedSync()
  useEyes()
  if (!data) return null
  const ids = [...data.list, ...data.archived].map((x) => x.bucket.id)
  const showBuckets = areBucketsOpen()
  const card = ({ bucket, entries }) => {
    const shown = isShown(bucket.id)
    return (
      <div key={bucket.id} className="bucket-card-wrap">
        <button className="bucket-card" onClick={() => go(`/bucket/${bucket.id}`)}>
          <span className="bucket-name">{bucket.name || '…'}{isShared(bucket) && <span className="tag">{t('shared')}</span>}</span>
          <span className="bucket-balances">
            {shownBalances(bucket, entries).map(([c, v]) => <span key={c} className={shown ? signClass(v) : ''}><b>{shownMoney(v, shown)}</b> {c}</span>)}
          </span>
        </button>
        <EyeButton className="bucket-eye" shown={shown} label={t('“{name}”’s amounts', { name: bucket.name })} onClick={() => toggleBucket(bucket.id, ids)} />
      </div>
    )
  }
  const now = Date.now()
  const status = (b) => budgetStatus(b, data.entries, data.user.id, now)
  const current = data.budgets.filter((b) => !status(b).over).reverse()
  const past = data.budgets.filter((b) => status(b).over)
  return (
    <div className="money-home">
      <div className="money-bar">
        <EyeButton shown={allShown()} label={t('every amount')} onClick={toggleAll} />
      </div>
      <CategoriesCard entries={data.entries} user={data.user} conv={data.conv} period={period} onPeriod={setPeriod} onRates={() => setViewing(true)} />
      <RunwayCard list={[...data.list, ...data.archived]} user={data.user} conv={data.conv} onRates={() => setViewing(true)} />
      {current.map((b) => <BudgetCard key={b.id} budget={b} status={status(b)} onEdit={() => setBudget(b)} />)}
      {showPast && past.map((b) => <BudgetCard key={b.id} budget={b} status={status(b)} onEdit={() => setBudget(b)} />)}
      <ul className="list">
        <li className="add" onClick={() => setBudget({})}>{t('+ add budget')}</li>
        {past.length > 0 && (
          <li className="link" onClick={() => setShowPast(!showPast)}>
            {showPast ? '▾' : '▸'} {t('Past budgets ({n})', { n: past.length })}
          </li>
        )}
        <li className="link fold-head" aria-expanded={showBuckets} onClick={toggleBuckets}>
          {showBuckets ? '▾' : '▸'} {t('Buckets ({n})', { n: data.list.length })}
        </li>
      </ul>
      {showBuckets && (
        <>
          {data.list.map(card)}
          <ul className="list">
            <li className="add" onClick={() => setEditing(true)}>{t('+ add bucket')}</li>
            {data.archived.length > 0 && (
              <li className="link" onClick={() => setShowArchived(!showArchived)}>
                {showArchived ? '▾' : '▸'} {t('Archived ({n})', { n: data.archived.length })}
              </li>
            )}
          </ul>
          {showArchived && data.archived.map(card)}
        </>
      )}
      <ul className="list">
        <li className="link" onClick={() => go('/people')}>{t('People you share with')}</li>
        <li className="link" onClick={() => setPassword(true)}>{hasLock(data.user) ? t('Change the password') : t('Set a password')}</li>
      </ul>
      {editing && <BucketEditor bucket={null} user={data.user} onClose={() => setEditing(false)} />}
      {budget && <BudgetEditor budget={budget} user={data.user} onClose={() => setBudget(null)} />}
      {viewing && <ViewEditor view={data.view} conv={data.conv} user={data.user} onClose={() => setViewing(false)} />}
      {password && <PasswordSheet user={data.user} onClose={() => setPassword(false)} />}
    </div>
  )
}

const shortDay = (ms) => new Date(ms).toLocaleDateString(getLang() === 'es' ? 'es-AR' : 'en-US', { day: 'numeric', month: 'short' })
const longDay = (ms) => new Date(ms).toLocaleDateString(getLang() === 'es' ? 'es-AR' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })

const PERIODS = () => [
  { value: 'month', label: t('This month') }, { value: '30d', label: t('Last 30 days') },
  { value: 'year', label: t('This year') }, { value: 'all', label: t('All time') },
]

/** "Not counted, no rate: XYZ": currencies left out; `onRates` (a button) opens the rates. */
function Missing({ missing, onRates }) {
  if (!missing.length) return null
  const text = t('Not counted, no rate: {currencies}', { currencies: missing.join(', ') })
  return onRates ? <button className="link small warn-text" onClick={onRates}>{text}</button> : <small className="warn-text">{text}</small>
}

/**
 * What went out per category, in the base currency, over a period (this month by default): a bar each, the most
 * first; amounts behind its own eye (as the one for every amount, until it's used).
 */
function CategoriesCard({ entries, user, conv, period, onPeriod, onRates }) {
  const shown = isSpendingShown()
  const [from, to] = periodSpan(period)
  const s = spendingByCategory(entries, user.id, conv, from, to)
  const top = s.rows[0]?.amount || 1
  const [open, setOpen] = useState(null) // the category whose entries show ('' for none)
  return (
    <div className="spend-card">
      <div className="budget-head">
        <b>{t('Spending')}</b>
        <select className="period" value={period} onChange={(e) => onPeriod(e.target.value)} aria-label={t('Period')}>
          {PERIODS().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <EyeButton shown={shown} label={t('the spending amounts')} onClick={toggleSpending} />
      </div>
      <div className="budget-left">
        <b>{shownMoney(Math.round(s.total), shown)}</b> {conv.base}
      </div>
      {s.rows.map((r) => {
        const key = r.category ?? ''
        const opened = open === key
        return (
          <div key={key}>
            {/* Tapped: what was spent on, those of one what merged (its what, else its note). */}
            <button className="spend-row" aria-expanded={opened} onClick={() => setOpen(opened ? null : key)}>
              <span className="spend-name">{opened ? '▾' : '▸'} {r.category ? categoryName(r.category) : t('No category')}<small className="muted"> · {r.n}</small></span>
              <span className="spend-amount">{shownMoney(Math.round(r.amount), shown)}<small className="muted"> {Math.round((r.amount / (s.total || 1)) * 100)}%</small></span>
              <span className="spend-bar"><span style={{ width: `${Math.max(0, r.amount / top) * 100}%` }} /></span>
            </button>
            {opened && (
              <ul className="spend-details">
                {r.items.map((m) => (
                  <li key={m.id}>
                    <span className="muted">{toLocalInput(new Date(m.datetime)).slice(5).replace('T', ' ')}</span>
                    <span className="spend-what">{m.what ?? <span className="muted">{m.note || '—'}</span>}</span>
                    <span className="spend-amount">{shownMoney(Math.round(m.amount), shown)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
      {!s.rows.length && <p className="muted small">{t('Nothing spent in this period.')}</p>}
      <Missing missing={s.missing} onRates={onRates} />
    </div>
  )
}

/**
 * The runway: until when everything the user has lasts at their pace of the last 30 days; tapped, the currency it's
 * counted in and the rates.
 */
function RunwayCard({ list, user, conv, onRates }) {
  const shown = isShown()
  const r = runway(list, user.id, conv)
  const m = (v) => shownMoney(Math.round(v), shown)
  return (
    <button className="runway-card" onClick={onRates}>
      <span className="budget-head">
        <b>{t('Runway')}</b>
        {r.until != null && <b className="runway-until">{r.days < 1 ? t('out of money') : t('until {day}', { day: longDay(r.until) })}</b>}
        {r.until != null && r.days >= 1 && <span className="tag">{t('{n} days', { n: Math.floor(r.days) })}</span>}
        {r.until == null && <span className="muted">{t('no spending yet')}</span>}
      </span>
      <small className="muted">
        {t('{money} {currency} at {rate}/day', { money: m(r.money), currency: conv.base, rate: m(r.perDay) })}
        {' · '}{t('pace since {day}', { day: shortDay(r.since) })}
      </small>
      <Missing missing={r.missing} />
    </button>
  )
}

/** The currency spending and the runway are counted in, and each other currency's rate (blank: the last one written down). */
function ViewEditor({ view, conv, user, onClose }) {
  const [form, setForm] = useState({
    currency: view.currency, rates: Object.fromEntries(conv.rates.map((r) => [r.currency, view.rates[r.currency] != null ? typedNumber(view.rates[r.currency]) : ''])),
  })
  async function save() {
    const problem = await saveView(user.id, form)
    if (problem) return alert(problem.alert)
    onClose()
  }
  const recorded = (c) => conv.rates.find((r) => r.currency === c)
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{t('Currency and rates')}</h2>
        <p className="small muted">{t('Spending and the runway are counted in one currency. Each other one at the rate you set, else the last exchange or move between them you wrote down (USDC and USDT are USD).')}</p>
        <Field label={t('Count in')}><CurrencyInput id="view-currency" value={form.currency} onChange={(currency) => setForm((f) => ({ ...f, currency }))} /></Field>
        {Object.keys(form.rates).filter((c) => c !== form.currency).map((c) => {
          const r = recorded(c)
          return (
            <Field key={c} label={`1 ${c} =`}>
              <div className="row money-amount">
                <input inputMode="decimal" value={form.rates[c]} aria-label={t('Rate of {currency}', { currency: c })}
                  placeholder={r?.rate != null && r.from !== 'set' ? typedNumber(r.rate) : t('no rate')}
                  onChange={(e) => setForm((f) => ({ ...f, rates: { ...f.rates, [c]: e.target.value } }))} />
                <span className="muted">{view.currency}</span>
              </div>
            </Field>
          )
        })}
        <div className="row actions">
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

/**
 * A budget: what's left of it, whether the pace so far keeps within it ("default alive") and its chart; amounts
 * behind the eye for every amount.
 */
function BudgetCard({ budget, status: s, onEdit }) {
  const shown = isShown()
  const m = (v) => shownMoney(Math.round(v), shown)
  const c = budget.currency
  const pace = s.running || s.over
  return (
    <button className="budget-card" onClick={onEdit}>
      <span className="budget-head">
        <b>{t('Budget')}</b>
        <span className="muted">{shortDay(s.start)} – {shortDay(s.end - 1)}</span>
        {s.running && <span className="tag">{t('{n} days left', { n: s.left })}</span>}
        {!s.running && !s.over && <span className="tag">{t('not started')}</span>}
      </span>
      <span className="budget-left">
        <span className={shown ? signClass(s.pending) : ''}><b>{m(s.pending)}</b> {c}</span>
        <span className="muted"> {t('left of {limit}', { limit: m(budget.limit) })} · {t('{spent} spent', { spent: m(s.spent) })}</span>
      </span>
      {pace && (
        <span className={`budget-alive ${s.alive ? 'alive' : 'dead'}`}>
          {s.alive ? t('Default alive') : t('Default dead')}
          <small className="muted">
            {' · '}{t('{rate} {currency}/day so far', { rate: m(s.perDay), currency: c })}
            {s.running && ` · ${s.alive
              ? t('{amount} by the end', { amount: m(s.projected) })
              : t('runs out {day}', { day: shortDay(s.runsOut) })}`}
            {s.running && ` · ${t('{amount}/day left to spend', { amount: m(s.perDayLeft) })}`}
          </small>
        </span>
      )}
      <BudgetChart budget={budget} s={s} shown={shown} />
    </button>
  )
}

const CH = 130, CL = 40, CR = 8, CT = 8, CB = 18

/** The width an element is drawn at, in px (followed as it changes); `fallback` until it's measured. */
function useWidth(fallback) {
  const ref = useRef(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    if (!ref.current) return
    const o = new ResizeObserver(([e]) => setWidth(Math.max(160, Math.round(e.contentRect.width))))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, width]
}

/**
 * Spent so far against time (a step up per entry), the even pace to the limit, the limit, and where the pace leads;
 * drawn at its own width in px, so its text stays the same size on any screen.
 */
function BudgetChart({ budget, s, shown }) {
  const [ref, CW] = useWidth(320)
  const now = Math.min(Date.now(), s.end)
  const top = Math.max(budget.limit, s.spent, s.running ? s.projected : 0) * 1.08 || 1
  const X = (x) => CL + ((x - s.start) / (s.end - s.start)) * (CW - CL - CR)
  const Y = (y) => CT + (1 - y / top) * (CH - CT - CB)
  const f = (n) => n.toFixed(1)
  let d = `M${f(X(s.start))},${f(Y(0))}`, prev = 0
  for (const p of s.points) {
    d += ` H${f(X(p.x))} V${f(Y(p.y))}`
    prev = p.y
  }
  if (now > s.start) d += ` H${f(X(now))}`
  const area = now > s.start ? `${d} V${f(Y(0))} Z` : ''
  const tickList = shown ? [0, budget.limit] : []
  return (
    <svg ref={ref} className="budget-chart" viewBox={`0 0 ${CW} ${CH}`} height={CH} role="img"
      aria-label={t('Spent over time, against the limit')}>
      <line x1={CL} x2={CW - CR} y1={Y(0)} y2={Y(0)} className="ex-grid" />
      <line x1={CL} x2={CW - CR} y1={Y(budget.limit)} y2={Y(budget.limit)} className="budget-limit" />
      {tickList.map((v) => <text key={v} x={CL - 4} y={Y(v) + 3} textAnchor="end" className="ex-tick">{compact(v)}</text>)}
      <path d={`M${f(X(s.start))},${f(Y(0))} L${f(X(s.end))},${f(Y(budget.limit))}`} className="budget-even" />
      {area && <path d={area} className="budget-area" />}
      <path d={d} className="budget-spent" />
      {s.running && <path d={`M${f(X(now))},${f(Y(prev))} L${f(X(s.end))},${f(Y(s.projected))}`} className={`budget-pace ${s.alive ? 'alive' : 'dead'}`} />}
      {s.running && <line x1={X(now)} x2={X(now)} y1={CT} y2={Y(0)} className="budget-now" />}
      <text x={CL} y={CH - 4} className="ex-tick">{shortDay(s.start)}</text>
      <text x={CW - CR} y={CH - 4} textAnchor="end" className="ex-tick">{shortDay(s.end - 1)}</text>
    </svg>
  )
}

/** 500000 → "500k", for an axis. */
const compact = (v) => new Intl.NumberFormat(getLang() === 'es' ? 'es-AR' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v)

/** Makes or changes a budget: a currency, a limit, its first and last days. */
function BudgetEditor({ budget, user, onClose }) {
  const today = toDateStr(new Date())
  const monthEnd = toDateStr(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0))
  const [form, setForm] = useState({
    currency: budget.currency ?? 'ARS', limit: budget.limit != null ? String(budget.limit) : '',
    from: budget.from ?? today, to: budget.to ?? monthEnd,
  })
  const set = (p) => setForm((x) => ({ ...x, ...p }))
  async function save() {
    const problem = await saveBudget({ id: budget.id, userId: user.id }, form)
    if (problem) return alert(problem.alert)
    onClose()
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} onKeyDown={enterSaves(save)}>
        <h2>{budget.id ? t('Budget') : t('New budget')}</h2>
        <p className="small muted">{t('A limit on what goes out of your buckets in one currency, between two days: spending, not moves.')}</p>
        <Field label={t('Limit')}>
          <div className="row money-amount">
            <input value={form.limit} inputMode="decimal" autoFocus={!budget.id} placeholder="500.000" onChange={(e) => set({ limit: e.target.value })} />
            <CurrencyInput id="budget-currencies" value={form.currency} onChange={(currency) => set({ currency })} />
          </div>
        </Field>
        <div className="row">
          <Field label={t('First day')}><input type="date" value={form.from} onChange={(e) => set({ from: e.target.value })} /></Field>
          <Field label={t('Last day')}><input type="date" value={form.to} onChange={(e) => set({ to: e.target.value })} /></Field>
        </div>
        <div className="row actions">
          {budget.id && <button className="danger" onClick={async () => (await removeBudget(budget)) && onClose()}>{t('Delete')}</button>}
          <button className="secondary" onClick={onClose}>{t('Cancel')}</button>
          <button onClick={save}>{t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

/** The user's buckets for a picker, as the homescreen lists them (byWeeklyUse): [{bucket, entries}]. */
const useBuckets = () => useLiveQuery(async () => byWeeklyUse(await loadBuckets((await getCurrentUser()).id)))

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
// A purchase is seldom a concoction (a batch made at home, or one of the dozens of a café's): its food picker lists
// them all last, so plain foods aren't pushed past the list's end.
const CONCOCTIONS_LAST = '\uffff'

/**
 * What money went out on: a category (Food (outside), Food (homemade), those made, "+ new category…" to make one) and,
 * under it, what in it with how much of it: the Foods' a food from the database (its unit g by default), another's free
 * text with what it had before as suggestions, and a unit that may stay empty ("1 month", "2"). With no category yet,
 * What searches the foods (`foodFirst`, money out): a food picked brings its spend category (moneyFoodCategory), which
 * can still be changed.
 */
function BoughtFields({ ctx, category, product, onChange, foodFirst = false }) {
  const categories = useLiveQuery(loadCategories)
  const past = useLiveQuery(() => (category && !isFood(category) ? categoryItems(category) : null), [category])
  const [naming, setNaming] = useState(null) // the new category's name, while it's typed
  if (!categories) return null
  const food = category ? isFood(category) : foodFirst // What is a food: a Food's, or out before any category
  const setProduct = (p) => ({ product: { itemId: null, label: '', amount: '', unit: food ? 'g' : '', ...product, ...p } })
  async function pickFood(id) {
    const it = ctx.items.get(id)
    onChange({ ...(category ? {} : { category: await moneyFoodCategory(it) }), ...setProduct({ itemId: id, label: itemLabel(it) }) })
  }
  // Between the two Foods the food picked stays; another category starts its item afresh.
  const pick = (c) => (c === NEW_CATEGORY ? setNaming('') : onChange({ category: c, product: isFood(c) && isFood(category) ? product : null }))
  async function make() {
    const r = await addCategory(naming)
    if (r.alert) return alert(r.alert)
    setNaming(null)
    onChange({ category: r.category, product: null })
  }
  const options = [
    { value: '', label: t('None') },
    // An old entry's Food, until it's changed to one of the two.
    ...(category && !categories.includes(category) ? [category] : []).concat(categories).map((c) => ({ value: c, label: categoryName(c) })),
    { value: NEW_CATEGORY, label: t('+ new category…') },
  ]
  const shown = isFood(category) ? !!product?.label : !!category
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
      {naming === null && (category || foodFirst) && (
        <Field label={t('What')}>
          {food
            ? ctx && <ItemPicker ctx={ctx} value={product?.itemId ?? null} oldBefore={CONCOCTIONS_LAST} onChange={pickFood} />
            : (
              <>
                <input value={product?.label ?? ''} list="money-items" placeholder={t('What, in {category}…', { category })} aria-label={t('Item bought')}
                  onChange={(e) => onChange(setProduct({ label: e.target.value }))} />
                <datalist id="money-items">{past?.items.map((x) => <option key={x} value={x} />)}</datalist>
              </>
            )}
          {shown && (
            <div className="row money-amount">
              <input inputMode="decimal" value={product?.amount ?? ''} placeholder={t('quantity')} aria-label={t('Quantity bought')}
                onChange={(e) => onChange(setProduct({ amount: e.target.value }))} />
              <input className="unit-box" value={product?.unit ?? (isFood(category) ? 'g' : '')} list={isFood(category) ? undefined : 'money-units'}
                placeholder={t('unit')} aria-label={t('unit')}
                onChange={(e) => onChange(setProduct({ unit: e.target.value }))} />
              {!isFood(category) && <datalist id="money-units">{past?.units.map((x) => <option key={x} value={x} />)}</datalist>}
              {isFood(category) && <button className="secondary" onClick={() => onChange({ product: null })}>{t('Unlink')}</button>}
            </div>
          )}
        </Field>
      )}
    </>
  )
}

/** + / −: money in or out of a bucket; out, maybe what on (a category, an item, how much of it); in, maybe what it pays back. */
export function EntrySheet({ onClose, bucketId, sign = -1, entry = null }) {
  const buckets = useBuckets()
  const ctx = useLiveQuery(loadContext)
  const [form, setForm] = useState(null)
  useEffect(() => {
    if (form || !buckets) return
    const b = buckets.find((x) => x.bucket.id === bucketId) ?? buckets[0]
    setForm(entry ? entryForm(entry)
      : { bucketId: b?.bucket.id ?? '', sign, amount: '', currency: b?.bucket.currencies?.[0] ?? '', datetime: now(), note: '', category: '', product: null, opening: false })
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
        <h2>{entry ? t('Change the entry') : form.sign > 0 ? t('Money in') : t('Money out')}</h2>
        <div className="row sign-toggle" role="radiogroup" aria-label={t('In or out')}>
          <button role="radio" aria-checked={form.sign > 0} className={form.sign > 0 ? 'on in' : 'secondary'} onClick={() => set({ sign: 1 })}>+ {t('in')}</button>
          <button role="radio" aria-checked={form.sign < 0} className={form.sign < 0 ? 'on out' : 'secondary'} onClick={() => set({ sign: -1 })}>− {t('out')}</button>
        </div>
        <Field label={t('Bucket')}><BucketSelect buckets={buckets} value={form.bucketId} onChange={pickBucket} label={t('Bucket')} /></Field>
        <Field label={t('Amount')}>
          <div className="row money-amount">
            <input inputMode="decimal" value={form.amount} autoFocus={!entry} aria-label={t('Amount')} onChange={(e) => set({ amount: e.target.value })} />
            <CurrencyInput id="entry-currencies" value={form.currency} onChange={(currency) => set({ currency })} />
          </div>
        </Field>
        <Field label={t('Date and time')}><DateTimeInput value={form.datetime} onChange={(datetime) => set({ datetime })} /></Field>
        {/* What it went on first (a category and what in it), then the note. */}
        {!form.opening && form.sign < 0 && <BoughtFields ctx={ctx} category={form.category} product={form.product} onChange={set} foodFirst />}
        {/* Money in, in a bucket of one person's: maybe what it pays back (counted off that category's spending). */}
        {!form.opening && form.sign > 0 && !severalIn(buckets, form.bucketId) && (
          <>
            <BoughtFields ctx={ctx} category={form.category} product={form.product} onChange={set} />
            {form.category && <p className="small muted">{t('Paid back: counted off this category’s spending.')}</p>}
          </>
        )}
        <Field label={t('Note')}><input value={form.note} placeholder={t('What for…')} onChange={(e) => set({ note: e.target.value })} /></Field>
        <label className="switch-row">
          <input type="checkbox" role="switch" className="switch" checked={!!form.opening} onChange={(e) => set({ opening: e.target.checked })} />
          <span>{t('Opening balance')}<small className="muted"> · {t('what it held before you tracked it: not income or spending')}</small></span>
        </label>
        {!form.opening && form.sign > 0 && severalIn(buckets, form.bucketId) && <PooledSwitch value={!!form.pooled} onChange={(pooled) => set({ pooled })} />}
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
  const [changing, setChanging] = useState(null) // the entry being changed
  const [settling, setSettling] = useState(false)
  const [syncError, setSyncError] = useState(null)
  useEyes()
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
  const shown = isShown(bucket.id)
  return (
    <Screen title={bucket.name} subtitle={[members.map((m) => m.name).join(', '), bucket.archived && t('archived')].filter(Boolean).join(' · ')}
      right={(
        <span className="topbar-actions">
          <EyeButton shown={shown} label={t('“{name}”’s amounts', { name: bucket.name })} onClick={() => toggleBucket(bucket.id)} />
          <button className="icon" onClick={() => setEditing(true)} aria-label={t('Edit bucket')} title={t('Edit bucket')}><EditIcon /></button>
        </span>
      )}>
      <div className="bucket-top">
        {shownBalances(bucket, entries).map(([c, v]) => <p key={c} className={`bucket-total ${shown ? signClass(v) : ''}`}><b>{shownMoney(v, shown)}</b> {c}</p>)}
        {several && (
          <div className="bucket-people small" aria-label={t('Whose it is')}>
            {members.map((m) => {
              const own = Object.entries(standing).map(([c, mm]) => [c, mm.get(m.id) ?? 0]).filter(([, v]) => Math.abs(v) >= 0.005)
              return (
                <span key={m.id}><b>{m.name}</b>{' '}
                  {own.length ? own.map(([c, v], i) => <span key={c} className={shown ? signClass(v) : ''}>{i > 0 && ', '}{shownMoney(v, shown)} {c}</span>) : shownMoney(0, shown)}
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
        <Settle settle={settling ? settlement(standing) : []} pending={pending} bucketId={bucket.id} me={user.id} name={name} shown={shown} />
      )}
      <ul className="list in-out">
        <li className="add" onClick={() => setSheet('in')}>+ {t('in')}</li>
        <li className="add" onClick={() => setSheet('out')}>− {t('out')}</li>
      </ul>
      <ol className="money-history">
        {history.map((e) => <HistoryRow key={e.id} e={e} history={history} name={name} shown={shown} onEdit={canEdit(e, bucket) ? () => setChanging(e) : null} />)}
        {!history.length && <li className="muted">{t('Nothing in or out yet.')}</li>}
      </ol>
      {editing && <BucketEditor bucket={bucket} user={user} asked={asks.has(user.id)} onClose={() => setEditing(false)} />}
      {(sheet === 'in' || sheet === 'out') && <EntrySheet bucketId={bucket.id} sign={sheet === 'in' ? 1 : -1} onClose={() => setSheet(null)} />}
      {sheet === 'gift' && <GiftSheet bucket={bucket} by={user.id} onClose={() => setSheet(null)} />}
      {changing && <EntrySheet entry={changing} onClose={() => setChanging(null)} />}
    </Screen>
  )
}

/**
 * Who owes whom: the payments that would even things up (the payer, if it's the user, says they paid it), and the
 * payments waiting for their payee to confirm them.
 */
function Settle({ settle, pending, bucketId, me, name, shown }) {
  return (
    <div className="settle">
      {settle.map((p) => (
        <div key={`${p.currency} ${p.from} ${p.to}`} className="settle-row">
          <span>{t('{from} pays {to}', { from: name(p.from), to: name(p.to) })} <b>{shownMoney(p.value, shown)} {p.currency}</b></span>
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
          <span>{t('{from} paid {to}', { from: name(e.by), to: name(e.to) })} <b>{shownMoney(e.value, shown)} {e.currency}</b>
            {e.to !== me && <small className="muted"> · {t('waiting for {name} to confirm', { name: name(e.to) })}</small>}</span>
          {e.to === me && <button onClick={() => confirmPayment(e)}>{t('Confirm')}</button>}
        </div>
      ))}
    </div>
  )
}

/**
 * A history entry as shown: {delta: {text, cls (pos | neg | '')}, what, price, meta (when · who · cancelled),
 * cancelled, cancelling, canCancel}. `name`: a person's name by id; `shown`: false hides its amounts (an eye shut).
 */
export function historyLine(e, history, name, shown = true) {
  const cancelled = !!e.cancelledBy
  const target = e.cancels && history.find((x) => x.id === e.cancels)
  const price = unitPrice(e)
  // Both sides of a move in this history: an exchange within the bucket.
  const exchange = e.transfer && !e.cancels && history.some((x) => x.id !== e.id && !x.cancels && x.transfer?.id === e.transfer.id)
  const signed = (amount, currency) => (shown ? signedMoney(amount, currency) : `${amount < 0 ? '−' : '+'}${HIDDEN} ${currency}`)
  const describe = (x) => (x.kind ? markText(x, name) : `${signed(x.amount, x.currency)} ${when(x.datetime)}`)
  const what = e.cancels ? t('Cancels {what}', { what: target ? describe(target) : t('an entry') }) : e.kind ? markText(e, name) : [
    exchange ? t('exchange') : e.transfer && (e.amount < 0 ? t('to {name}', { name: e.transfer.counterpart ?? t('another bucket') }) : t('from {name}', { name: e.transfer.counterpart ?? t('another bucket') })),
    e.opening && t('opening balance'),
    boughtText(e),
    e.pooled && t('given to the bucket'),
    e.note,
  ].filter(Boolean).join(' · ')
  const delta = e.kind ? { text: e.value ? `${shownMoney(e.value, shown)} ${e.currency}` : '·', cls: '' }
    : e.cancels && target?.kind ? { text: '·', cls: '' }
      : { text: signed(e.amount, e.currency), cls: e.amount < 0 ? 'neg' : 'pos' }
  return {
    delta, what, price: price && shown ? `${money(price.price)} ${price.currency}/${price.per}` : null,
    meta: `${when(e.datetime)}${e.by ? ` · ${name(e.by)}` : ''}${cancelled ? ` · ${t('cancelled')}` : ''}`,
    cancelled, cancelling: !!e.cancels, canCancel: !e.cancels && !cancelled,
  }
}

function HistoryRow({ e, history, name, shown, onEdit }) {
  const l = historyLine(e, history, name, shown)
  return (
    <li className={`money-entry${l.cancelled ? ' cancelled' : ''}${l.cancelling ? ' cancelling' : ''}${onEdit ? ' editable' : ''}`}
      onClick={onEdit ?? undefined} title={onEdit ? t('Change the entry') : undefined}>
      <div className="money-entry-main">
        <span className={`money-delta ${l.delta.cls}`}>{l.delta.text}</span>
        <span className="money-what">
          {l.what}
          {l.price && <small className="muted"> · {l.price}</small>}
        </span>
        {l.canCancel && (
          <button className="icon trash" aria-label={t('Cancel this entry')} title={t('Cancel this entry')} onClick={(ev) => { ev.stopPropagation(); cancelEntry(e) }}>✕</button>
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
