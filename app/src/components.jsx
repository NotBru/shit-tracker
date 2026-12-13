import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { fold, getConfig, itemLabel, kindOf, madeText } from './db'
import { foodMatches, warmSearch } from './search'
import { kcalPer100 } from './calc'
import { today } from './time'
import { autoAmountDelta, calories, fmt, pmText } from './nutrients'
import { t } from './i18n'

// --- Current day -----------------------------------------------------------
// Today's logical day (see time.js), kept current: live queries only re-run on database changes, so screens that
// show "today" pass this as a dependency. Checked every 30 s and whenever the app comes back to the foreground
// (timers stall while a phone sleeps). Undefined until the config has loaded.

export function useToday() {
  const config = useLiveQuery(getConfig)
  const loaded = config != null
  const dayStart = config?.dayStart
  const [day, setDay] = useState()
  useEffect(() => {
    if (!loaded) return
    const check = () => setDay(today(dayStart))
    check()
    const timer = setInterval(check, 30_000)
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
    }
  }, [loaded, dayStart])
  return day
}

// --- Hash router -----------------------------------------------------------
// Hash routes keep the phone's back gesture working and need no server config.

export function useRoute() {
  const read = () => {
    const [path, qs = ''] = (location.hash.slice(1) || '/').split('?')
    return { parts: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs)) }
  }
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => setRoute(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export const go = (path) => (location.hash = path)
// Same, without adding a history entry (so back skips it).
export const replace = (path) => location.replace(`#${path}`)

/** ‹ / › for icon buttons. An SVG, not a text glyph: glyphs sit off-centre in a round button (font metrics). */
export function Chevron({ dir = 'left' }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="chevron">
      <path d={dir === 'left' ? 'M14.5 5.5 8 12l6.5 6.5' : 'M9.5 5.5 16 12l-6.5 6.5'} />
    </svg>
  )
}

/** Trash can for delete buttons; an SVG for the same reason as Chevron. */
export function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="chevron">
      <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />
    </svg>
  )
}

/** A list entry's 🗑, at its right (the li gets `with-trash`, its content a `list-body`): deletes without opening it. */
export function TrashButton({ onDelete }) {
  return (
    <button className="icon trash" aria-label={t('Delete')} title={t('Delete')}
      onClick={(e) => { e.stopPropagation(); onDelete() }}><TrashIcon /></button>
  )
}

/** Printer, for the food Info tab's nutrition label; an SVG for the same reason as Chevron. */
export function PrinterIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="chevron">
      <path d="M7 9V4h10v5M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17M7 14h10v6H7z" />
    </svg>
  )
}

export function BarcodeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="chevron">
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 8v8M11 8v8M13.5 8v8M16 8v8" />
    </svg>
  )
}

/** Hands a file to the phone's share sheet where it can take files, else downloads it. */
export async function saveFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return } catch { /* fall back to download */ }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function Screen({ title, subtitle, back = true, right, className = '', children }) {
  return (
    <div className={`screen ${className}`.trim()}>
      <header className="topbar">
        {back ? <button className="icon" onClick={() => history.back()} aria-label={t('Back')}><Chevron /></button> : <span />}
        <h1>{title}{subtitle && <small className="subtitle">{subtitle}</small>}</h1>
        {right ?? <span />}
      </header>
      <main>{children}</main>
    </div>
  )
}

// --- Form bits -------------------------------------------------------------

/**
 * Date and time as typed text, "YYYY-MM-DD HH:MM": a native datetime-local input would show the phone's locale
 * format instead. `value`/`onChange` use the datetime-local form ("YYYY-MM-DDTHH:MM"). onChange fires only for a
 * valid date; until then the field is marked invalid, and on blur it falls back to the last valid value. 📅 opens
 * the native picker (a hidden input).
 */
/** `blank`: a text shown greyed while it's empty (then empty is allowed: onChange('')). */
export function DateTimeInput({ value, onChange, blank }) {
  const shown = (v) => (v ?? '').replace('T', ' ')
  const [text, setText] = useState(shown(value))
  const pickerRef = useRef(null)
  useEffect(() => setText(shown(value)), [value])
  const parse = (t) => {
    const m = t.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/)
    if (!m) return null
    const [, y, mo, d, h, mi] = m.map(Number)
    const dt = new Date(y, mo - 1, d, h, mi)
    const ok = dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && h < 24 && mi < 60
    return ok ? `${m[1]}-${m[2]}-${m[3]}T${String(h).padStart(2, '0')}:${m[5]}` : null
  }
  const empty = (t) => blank != null && !t.trim()
  const valid = parse(text) != null || empty(text)
  return (
    <span className="datetime">
      <input value={text} inputMode="text" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder={blank ?? 'YYYY-MM-DD HH:MM'} className={valid ? '' : 'invalid'}
        onChange={(e) => { setText(e.target.value); const v = empty(e.target.value) ? '' : parse(e.target.value); if (v != null) onChange(v) }}
        onBlur={() => setText(shown(value))} />
      <button type="button" className="icon small" aria-label={t('Pick date and time')}
        onClick={(e) => { e.preventDefault(); const el = pickerRef.current; el.showPicker ? el.showPicker() : el.focus() }}>📅</button>
      <input ref={pickerRef} type="datetime-local" className="hidden-date" tabIndex={-1} aria-hidden="true" value={value ?? ''}
        onChange={(e) => e.target.value && onChange(e.target.value)} />
    </span>
  )
}


export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

/** onKeyDown for a value field: Enter moves the cursor to `ref` (e.g. "add nutrient"), to type the next one. */
export const enterTo = (ref) => (e) => {
  if (e.key !== 'Enter' || !ref.current) return
  e.preventDefault()
  ref.current.focus()
}

/**
 * onKeyDown for a form's container: Enter in a box whose own handler didn't take it (no jump to another field, no
 * pick from a list) saves.
 */
export const enterSaves = (save) => (e) => {
  if (e.key !== 'Enter' || e.defaultPrevented || e.target.tagName !== 'INPUT' || e.nativeEvent.isComposing) return
  e.preventDefault()
  save()
}

/** Free-text unit, used where units are defined (database screens). */
export function UnitInput({ value, onChange, placeholder = t('unit') }) {
  return <input value={value ?? ''} placeholder={placeholder} autoCapitalize="none" onChange={(e) => onChange(e.target.value)} />
}

/** Error of an amount ("± Δ"). Blank = from the digits of `amount` (shown as the placeholder), or `auto` if given. */
/** `inputProps`: more for its box (the consumption form's prefilled boxes: Consumptions.jsx `prefill`). */
export function DeltaInput({ value, onChange, amount, unit, auto: given, inputProps }) {
  const auto = given !== undefined ? given : autoAmountDelta(amount ?? '', unit)
  return (
    <div className="delta">
      <span aria-hidden="true">±</span>
      <input inputMode="decimal" value={value ?? ''} placeholder={Number.isFinite(auto) ? String(auto) : t('auto')} aria-label="± Δ" onChange={(e) => onChange(e.target.value)} {...inputProps} />
    </div>
  )
}

/**
 * Entry error of a recipe's component (a fraction): a button showing it ("ε 10%"); tapped, it turns into a box,
 * saved on Enter or when leaving it (a blank or not a number keeps the old value).
 */
export function EntryErrorButton({ value, onChange }) {
  const [editing, setEditing] = useState(false)
  const pct = fmt(value * 100, 2)
  if (!editing) {
    return <button type="button" className="secondary entry-error" title={t("Entry error (0 if it's the product on the label)")}
      onClick={() => setEditing(true)}>ε {pct}%</button>
  }
  const done = (text) => {
    const x = Number(text.trim().replace(',', '.'))
    if (text.trim() && x >= 0) onChange(x / 100)
    setEditing(false)
  }
  return (
    <input className="entry-error" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} defaultValue={pct} aria-label={t('Entry error, %')}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => done(e.target.value)} />
  )
}

/**
 * Unit for a consumption: free text with autocomplete over the units the food converts to (`units`, own unit
 * first). Disabled until a food is picked. Typing filters the list; ↑/↓/Enter pick, Esc closes. `enterNext`: Enter
 * moves on to the next field. `inputProps`: more for its box.
 */
export function UnitCombo({ units, value, onChange, enterNext, inputProps }) {
  const [open, setOpen] = useState(false)
  const inputRef = useRef(null)
  const q = (value ?? '').trim().toLowerCase()
  // While the text is exactly one of the units, show them all (it was just picked or prefilled), that one first:
  // it's the highlighted row, so Enter keeps what was typed.
  const matches = !units ? [] : units.includes(q) ? [q, ...units.filter((u) => u !== q)] : units.filter((u) => u.includes(q))
  const nav = useListNav(matches.length, (i, byEnter) => {
    onChange(matches[i])
    setOpen(false)
    if (byEnter && enterNext) focusNextField(inputRef.current)
  }, () => setOpen(false))
  if (!units) return <input disabled placeholder={t('pick a food first')} />
  return (
    <div className="picker">
      <input ref={inputRef} value={value ?? ''} placeholder={units[0] ?? t('unit')} autoCapitalize="none" autoComplete="off"
        {...inputProps}
        onFocus={(e) => { setOpen(true); nav.reset(); e.target.select(); inputProps?.onFocus?.(e) }}
        onBlur={() => setOpen(false)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); nav.reset() }}
        {...nav.inputProps} />
      {open && (
        <ul className="picker-list" ref={nav.listRef}>
          {matches.map((u, i) => <li key={u} {...nav.itemProps(i)}>{u}</li>)}
          {!matches.length && <li className="muted">{t('No conversion to “{unit}” for this food', { unit: value })}</li>}
        </ul>
      )}
    </div>
  )
}

// --- Phone or computer ---------------------------------------------------------
// A computer is a device whose main pointer is precise (a mouse or trackpad); a phone's is a finger. A laptop with a
// touchscreen counts as a computer; a tablet as a phone. Follows a change (a mouse plugged into a tablet).

const FINE = typeof matchMedia === 'function' ? matchMedia('(pointer: fine)') : null

export function useComputer() {
  const [fine, setFine] = useState(!!FINE?.matches)
  useEffect(() => {
    if (!FINE) return
    const on = () => setFine(FINE.matches)
    FINE.addEventListener('change', on)
    return () => FINE.removeEventListener('change', on)
  }, [])
  return fine
}

/**
 * A dropdown over `options` ([{value, label, group?}]): the native one on a phone; on a computer a text box that
 * shows the choice and, on focus, every option, the current one highlighted. Typing filters them as the other
 * pickers do (every word, accents ignored, the group's name counts); ↑/↓/Enter pick, Esc or leaving keeps the choice.
 * `enterNext`: Enter moves on to the next field.
 */
export function Select({ value, options, onChange, enterNext, ...props }) {
  const computer = useComputer()
  const [query, setQuery] = useState(null) // null = closed
  const inputRef = useRef(null)
  const words = fold(query ?? '').split(/\s+/).filter(Boolean)
  const matches = options.filter((o) => words.every((w) => fold(`${o.label} ${o.group ?? ''}`).includes(w)))
  const nav = useListNav(matches.length, (i, byEnter) => {
    onChange(matches[i].value)
    byEnter && enterNext ? focusNextField(inputRef.current) : inputRef.current.blur()
  }, () => inputRef.current.blur())

  if (!computer) {
    const groups = [...new Set(options.map((o) => o.group))]
    const opt = (o) => <option key={o.value} value={o.value}>{o.label}</option>
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} {...props}>
        {groups.map((g) => (g == null
          ? options.filter((o) => o.group == null).map(opt)
          : <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map(opt)}</optgroup>))}
      </select>
    )
  }
  const selected = options.find((o) => o.value === value)
  return (
    <div className="picker">
      <input ref={inputRef} value={query ?? selected?.label ?? ''} autoComplete="off" {...props}
        onFocus={(e) => { setQuery(''); nav.reset(Math.max(0, options.indexOf(selected))); e.target.select() }}
        onBlur={() => setQuery(null)}
        onChange={(e) => { setQuery(e.target.value); nav.reset() }}
        {...nav.inputProps} />
      {query !== null && (
        <ul className="picker-list" ref={nav.listRef}>
          {matches.map((o, i) => (
            <li key={o.value} {...nav.itemProps(i)}>
              {o.label}{o.group && <small className="muted"> · {o.group}</small>}
            </li>
          ))}
          {!matches.length && <li className="muted">{t('No match')}</li>}
        </ul>
      )}
    </div>
  )
}

export function AttributesEditor({ value = [], onChange }) {
  const set = (i, j, v) => onChange(value.map((row, k) => (k === i ? (j === 0 ? [v, row[1]] : [row[0], v]) : row)))
  return (
    <div className="attrs">
      {value.map(([k, v], i) => (
        <div className="row" key={i}>
          {/* Not capitalized: keys and values are mostly lowercase ("size: small"). */}
          <input placeholder={t('key')} autoCapitalize="none" value={k} onChange={(e) => set(i, 0, e.target.value)} />
          <input placeholder={t('value')} autoCapitalize="none" value={v} onChange={(e) => set(i, 1, e.target.value)} />
          <button className="icon" onClick={() => onChange(value.filter((_, k2) => k2 !== i))} aria-label={t('Remove')}>×</button>
        </div>
      ))}
      <button type="button" className="link" {...pressable(() => onChange([...value, ['', '']]), { focusOnClick: true })}>{t('+ attribute')}</button>
    </div>
  )
}

/**
 * Props for an "+ add" control at the end of its list (a list's "+ add" row, "+ attribute"): reached with Tab, Enter
 * or Space presses it. Pressed from the keyboard, the cursor then goes to the first empty box of the row it added (the
 * control's sibling before it; its first box if none is empty: a unit's "1" is filled in, its name isn't).
 * `focusOnClick`: a click does that too. `scrollUp`: the new row is then scrolled to the top, so a dropdown opening
 * under its box has room (after the on-screen keyboard is up).
 */
export const pressable = (onPress, { focusOnClick, scrollUp } = {}) => {
  const press = (e) => {
    const list = e.currentTarget.parentElement
    onPress()
    setTimeout(() => {
      const row = [...list.children].at(-2)
      const boxes = [...(row?.querySelectorAll('input') ?? [])]
      ;(boxes.find((b) => !b.value) ?? boxes[0])?.focus()
      if (row && scrollUp) setTimeout(() => row.scrollIntoView({ block: 'start' }), 300)
    })
  }
  return {
    role: 'button',
    tabIndex: 0,
    onClick: focusOnClick ? press : onPress,
    onKeyDown: (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      press(e)
    },
  }
}

/** Focuses the first text box, dropdown or text area after `el` on its sheet or screen, or just leaves `el` if none. */
export function focusNextField(el) {
  const fields = el.closest('.sheet, .screen')?.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]):not(:disabled), select:not(:disabled), textarea:not(:disabled)') ?? []
  const next = [...fields].find((f) => el.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING && f.offsetParent !== null)
  next ? next.focus() : el.blur()
}

/**
 * Keyboard navigation for an autocomplete list: ↑/↓ move, Enter picks, Esc closes. `onPick(i, byEnter)`.
 * Spread `inputProps` on the input; use `itemProps(i)` on each option and `listRef` on the list.
 */
export function useListNav(count, onPick, onClose) {
  const [active, setActive] = useState(0)
  const listRef = useRef(null)
  const current = Math.max(0, Math.min(active, count - 1))
  useEffect(() => {
    listRef.current?.children[current]?.scrollIntoView({ block: 'nearest' })
  }, [current])
  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(current + 1, count - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(current - 1, 0)) }
    else if (e.key === 'Enter' && count > 0) { e.preventDefault(); onPick(current, true) }
    else if (e.key === 'Escape') onClose()
  }
  return {
    listRef,
    reset: (i = 0) => setActive(i),
    inputProps: { onKeyDown },
    itemProps: (i) => ({
      className: i === current ? 'active' : '',
      onMouseEnter: () => setActive(i),
      onMouseDown: (e) => { e.preventDefault(); onPick(i) },
    }),
  }
}

/**
 * One search box over every food: ingredients, recipes and concoctions are interchangeable,
 * so the picker never asks which kind you want.
 */
/** `enterNext`: picking with Enter moves on to the next field (focusNextField) instead of leaving the box.
 * `onCreate(text)`: if given, a + beside the box, to make a new food from what's typed.
 * `oldBefore` (ISO time): if given, concoctions made before it go last, after every other food.
 * `show(item)`: if given, only foods it accepts are listed.
 * CIQUAL's and USDA's foods (`ctx.generic()`) come after the user's own, once something is typed. */
export function ItemPicker({ ctx, value, onChange, exclude, onCreate, onRegister, oldBefore, show, enterNext }) {
  const [query, setQuery] = useState(null) // null = closed
  const inputRef = useRef(null)
  // Each match's energy per 100 g (Config: searchKcal).
  const perHundred = useLiveQuery(getConfig)?.searchKcal
  const selected = value != null ? ctx.items.get(value) : null
  useEffect(() => warmSearch(ctx), [ctx])
  // Not again on arrow keys or hovering a match, only when what's typed (or the foods offered) changes.
  const matches = useMemo(() => foodMatches(ctx, query, { exclude, oldBefore, show }), [ctx, query, exclude, oldBefore, show])
  const nav = useListNav(matches.length, (i, byEnter) => {
    onChange(matches[i][0].id)
    byEnter && enterNext ? focusNextField(inputRef.current) : inputRef.current.blur()
  }, () => inputRef.current.blur())

  return (
    <div className="picker">
      <div className="picker-box">
        <input
          ref={inputRef}
          value={query ?? (selected ? itemLabel(selected) : '')}
          placeholder={t('Search foods…')}
          onFocus={(e) => { setQuery(''); nav.reset(); e.target.select() }}
          onBlur={() => setQuery(null)}
          onChange={(e) => { setQuery(e.target.value); nav.reset() }}
          {...nav.inputProps}
        />
        {/* mousedown kept from blurring the box, so what's typed is still there on click. */}
        {onCreate && <button type="button" className="icon plus" aria-label={t('New food')} onMouseDown={(e) => e.preventDefault()} onClick={() => onCreate((query ?? '').trim())}>+</button>}
      </div>
      {/* mousedown kept from blurring the box, as the +: what's typed names the new food.
          Right under the box, above the matches: there when nothing matches. */}
      {onRegister && <button type="button" className="link register-food" onMouseDown={(e) => e.preventDefault()}
        onClick={() => onRegister((query ?? '').trim())}>{t('+ register food')}</button>}
      {/* The box holds text only, so a picked concoction's made-at time sits under it. */}
      {query === null && <MadeTag item={selected} />}
      {query !== null && (
        <ul className="picker-list" ref={nav.listRef}>
          {matches.map(([it, label], i) => (
            <li key={it.id} {...nav.itemProps(i)}>
              {label}
              {kindOf(it) === 'recipe' && <small className="muted"> · {t('recipe')}</small>}
              {perHundred && <PerHundred ctx={ctx} id={it.id} />}
              <MadeTag item={it} />
            </li>
          ))}
          {!matches.length && <li className="muted">{t('No match')}</li>}
        </ul>
      )}
    </div>
  )
}

/** A food's energy per 100 g (or ml) in a search's list. */
function PerHundred({ ctx, id }) {
  const text = kcalPer100(ctx, id)
  return text ? <small className="muted nowrap"> · {text}</small> : null
}

/** A concoction's made-at time as a tag (nothing for other foods). Kept out of the label, which is name, brand and
 * attributes only. */
export function MadeTag({ item }) {
  const text = madeText(item)
  return text ? <span className="tag made">{text}</span> : null
}

/**
 * Text box with autocomplete over `options` (nutrients not shown yet). Tap a suggestion, or Enter for the first one.
 * `inputRef` lets a value field send the cursor back here (Enter).
 */
export function NutrientAdder({ options, onAdd, inputRef }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const q = text.trim().toLowerCase()
  const words = q.split(/\s+/).filter(Boolean)
  // Every typed word must appear ("vit b" -> Vitamin B1…); labels starting with the text come first.
  const matches = options
    .filter((n) => words.every((w) => n.label.toLowerCase().includes(w)))
    .sort((a, b) => b.label.toLowerCase().startsWith(q) - a.label.toLowerCase().startsWith(q))
  const nav = useListNav(matches.length, (i) => {
    onAdd(matches[i].key)
    setText('')
    nav.reset()
  }, () => setOpen(false))
  return (
    <div className="picker">
      <input ref={inputRef} className="add-nutrient" value={text} placeholder={t('+ add nutrient…')}
        onFocus={(e) => {
          setOpen(true)
          // Keep the suggestions above the on-screen keyboard.
          const el = e.target
          setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300)
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => { setText(e.target.value); setOpen(true); nav.reset() }}
        {...nav.inputProps} />
      {open && (
        <ul className="picker-list" ref={nav.listRef}>
          {matches.map((n, i) => (
            <li key={n.key} {...nav.itemProps(i)}>
              {n.label} <small className="muted">{n.unit}</small>
            </li>
          ))}
          {!matches.length && <li className="muted">{t('No match')}</li>}
        </ul>
      )}
    </div>
  )
}

/** "P 12 · F 5 · C 30 · 230 kcal" line; with `deltas`, each value also shows its interval ("P 12 ±1 · …"). */
export function MacroLine({ nutrients, ok = true, deltas = false }) {
  if (!ok) return <span className="macros warn">{t("can't compute (unit conversion missing?)")}</span>
  const v = (k) => nutrients[k]?.value ?? 0
  const kcal = calories(nutrients)
  const pm = (n, digits) => deltas && n && <small className="pm"> {pmText(n, digits)}</small>
  return (
    <span className="macros">
      <b className="c-prot">{t('P')} {fmt(v('proteins'))}{pm(nutrients.proteins)}</b> ·{' '}
      <b className="c-fat">{t('F')} {fmt(v('fat'))}{pm(nutrients.fat)}</b> ·{' '}
      <b className="c-carb">{t('C')} {fmt(v('carbohydrates'))}{pm(nutrients.carbohydrates)}</b> ·{' '}
      <b className="c-kcal">{kcal.estimated ? '~' : ''}{fmt(kcal.value, 0)}{pm(kcal, 0)} kcal</b>
    </span>
  )
}
