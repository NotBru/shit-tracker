// What the Android app's native screens ask the web app's logic for (through bridge.js). Each view returns what its
// screen shows, as plain JSON: texts already formatted and links as routes, so the Kotlin side only lays it out and
// no logic is copied there. One function per native screen; the web screen it replaces uses the same modules.
import { liveQuery } from 'dexie'
import { DEFAULT_EXPIRY_DAYS, NOTE_DAYS, conflictingFoods, db, expiresAt, exportAll, makeId, getConfig, getCurrentUser, importAll, itemLabel, kindOf, madeText } from '../db'
import { NUTRIENTS, amountText, autoAmountDelta, calories, digitsOfTotal, fmt, normalizeNumber, pmText, rangeLabel, rangeText } from '../nutrients'
import { bounds, getCoverage, sdOf, setCoverage, zero } from '../stats'
import { ROLLING, WINDOWS, WINDOW_NAMES, addDays, dayBounds, daysBetween, formatDateTime, prettyDay, toDateStr, toLocalInput, today, versionStamp } from '../time'
import { energySplit } from '../energy'
import { nutrientRows } from '../screens/FoodInfo'
import { baseAmount, concoctionsLeft, consumptionNutrients, kcalPer100, loadContext, nutrientsFor, resolve, span, targetBar, unitFactorSpan, unitsFor, usedUp } from '../calc'
import { DEFAULT_ENTRY_ERROR, categoryName } from '../errors'
import { foodListMatches, foodMatches, warmSearch } from '../search'
import * as cf from '../consumptionForm'
import { deleteNote as dropNote, leftText, saveNote as putNote, shrink } from '../notes'
import Dexie from 'dexie'
import * as ff from '../foodForm'
import * as forms from '../forms'
import { BUILTIN_FIELDS, lookalike, nameKey, nameMatches } from '../body'
import { DEFAULT_CONFIG, fold, searchText, setCurrentUser, setExerciseCompare as setExerciseCompareRow, setLanguage as setLanguageRow, setTracker as setTrackerRow } from '../db'
import { TRACKERS, trackerName } from '../screens/Home'
import * as ex from '../exercise'
import { matches as exerciseMatches } from '../screens/Exercises'
import { renameRefs } from '../formula'
import { clearPendingDraft, isBarcode, offDraft, offProductDraft, peekPendingDraft, searchOff, setPendingDraft, sourceLabel } from '../external'
import { ROWS } from '../dashboard'
import { USER_DB, exploreDbs, exploreFoods } from '../explore'
import * as bd from '../breakdown'
import { drawLabel, labelChoices, labelFileName, labelFor } from '../label'
import { pieModel, piePalette, pieReadout as readPie, pieScene as scenePie, rgbOf } from '../pie'
import * as gr from '../graphs'
import { barFor, barNotes, exportFileName, fillEnd, fillPieces, ghostFor, hasMean, loadDashboard, statusMark, windowTitle } from '../dashboard'
import * as bk from '../backup'
import { conflictLabelShown, getState, status } from '../backup'
import { differingFields } from '../sync'
import qrcode from 'qrcode-generator'
import { TABLE_NAMES, rowLabel, shownValue, statusText } from '../screens/Backup'
import ES from '../es'
import * as mo from '../money'
import * as ms from '../moneyShare'
import { historyLine, pendingPayments, personFrom, receivedAmount, signClass, swappedPrice } from '../screens/Money'
import * as ml from '../moneyLock'
import { COMPARE, loadExerciseDash } from '../exerciseDash'
import { DEFAULT_STOP, bestSetRows, signed as signedDiff, when as sessionWhen } from '../screens/ExerciseDash'
import { LANGS, getLang, plural, setLang, t } from '../i18n'

// Texts are the web screens' own, through i18n.js t() with the same English keys, so es.js translates both.
const finite = (x) => (Number.isFinite(x) ? x : null)

// The energy pie of the last homescreen view (its `pie.id`): pieScene and pieReadout draw and read that one.
let lastPie = null
let pieSeq = 0

/**
 * The homescreen (screens/Home.jsx): `query` is its route's (`win`, `day`). Its top bar (the tracker dropdown and
 * the rest), then the tracker's: food's dashboard, body's 7-day averages; the others nothing yet.
 */
export async function home(query = {}) {
  const config = await getConfig()
  setCoverage(config.coverage) // as App does (main.jsx) before any screen draws
  const tracker = TRACKERS.some(([k]) => k === config.tracker) ? config.tracker : 'food'
  const top = {
    tracker,
    trackers: TRACKERS.map((tr) => ({ key: tr[0], name: trackerName(tr) })),
    user: (await getCurrentUser()).name,
    version: config.showVersion ? `v${versionStamp(__BUILT_AT__)}` : null,
  }
  if (tracker === 'body') {
    const { weeks, maint } = await forms.loadBody(today(config.dayStart))
    return { ...top, body: bodySummary(weeks, maint) }
  }
  if (tracker === 'exercise') return { ...top, exercise: await exerciseHome(config) }
  if (tracker === 'money') return { ...top, money: await moneyHome() }
  if (tracker !== 'food') return top
  const day = today(config.dayStart)
  const win = WINDOWS.includes(query.win) ? query.win : WINDOWS[0]
  const winIdx = WINDOWS.indexOf(win)
  // As in Home.jsx: the day shown is at most tomorrow; today is no `day` at all.
  const inRange = (d) => d && d !== day && d <= addDays(day, 1)
  const picked = inRange(query.day) ? query.day : undefined
  const back = picked ? daysBetween(picked, day) : 0
  const view = (w, d) => {
    const qs = new URLSearchParams({ ...(w !== WINDOWS[0] && { win: w }), ...(inRange(d) && { day: d }) }).toString()
    return `/${qs ? `?${qs}` : ''}`
  }
  const data = await loadDashboard({ win, day, picked })
  const otherDay = win === 'daily' && back !== 0 ? data.first : null
  const rows = data.rows.map((r) => {
    const val = r.key === 'energy' ? calories(data.total) : data.total[r.key] ?? zero()
    const range = data.targets[r.key]
    // Bars: every number a note on the bar (dashboard.js barNotes); a row without a target gets a scale too.
    const notes = data.style === 'bars' ? barNotes(r, val, range) : null
    const bar = notes ? notes.bar : barFor(r, val, range)
    const ghost = ghostFor(r, val, range, data.adj)
    const note = (n) => ({ ...n, at: finite(n.at) })
    const left = r.key === 'energy' && Number.isFinite(range?.max) ? range.max - bounds(val)[1] : null
    return {
      key: r.key, label: r.label, unit: r.unit, color: r.cls,
      value: `${val.estimated ? '~' : ''}${fmt(val.value, digitsOfTotal(val))}`,
      pm: pmText(val, Math.max(1, digitsOfTotal(val))),
      err: sdOf(val) > 0 ? rangeText(val, digitsOfTotal(val)) : '',
      bar: bar && {
        status: bar.status, dummy: !!bar.dummy, minAt: finite(bar.minAt), maxAt: finite(bar.maxAt), fill: finite(bar.fill),
        end: finite(fillEnd(bar)), pieces: fillPieces(bar), mean: hasMean(bar),
      },
      ghost: ghost && ghost.to > ghost.from ? ghost : null,
      rangeLine: bar && !bar.dummy ? `${rangeLabel(range)} ${r.unit} ${statusMark(bar.status)}` : '',
      budget: left == null ? null : { text: `${left < 0 ? '−' : ''}${fmt(Math.abs(left), 0)}`, over: !(left > 0) },
      notes: notes && {
        top: notes.top.map(note), bottom: notes.bottom.map(note),
        budget: notes.budget && { ...notes.budget, from: finite(notes.budget.from), to: finite(notes.budget.to) },
      },
      open: `/breakdown/${r.key}?from=${data.first}&to=${data.last}&win=${win}`,
    }
  })
  lastPie = data.pie ? { model: pieModel(data.targets), val: calories(data.total), total: data.total, steps: data.steps, square: !!data.pieSquare, id: ++pieSeq } : null
  return {
    ...top,
    pie: lastPie && { id: lastPie.id, square: lastPie.square },
    win, winName: t(WINDOW_NAMES[win]), title: windowTitle(win, data.first, data.last, back), dots: WINDOWS.map((w) => w === win),
    daily: win === 'daily',
    prevWin: view(WINDOWS[(winIdx + WINDOWS.length - 1) % WINDOWS.length], picked),
    nextWin: view(WINDOWS[(winIdx + 1) % WINDOWS.length], picked),
    prevDay: view(win, addDays(picked ?? day, -1)),
    nextDay: back < 0 ? null : view(win, addDays(picked ?? day, 1)),
    todayView: back === 0 ? null : view(win),
    style: data.style,
    rows,
    summary: `${plural(data.count, '{n} consumption', '{n} consumptions')}${win !== 'daily' ? ` · ${plural(data.days, 'per day, over {n} day with consumptions', 'per day, over {n} days with consumptions')}` : ''}`,
    failed: data.failed > 0 ? t("{n} couldn't be computed", { n: data.failed }) : null,
    consumptions: `/consumptions${otherDay ? `?day=${otherDay}` : ''}`,
    addConsumption: `/consumptions?${otherDay ? `day=${otherDay}&` : ''}new`,
  }
}

/**
 * The last view's energy pie (pie.js pieScene) on `n` × `n` px, `k` px a dp; null when it's off. `full`: the kcal at
 * the edge, to read a tap with pieReadout.
 */
export function pieScene(n, k) {
  if (!lastPie) return null
  const style = getComputedStyle(document.documentElement)
  const pal = piePalette((name) => rgbOf(style.getPropertyValue(`--${name}`)))
  return { id: lastPie.id, ...scenePie({ ...lastPie, n, k, pal }) }
}

/** What the exercise dashboard compares (ExerciseDash.jsx): sessions, weeks or months; this device's own. */
export const setExerciseCompare = (by) => setExerciseCompareRow(by)

/** The homescreen's tracker (Home.jsx TrackerPicker): this device's own. Another than money locks Money (moneyLock.js). */
export function setTracker(key) {
  if (key !== 'money') ml.lock()
  return setTrackerRow(key)
}

/** The line under the pie for the ring at `kcal`: {bold, text}. */
export const pieReadout = (kcal) => (lastPie ? readPie(lastPie.model, lastPie.total, lastPie.steps, kcal) : null)

/** The sync icon (screens/Backup.jsx SyncStatus): its state (colour), what it means, and whether "Merge conflict" shows. */
export function syncStatus() {
  const s = getState()
  const st = status(s)
  return {
    state: st,
    text: `${statusText(s)} ${{ off: t('Tap to set it up.'), conflict: t('Tap to pick which to keep.') }[st] ?? t('Tap to open Backup.')}`,
    label: st === 'conflict' && conflictLabelShown() ? t('Merge conflict') : null,
  }
}

/** Before Export or Import (Home.jsx DataMenu): the users whose Money is locked, whose passwords come first; each box's label. */
export async function dataLocks() {
  const users = await db.users.toArray()
  return ml.lockedOf(users).map((u) => ({ id: u.id, label: users.length > 1 ? t('{name}’s password', { name: u.name }) : t('Password') }))
}

/** Whether `given` ({userId: password}) has the right password of every user whose Money is locked: the wrong one's id, or null. */
export async function dataUnlock(given) {
  const bad = ml.lockedOf(await db.users.toArray()).find((u) => !ml.rightPassword(u, given?.[u.id] ?? ''))
  return bad?.id ?? null
}

/** Export databases: the file's name and text. */
export const exportFile = async () => ({ name: exportFileName(), text: await exportAll() })

/** Import databases: merge the file's text into what's here, or replace everything with it. */
export const importFile = (text, merge) => importAll(text, { merge })

/** For the Replace confirmation (Home.jsx ImportSheet): whether a backup is set up, so other devices are replaced too. */
export const backupOn = () => !!getState()

// --- Shared bits --------------------------------------------------------------------------------------------

/**
 * The latest value of `load` (a Dexie read), kept current by a live query once first asked for: for calls made on
 * every keystroke (an editor's view, a food search), which would otherwise read every food each time. Not for
 * watched views: a live query only follows the reads made inside it.
 */
function cached(load) {
  let latest = null
  let sub = null
  return () => {
    if (!sub) {
      latest = new Promise((resolve, reject) => {
        sub = liveQuery(load).subscribe({
          next: (v) => { latest = Promise.resolve(v); resolve(v) },
          error: (e) => { sub = null; reject(e) },
        })
      })
    }
    return latest
  }
}
const ctxNow = cached(() => loadContext())
const logsNow = cached(() => db.logs.toArray())

/** components.jsx MacroLine: "P 12 · F 5 · C 30 · 230 kcal", each part in its colour; with `deltas`, its ±. */
export function macroLine(nutrients, ok = true, deltas = false) {
  if (!ok) return { ok: false, parts: [] }
  const v = (k) => nutrients[k]?.value ?? 0
  const kcal = calories(nutrients)
  const pm = (n, digits) => (deltas && n ? pmText(n, digits) : null)
  return {
    ok: true,
    parts: [
      { color: 'c-prot', text: `${t('P')} ${fmt(v('proteins'))}`, pm: pm(nutrients.proteins) },
      { color: 'c-fat', text: `${t('F')} ${fmt(v('fat'))}`, pm: pm(nutrients.fat) },
      { color: 'c-carb', text: `${t('C')} ${fmt(v('carbohydrates'))}`, pm: pm(nutrients.carbohydrates) },
      { color: 'c-kcal', text: `${kcal.estimated ? '~' : ''}${fmt(kcal.value, 0)}`, pm: pm(kcal, 0), after: ' kcal' },
    ],
  }
}

/** A food as a picker shows it: its label, "recipe", its made-at tag. */
const foodLabel = (it) => ({ id: it.id, label: itemLabel(it), recipe: kindOf(it) === 'recipe', made: madeText(it) || null })

/** Placeholder of a "± Δ" box (components.jsx DeltaInput): the error from the digits typed. */
const deltaPlaceholder = (amount, unit) => {
  const auto = autoAmountDelta(amount ?? '', unit)
  return Number.isFinite(auto) ? String(auto) : 'auto'
}

/**
 * The food picker's list for what's typed (components.jsx ItemPicker), each with its kcal per 100 g (`per100`) if the
 * config says so. `opts`: `exclude` (an id), `oldBefore`, and
 * for a consumption's picker `at` (its time) and `skipLog` (its id): concoctions eaten up or expired then are left out.
 */
export async function foodSearch(query, opts = {}) {
  const [ctx, logs, config] = await Promise.all([ctxNow(), logsNow(), getConfig()])
  let show
  if (opts.at !== undefined) {
    // As the editors' `show`: concoctions eaten up, or expired at `at`, left out; what the one being edited (a
    // consumption, `skipLog`, or a food, `skipItem`) took counted back in.
    const left = concoctionsLeft(ctx, logs, opts.skipLog ?? undefined, opts.skipItem ?? undefined)
    const at = new Date(opts.at ?? Date.now())
    const atIso = Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString()
    show = (it) => !it.madeAt || (expiresAt(it) > atIso && !usedUp(left.get(it.id)))
  }
  warmSearch(ctx)
  return foodMatches(ctx, query, { exclude: opts.exclude ?? undefined, oldBefore: opts.oldBefore, show })
    .map(([it]) => ({ ...foodLabel(it), per100: config.searchKcal ? kcalPer100(ctx, it.id) : null }))
}

// --- Consumptions -------------------------------------------------------------------------------------------

/** screens/Consumptions.jsx: a day's consumptions, newest first. `query`: its route's (`day`). */
export async function consumptions(query = {}) {
  const config = await getConfig()
  const day = query.day || today(config.dayStart)
  const [start, end] = dayBounds(day, config.dayStart)
  const user = await getCurrentUser()
  const logs = await db.logs.where('[userId+datetime]').between([user.id, start.toISOString()], [user.id, end.toISOString()], true, false)
    .reverse().toArray()
  const ctx = await loadContext()
  return {
    day, title: prettyDay(day), user: user.name,
    prev: `/consumptions?day=${addDays(day, -1)}`,
    next: `/consumptions?day=${addDays(day, 1)}`,
    rows: logs.map((c) => {
      const item = resolve(ctx, c.itemId)
      const n = consumptionNutrients(ctx, c)
      return {
        id: c.id,
        label: item ? itemLabel(item) : t('(deleted item)'),
        made: madeText(item) || null,
        line: `${toLocalInput(new Date(c.datetime)).slice(11)} · ${amountText(c.amount, c.amountText)}${c.amountDeltaAuto === false ? ` ±${c.amountDelta}` : ''} ${c.unit}`,
        macros: macroLine(n.nutrients, n.ok, true),
        open: `/consumptions/${c.id}`,
        ask: cf.deleteQuestion(c, item),
      }
    }),
  }
}

export const deleteConsumption = (id) => db.logs.delete(id)

const editorEvents = {
  pick: (st, id) => cf.pickItem(st, id),
  concoction: (st, on) => cf.toggleConcoction(st, on),
  component: (st, [i, id]) => cf.pickComponent(st, i, id),
  addComponent: (st) => ({ ...st.form, components: [...st.form.components, cf.emptyComponent()] }),
  removeComponent: (st, i) => ({ ...st.form, components: st.form.components.filter((_, j) => j !== i) }),
  max: (st) => cf.takeMax(st),
}

async function editorFor(args) {
  const config = await getConfig()
  let { consumption, form } = args
  if (!consumption) {
    consumption = args.id ? await db.logs.get(args.id) : cf.newConsumption(args.day || today(config.dayStart), config.dayStart, (await getCurrentUser()).id)
    if (!consumption) throw new Error(t('This consumption was deleted.'))
  }
  form ??= cf.initialForm(consumption)
  const [ctx, logs] = await Promise.all([ctxNow(), logsNow()])
  // The food picker's first letter shouldn't wait for the reference foods to be made (search.js).
  warmSearch(ctx)
  let st = cf.editorState(ctx, logs, consumption, form, config.dayStart)
  if (args.event) {
    const [name, arg] = args.event
    st = cf.editorState(ctx, logs, consumption, editorEvents[name](st, arg), config.dayStart)
  }
  return st
}

/**
 * The consumption editor (Consumptions.jsx ConsumptionEditor). `args`: to open it, `id` (a stored consumption) or
 * `day` (a new one on it); then `consumption` and `form` as this returned them, the form as typed since, and maybe an
 * `event` ([name, arg] of editorEvents) that changes it. Returns the consumption, the form and what to show.
 */
export async function consumptionEditor(args) {
  const st = await editorFor(args)
  const { form, consumption } = st
  const picked = (id, ctx) => {
    const it = id != null ? resolve(ctx, id) : null
    return it ? foodLabel(it) : null
  }
  const units = cf.unitsOf(st)
  const detail = st.preview?.ok ? cf.detailRows(st.preview.nutrients).map(({ key, label, unit }) => {
    const n = st.preview.nutrients[key]
    return { label, value: fmt(n.value, 2), pm: pmText(n, 2), unit, missing: !!n.missing }
  }) : null
  return {
    consumption, form,
    view: {
      title: consumption.id ? t('Edit consumption') : t('New consumption'),
      isNew: !consumption.id,
      item: picked(form.itemId, st.ctx),
      amountLabel: form.concoction ? t('Amount eaten') : t('Amount'),
      amountPlaceholder: form.concoction ? t('all') : null,
      deltaPlaceholder: deltaPlaceholder(form.amount, st.unit),
      units,
      ownFood: st.ownFood,
      entryErrorPlaceholder: fmt(DEFAULT_ENTRY_ERROR * 100),
      expiryPlaceholder: String(DEFAULT_EXPIRY_DAYS),
      // Food (outside) / Food (homemade); the form's `spendCategory`, and `prefilled`: the boxes filled from the food's
      // last consumption (blanked when tapped).
      spendOptions: await mo.loadSpendCategoryOptions(),
      max: st.maxText ? t('Max: {amount} {unit} left', { amount: st.maxText, unit: st.rest.unit }) : null,
      preview: st.preview ? macroLine(st.preview.nutrients, st.preview.ok, true) : null,
      details: detail,
      components: form.concoction ? form.components.map((c, i) => ({
        item: picked(c.itemId, st.savedCtx),
        units: cf.componentUnits(st, c),
        deltaPlaceholder: deltaPlaceholder(c.amount, c.unit),
        entryError: fmt((c.entryError ?? DEFAULT_ENTRY_ERROR) * 100, 2),
        macros: st.componentNutrients[i] ? macroLine(st.componentNutrients[i].nutrients, st.componentNutrients[i].ok, true) : null,
      })) : [],
      total: st.total,
      save: form.concoction ? t('Add') : t('Save'),
      search: { oldBefore: st.oldBefore, at: form.datetime, skipLog: consumption.id ?? null },
    },
  }
}

/** Saves the editor's form: {alert}, {confirm} (then again with `confirmed`), or {done}. */
export async function saveConsumption(args, confirmed = false) {
  const st = await editorFor(args)
  const problem = cf.saveProblem(st, confirmed)
  if (problem) return problem
  await cf.save(st)
  return { done: true }
}

// --- Info screens -------------------------------------------------------------------------------------------
// Rich text as spans: {t, b (bold), m (muted), c (a colour: warn, kcal, …), small}.

/** FoodInfo.jsx Amount: "50 ±1 g · 49–51 (±2%)". */
export function amountSpans(value, lo, hi, unit, delta) {
  const d = delta ?? Math.max(hi - value, value - lo)
  return [
    { t: fmt(value, 2), b: true },
    { t: `${d > 0 ? ` ±${fmt(d, 2)}` : ` ${t('(exact)')}`} ${unit}` },
    ...(d > 0 ? [{ t: ` · ${fmt(lo, 2)}–${fmt(hi, 2)} (±${fmt((d / value) * 100, 1)}%)`, m: true }] : []),
  ]
}

/** EnergyChart.jsx: the donut's slices and centre, the legend and the note. */
export function energyChart(nutrients) {
  const { macros, total, totalN } = energySplit(nutrients)
  const registered = calories(nutrients)
  const pct = (x) => (total > 0 ? `${fmt((x / total) * 100, 0)}%` : '')
  return {
    total: fmt(total, 0),
    totalPm: `${pmText(totalN, 0)} kcal`,
    slices: macros.flatMap((m) => m.slices.filter((s) => s.kcal > 0).map((s) => ({
      label: s.label, tone: s.tone, shade: s.shade, share: total > 0 ? s.kcal / total : 0,
      kcal: fmt(s.kcal, 0), pct: total > 0 ? fmt((s.kcal / total) * 100, 0) : '0',
    }))),
    legend: macros.flatMap((m) => [
      { macro: true, label: m.label, tone: m.tone, shade: 1, g: `${fmt(m.g)} ${pmText(m.n)}`, kcal: `${fmt(m.kcal, 0)} ${pmText(m.kcalN, 0)}`, pct: pct(m.kcal) },
      ...(m.slices.length > 1 ? m.slices.map((s) => ({ macro: false, label: s.label, tone: s.tone, shade: s.shade, g: fmt(s.g), kcal: fmt(s.kcal, 0), pct: pct(s.kcal) })) : []),
    ]),
    note: (macros.some((m) => m.key === 'alcohol') ? t('From the grams: 9 kcal/g fat, 4 proteins and carbohydrates, 7 alcohol.') : t('From the grams: 9 kcal/g fat, 4 proteins and carbohydrates.'))
      + (!registered.estimated ? ` ${t('Registered energy: {kcal} kcal.', { kcal: `${fmt(registered.value, 0)} ${pmText(registered, 0)}` })}` : ''),
  }
}

/** FoodInfo.jsx NutrientTable: value ± interval, range and CV of every known nutrient. */
export function nutrientTable(nutrients) {
  const rows = nutrientRows(nutrients)
  return {
    rows: rows.map(([n, v]) => ({
      label: n.label, missing: !!v.missing, value: `${v.estimated ? '~' : ''}${fmt(v.value)}`, pm: pmText(v), unit: n.unit,
      range: rangeText(v, 1), cv: v.value > 0 ? `CV ${fmt((sdOf(v) / v.value) * 100, 1)}%` : '',
    })),
    missing: rows.some(([, v]) => v.missing),
  }
}

/** screens/ConsumptionInfo.jsx: one consumption, for exactly the amount eaten. `nutrient`: from a breakdown. */
export async function consumptionInfo(id, nutrient) {
  const [log, ctx] = await Promise.all([db.logs.get(id), loadContext()])
  if (!log) return { found: false }
  const item = resolve(ctx, log.itemId)
  const res = consumptionNutrients(ctx, log)
  const [, lo, hi] = span(log.amount, log.amountDelta)
  const list = [{ label: t('Amount eaten'), text: amountSpans(log.amount, lo, hi, log.unit, log.amountDelta || 0),
    sub: log.amountText && log.amountText !== String(log.amount) ? t('typed as {text}', { text: amountText(log.amount, log.amountText) }) : null }]
  if (item && !item.components?.length) {
    list.push({ label: t('Entry error'), text: [{ t: `${fmt((Number.isFinite(log.entryError) ? log.entryError : DEFAULT_ENTRY_ERROR) * 100, 2)}%` }] })
  }
  if (item) {
    list.push({ label: t('Food'), text: [{ t: itemLabel(item) }], tag: madeText(item) || null, more: `· ${t('info')} ›`,
      link: `/foods/${item.id}?tab=info${nutrient ? `&nutrient=${nutrient}` : ''}&log=${encodeURIComponent(log.id)}` })
  }
  return {
    found: true,
    itemId: item?.id ?? null, // its nutrition label (🖨)
    title: item ? itemLabel(item) : t('(deleted item)'),
    subtitle: formatDateTime(log.datetime),
    list,
    macros: macroLine(res.nutrients, res.ok, true),
    failed: !res.ok,
    energy: energyChart(res.nutrients),
    table: nutrientTable(res.nutrients),
  }
}

// --- Nutrition label (screens/LabelSheet.jsx: label.js labelChoices, labelFor, drawLabel) ------------------------

async function labelData(itemId, logId) {
  const ctx = await loadContext()
  const item = resolve(ctx, itemId) ?? (await db.items.get(itemId))
  const log = logId ? await db.logs.get(logId) : null
  return { ctx, item, log }
}

/** The label sheet of food `itemId`: its choices, where it starts and the food's units. `logId`: the consumption it
 * was opened from (null if none); `perText`, `perUnit`: the Info tab's amount. */
export async function labelSheet(itemId, logId, perText, perUnit) {
  const { ctx, item, log } = await labelData(itemId, logId)
  if (!item) return null
  const { presets, start } = labelChoices(item, log, { text: perText, unit: perUnit })
  return { presets, start, units: unitsFor(ctx, item.id) }
}

/** The label for `pick` ({key, text, unit}) as a PNG (base64) and its file name; null without an amount. */
export async function labelImage(itemId, logId, pick) {
  const { ctx, item, log } = await labelData(itemId, logId)
  if (!item) return null
  const label = labelFor(ctx, item, labelChoices(item, log, pick).eaten, pick)
  if (!label) return null
  return { png: drawLabel(label).toDataURL('image/png').split(',')[1], name: labelFileName(item.name || 'label', label.per) }
}

// --- Temp notes ---------------------------------------------------------------------------------------------
// Pictures go to the app as base64 JPEG (notePicture), once each: it keeps them. Picked ones come from the app as
// addresses it serves (the camera's shot, the gallery's files), are shrunk here as on the web, and wait in `staged`
// until the note is saved. The app doesn't wait for that before Save: a save waits for its pictures here (`picking`),
// so it can't come too early, nor be lost if the app moves on.

const staged = new Map() // key -> {blob, name}, or {error} if it couldn't be read as a picture
const picking = new Map() // key -> {promise, resolve}: settled once that picture is staged

function slot(key) {
  let s = picking.get(key)
  if (!s) {
    let resolve
    const promise = new Promise((r) => (resolve = r))
    picking.set(key, (s = { promise, resolve }))
  }
  return s
}

/**
 * screens/Notes.jsx: the user's notes of a tracker, newest first; `have` says whether a picture is on this device yet.
 * Each tracker has its own: exercise's carry `tracker`, food's have none (from before trackers).
 */
export async function notes(tracker = 'food') {
  const user = await getCurrentUser()
  const list = (await db.notes.where('[userId+datetime]').between([user.id, Dexie.minKey], [user.id, Dexie.maxKey]).reverse().toArray())
    .filter((n) => (n.tracker ?? 'food') === tracker)
  const have = new Set(await db.files.where('id').anyOf(list.flatMap((n) => n.pictures ?? [])).primaryKeys())
  return {
    user: user.name, userId: user.id,
    // A new note's start (Notes.jsx newNote).
    new: { userId: user.id, text: '', pictures: [], pictureNames: {}, ...(tracker !== 'food' && { tracker }) },
    keep: t("Deleted {n} days after they're made.", { n: NOTE_DAYS }),
    rows: list.map((n) => ({
      note: n, when: formatDateTime(n.datetime), title: t('Note of {when}', { when: formatDateTime(n.datetime) }), done: !!n.done, left: leftText(n), text: n.text ?? '',
      pics: (n.pictures ?? []).map((id) => ({ id, name: n.pictureNames?.[id] ?? null, have: have.has(id) })),
    })),
  }
}

/**
 * Pictures picked in the app: [{url, name, key}] (`key` the app's, so a save can name them before they're ready) ->
 * [{key, name, error?}], shrunk one at a time and waiting for the note's save.
 */
export async function notePick(files) {
  const out = []
  for (const f of files) {
    const key = f.key ?? makeId()
    let r
    try {
      const blob = await (await fetch(f.url)).blob()
      r = { blob: await shrink(Object.assign(blob, { name: f.name })), name: f.name || undefined }
    } catch (e) {
      r = { error: e.message }
    }
    staged.set(key, r)
    slot(key).resolve()
    out.push({ key, name: f.name || null, ...(r.error && { error: r.error }) })
  }
  return out
}

/** A picture (stored, or picked and not saved yet) as base64 JPEG; null if it isn't on this device yet. */
export async function notePicture(id) {
  const blob = staged.get(id)?.blob ?? (await db.files.get(id))?.blob
  if (!blob) return null
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
  return url.slice(url.indexOf(',') + 1)
}

/**
 * Saves a note: `pics` [{id, name}] stored or [{key, name}] picked, maybe still being shrunk (it waits for them).
 * `at`: when Save was tapped (ms), a new note's time. {alert} if there's nothing in it, or a picture couldn't be read
 * (the rest is saved).
 */
export async function saveNote(note, text, done, pics, at = Date.now()) {
  for (const p of pics) if (p.key) await slot(p.key).promise
  const bad = pics.filter((p) => p.key && !staged.get(p.key)?.blob)
  const kept = pics.filter((p) => !bad.includes(p))
  const failed = bad.map((p) => staged.get(p.key)?.error).filter(Boolean).join('\n')
  for (const p of bad) forget(p.key)
  if (!text.trim() && !kept.length) return { alert: failed || t('Write something or add a picture.') }
  await putNote({ ...note, datetime: note.datetime ?? new Date(at).toISOString() }, text, done,
    kept.map((p) => (p.key ? { key: p.key, blob: staged.get(p.key).blob, name: p.name ?? undefined } : { id: p.id, name: p.name ?? undefined })))
  for (const p of kept) if (p.key) forget(p.key)
  return failed ? { alert: failed } : { done: true }
}
const forget = (key) => {
  staged.delete(key)
  picking.delete(key)
}

export const deleteNote = async (note) => dropNote(note)

// --- Foods --------------------------------------------------------------------------------------------------

/** screens/Foods.jsx FoodList, for what's typed in its search box. */
export async function foods(query = '') {
  const ctx = await loadContext()
  // The reference foods made in idle time, before a search needs them (search.js).
  warmSearch(ctx)
  const conflicts = conflictingFoods(ctx.list)
  return {
    rows: foodListMatches(ctx, query).map(([r, label]) => {
      const [amt, unit] = baseAmount(r)
      const n = nutrientsFor(ctx, r.id, amt, unit)
      return {
        id: r.id, label, recipe: kindOf(r) === 'recipe', made: madeText(r) || null, conflict: conflicts.has(r.id), readOnly: !!r.readOnly,
        per: `${t('per')} ${r.amount > 0 ? amountText(amt, r.amountText) : amt}${r.amountDeltaAuto === false && r.amountDelta > 0 ? ` ±${r.amountDelta}` : ''} ${unit}`,
        macros: macroLine(n.nutrients, n.ok),
      }
    }),
  }
}

const foodEvents = {
  component: (st, [i, id]) => ff.pickComponent(st, i, id),
  auto: (st) => ff.autoAmount(st),
  addUnit: (st) => ({ ...st.form, units: [...st.form.units, ff.newUnit(st.form)] }),
  removeUnit: (st, i) => ({ ...st.form, units: st.form.units.filter((_, j) => j !== i) }),
  addComponent: (st) => ({ ...st.form, components: [...st.form.components, ff.newComponent()] }),
  removeComponent: (st, i) => ({ ...st.form, components: st.form.components.filter((_, j) => j !== i) }),
  // Optional nutrients only: the value cleared, so it's stored as NaN again (the app hides the row).
  removeNutrient: (st, key) => ({ ...st.form, nutrients: { ...st.form.nutrients, [key]: { text: '', delta: '' } } }),
  // Back from a new component made with "+": it's set as that component.
  created: (st, [i, id]) => ff.withCreated(st.ctx, st.form, i, id),
  unlink: (st) => ({ ...st.form, source: null }),
}

async function foodFor(args) {
  const config = await getConfig()
  const [ctx, logs] = await Promise.all([ctxNow(), logsNow()])
  const id = args.id
  const isNew = id === 'new'
  const rec = isNew ? null : /^(ciqual|fdc):/.test(id) ? ctx.items.get(id) ?? null : await db.items.get(id)
  if (!isNew && !rec) return { missing: true }
  const initial = rec?.readOnly ? null : rec
  let form = args.form
  if (!form) {
    // A new food may come prefilled from "Search external" (external.js's draft); a read-only (CIQUAL, USDA) food
    // prefills a new one: saving makes the copy.
    const prefill = isNew ? peekPendingDraft() : rec?.readOnly ? rec : null
    if (isNew && prefill) clearPendingDraft()
    form = ff.initialForm(initial ?? prefill, initial, args.name ?? undefined)
  }
  let st = ff.editorState(ctx, logs, form, initial, config.dayStart)
  if (args.event) st = ff.editorState(ctx, logs, foodEvents[args.event[0]](st, args.event[1]), initial, config.dayStart)
  return { st, rec, initial, copy: !!rec?.readOnly }
}

/**
 * The food editor (Foods.jsx FoodEditor and FoodForm). `args`: `id` (a food's, or "new"), `name` (a new one's),
 * then `form` as this returned it and typed since, `extraShown` (nutrients added and still empty), maybe an `event`
 * ([name, arg] of foodEvents). Returns the form and what to show.
 */
export async function foodEditor(args) {
  const { st, rec, initial, copy, missing } = await foodFor(args)
  if (missing) return { form: null, view: { missing: true } }
  const { form, ctx } = st
  const extraShown = args.extraShown ?? []
  const { shown, hidden } = ff.nutrientRowsShown(form, extraShown)
  const src = sourceLabel(form.source)
  const label = (id) => {
    const it = id != null ? resolve(ctx, id) : null
    return it ? foodLabel(it) : null
  }
  return {
    form,
    view: {
      missing: false,
      isNew: !initial && !copy,
      title: args.id === 'new' ? t('New food') : rec.name || t('Food'),
      copyNote: copy ? t('A {db} food, read-only: saving makes it a food of your own.', { db: rec.source?.db === 'fdc' ? 'USDA' : 'CIQUAL' }) : null,
      external: !initial && !copy ? `/foods/external${form.name.trim() ? `?q=${encodeURIComponent(form.name.trim())}` : ''}` : null,
      source: src ? { text: src.text, href: src.href } : null,
      units: form.units.map((u) => ({ fromPlaceholder: deltaPlaceholder(u.fromAmount, u.fromUnit), toPlaceholder: deltaPlaceholder(u.toAmount, u.toUnit) })),
      expiryPlaceholder: String(DEFAULT_EXPIRY_DAYS),
      components: form.components.map((c, i) => ({
        item: label(c.itemId),
        units: ff.componentUnits(ctx, c),
        deltaPlaceholder: deltaPlaceholder(c.amount, c.unit),
        entryError: fmt((c.entryError ?? DEFAULT_ENTRY_ERROR) * 100, 2),
        macros: st.componentNutrients[i] ? macroLine(st.componentNutrients[i].nutrients, st.componentNutrients[i].ok, true) : null,
      })),
      deltaPlaceholder: deltaPlaceholder(form.amount, form.unit),
      hasComponents: st.hasComponents,
      auto: !st.hasComponents ? null : st.total.problem ? { problem: t("Can't add up the components: {problem}", { problem: st.total.problem }) }
        : { text: `${t('sum of components:')} ${ff.round(st.total.value, 6)} ± ${ff.round(st.total.delta, 3)} ${st.totalUnit}` },
      previewLabel: `${t('Per {amount} {unit}:', { amount: st.amt, unit: st.unit })} `,
      preview: macroLine(st.preview.nutrients, st.preview.ok, true),
      nutrients: shown.map((n) => ({
        key: n.key, label: n.label, unit: n.unit, placeholder: n.default === 0 ? '0' : 'NaN', core: ff.CORE.includes(n.key),
        deltaPlaceholder: ff.nutrientDeltaPlaceholder(form.nutrients[n.key]?.text, n.default),
      })),
      adder: hidden.map((n) => ({ key: n.key, label: n.label, unit: n.unit })),
      category: ff.CATEGORY_OPTIONS.find((o) => o.value === form.category)?.label ?? t('Unknown'),
      // Its consumptions' default spend category (the form's `spendCategory`).
      spendOptions: await mo.loadSpendCategoryOptions(),
      sameId: initial ? ff.sameIdAs(ctx, initial) : null,
      canDelete: !!initial,
      search: { oldBefore: st.oldBefore, at: form.isMade ? form.madeAt : null, skipItem: initial?.id ?? null, exclude: initial?.id ?? null },
    },
  }
}

/** The category dropdown's options: [{value, label, group}]. */
export const categoryOptions = () => ff.CATEGORY_OPTIONS

/** Saves the food editor's form: {alert}, or {done, id}. */
export async function saveFood(args) {
  const { st, initial } = await foodFor(args)
  const problem = ff.saveProblem(st.form)
  if (problem) return { alert: problem }
  return { done: true, id: await ff.save(st.ctx, st.form, initial) }
}

export const deleteFood = (id) => db.items.delete(id)

/** screens/FoodInfo.jsx, the Info tab: the nutrients for `per` `perUnit` (null: the food's own amount). */
export async function foodInfo(id, per = null, perUnit = null, nutrient = null) {
  const ctx = await loadContext()
  const item = /^(ciqual|fdc):/.test(id) ? ctx.items.get(id) : await db.items.get(id)
  if (!item) return { missing: true }
  const [baseAmt, baseUnit, baseDelta] = baseAmount(item)
  const units = unitsFor(ctx, item.id)
  const perText = per ?? String(baseAmt)
  const unit = perUnit ?? units[0] ?? baseUnit
  const amount = Number(normalizeNumber(perText))
  const res = amount > 0 ? nutrientsFor(ctx, item.id, amount, unit, 0) : null
  const lead = ROWS.find((r) => r.key === nutrient) ?? NUTRIENTS.find((n) => n.key === nutrient)
  const components = (item.components ?? []).map((c, i) => {
    const sub = nutrientsFor(ctx, c.itemId, c.amount, c.unit, c.amountDelta)
    const v = lead && (lead.key === 'energy' ? calories(sub.nutrients) : sub.nutrients[lead.key])
    return { c, i, sub, v: sub.ok && v && Number.isFinite(v.value) ? v : null }
  })
  if (lead) components.sort((a, b) => (b.v?.value ?? -Infinity) - (a.v?.value ?? -Infinity))
  const list = []
  if (!item.components?.length) list.push({ label: t('Category'), text: [{ t: categoryName(item.category) }] })
  const [, blo, bhi] = span(baseAmt, baseDelta)
  list.push({ label: t('Nutrients are per'), text: amountSpans(baseAmt, blo, bhi, baseUnit, baseDelta) })
  for (const u of item.units ?? []) {
    const [f, lo, hi] = unitFactorSpan(u.fromUnit, u.toUnit, [u])
    list.push({
      label: !(u.fromAmount === 1 && !(u.fromDelta > 0))
        ? `${fmt(u.fromAmount, 2)}${u.fromDelta > 0 ? ` ±${fmt(u.fromDelta, 2)}` : ''} ${u.fromUnit} = ${fmt(u.toAmount, 2)}${u.toDelta > 0 ? ` ±${fmt(u.toDelta, 2)}` : ''} ${u.toUnit}` : null,
      text: [{ t: `1 ${u.fromUnit} = ` }, ...amountSpans(f, lo, hi, u.toUnit)],
    })
  }
  if (lead && components.length) list.push({ note: true, text: [{ t: t('Components by {nutrient}, largest first', { nutrient: lead.label.toLowerCase() }) }] })
  for (const { c, sub, v } of components) {
    const kcal = calories(sub.nutrients)
    const [, lo, hi] = span(c.amount, c.amountDelta)
    const child = resolve(ctx, c.itemId)
    list.push({
      label: child ? itemLabel(child) : t('(missing item)'), tag: madeText(child) || null,
      text: [...amountSpans(c.amount, lo, hi, c.unit, c.amountDelta || 0), { t: ` → ${sub.ok ? `${fmt(kcal.value, 0)} ${pmText(kcal, 0)} kcal` : t("can't compute")}`, m: true }],
      lead: !lead ? null : v ? [{ t: `${v.estimated ? '~' : ''}${fmt(v.value)}`, b: true }, { t: ` ${pmText(v)} ${lead.unit}`, m: true, small: true }] : [{ t: '–', b: true }, { t: ` ${lead.unit}`, m: true, small: true }],
    })
  }
  return {
    missing: false, per: perText, unit, units,
    energy: res?.ok ? energyChart(res.nutrients) : null,
    about: t(item.components?.length
      ? "Taken as exact; each range holds {pct}% of the probability. It includes how much a sample of each component varies (by category), how far the entry may be from what's eaten ({entry}%, set per consumption), the digits of its values and the error of every amount (under Amounts)."
      : "Taken as exact; each range holds {pct}% of the probability. It includes how much a sample of this food varies (by category), how far the entry may be from what's eaten ({entry}%, set per consumption), the digits of its values and the error of every amount (under Amounts).",
    { pct: fmt(getCoverage() * 100), entry: fmt(DEFAULT_ENTRY_ERROR * 100) }),
    failed: !!res && !res.ok,
    table: res ? nutrientTable(res.nutrients) : null,
    list,
  }
}

// --- Targets ------------------------------------------------------------------------------------------------

/** screens/Targets.jsx: the user's targets, latest first. */
export async function targets() {
  const user = await getCurrentUser()
  const list = await db.targets.where('userId').equals(user.id).reverse().sortBy('validFrom')
  const now = new Date().toISOString()
  const activeId = list.find((tg) => tg.validFrom <= now)?.id
  return {
    user: user.name,
    new: forms.newTarget(user.id, list[0]),
    rows: list.map((tg, i) => ({
      target: tg,
      from: t('From {when}', { when: formatDateTime(tg.validFrom) }),
      tag: tg.id === activeId ? 'active' : tg.validFrom > now ? 'upcoming' : null,
      tagText: tg.id === activeId ? t('active') : tg.validFrom > now ? t('upcoming') : null,
      until: i > 0 ? t('until {when}', { when: formatDateTime(list[i - 1].validFrom) }) : null,
      values: forms.targetText(tg),
    })),
  }
}

/** The target editor's start: its time as typed, its rows, and every nutrient (in order) for "+ add nutrient". */
export const targetEditor = (target) => ({
  title: target.id ? t('Edit target') : t('New target'),
  validFrom: toLocalInput(new Date(target.validFrom)),
  rows: forms.targetRows(target),
  nutrients: NUTRIENTS.map((n) => ({ key: n.key, label: n.label, unit: n.unit })),
})

export const saveTarget = async (target, validFrom, rows) => (await forms.saveTarget(target, validFrom, rows)) ?? { done: true }
export const deleteTarget = (id) => db.targets.delete(id)

// --- Body measurements --------------------------------------------------------------------------------------

/** Body.jsx BodySummary: the 7-day averages and maintenance (on the Body screen and the body tracker's homescreen). */
const bodySummary = (weeks, maint) => ({
  weeks: weeks.map((m) => ({ label: m.label, value: m.week ? fmt(m.week.value, 1) : null, unit: m.unit, pm: m.week?.v > 0 ? pmText(m.week) : null })),
  maint: forms.maintenanceText(maint),
})

/** screens/Body.jsx on today: the 7-day averages, maintenance, the entries. */
export async function body() {
  const config = await getConfig()
  const { user, rows, known, weeks, maint } = await forms.loadBody(today(config.dayStart))
  return {
    user: user.name, userId: user.id,
    ...bodySummary(weeks, maint),
    rows: rows.map((r) => ({ entry: r, text: forms.entryText(r), when: formatDateTime(r.datetime) })),
    known,
    // A new entry's fields show the last value of each as a hint.
    fields: BUILTIN_FIELDS.map((f) => ({ key: f.key, label: f.label, unit: f.unit, hint: f.hint ?? null, last: rows.find((r) => r.values?.[f.key])?.values[f.key].text ?? null })),
  }
}

export const bodyEditor = (entry) => ({
  title: entry.id ? t('Edit measurements') : t('New measurements'), datetime: toLocalInput(new Date(entry.datetime)), ...forms.entryForm(entry),
})

/** Names used before for what's typed (Body.jsx NameCombo): [{label, unit, near}], `near` for a "did you mean". */
export function bodyNames(text, known) {
  const matches = nameMatches(text, known).filter((n) => n.key !== nameKey(text) || n.label !== text.trim())
  const near = nameKey(text) && !known.some((n) => n.key === nameKey(text)) ? lookalike(text, known) : null
  return matches.map((n) => ({ label: n.label, unit: n.unit ?? '', near: near?.key === n.key }))
}

/** "± Δ" placeholders of a measurement form's values (no unit: from the digits). */
export const deltaPlaceholders = (amounts) => amounts.map((a) => deltaPlaceholder(a))

export const saveBody = async (entry, form, known, answers) => (await forms.saveEntry(entry, form, known, answers)) ?? { done: true }
export const deleteBody = (id) => db.weights.delete(id)

// --- Users --------------------------------------------------------------------------------------------------

export async function users() {
  const list = await db.users.orderBy('name').toArray()
  const current = await getCurrentUser()
  const counts = Object.fromEntries(await Promise.all(list.map(async (u) => [u.id, await db.logs.where('userId').equals(u.id).count()])))
  return {
    rows: list.map((u) => ({
      user: u, name: u.name, current: u.id === current?.id, count: plural(counts[u.id], '{n} consumption', '{n} consumptions'),
      deleteText: forms.deleteUserText(u, counts[u.id]),
    })),
    canDelete: list.length > 1,
  }
}

export const useUser = (id) => setCurrentUser(id)
export const saveUser = async (user, name) => (await forms.saveUser(user, name, await db.users.toArray())) ?? { done: true }
export const deleteUser = async (id) => (await forms.removeUser(id)) ?? { done: true }

// --- Exercise tracker ---------------------------------------------------------------------------------------

/** screens/Sets.jsx: a day's sets, grouped. `query`: its route's (`day`, `exercise`). */
export async function sets(query = {}) {
  const config = await getConfig()
  const day = query.day || today(config.dayStart)
  const [start, end] = dayBounds(day, config.dayStart)
  const user = await getCurrentUser()
  const list = await db.sets.where('[userId+datetime]').between([user.id, start.toISOString()], [user.id, end.toISOString()], true, false)
    .reverse().toArray()
  const { byId } = await ex.loadExercises(config)
  // A new set: now if the day shown is today, else that day at noon (as consumptions); `from`: ↻+, its exercise and values.
  const newSet = (from) => {
    const datetime = day === today(config.dayStart) ? new Date() : new Date(`${day}T12:00`)
    return { userId: user.id, datetime: datetime.toISOString(), exerciseId: from?.exerciseId ?? query.exercise ?? null, values: structuredClone(from?.values ?? {}) }
  }
  return {
    day, title: prettyDay(day), user: user.name, today: day === today(config.dayStart),
    prev: `/sets?day=${addDays(day, -1)}`,
    next: `/sets?day=${addDays(day, 1)}`,
    new: newSet(),
    // Sets.jsx: by session, then exercise, then the same values; a circle per set.
    sessions: ex.groupSets(list, await ex.sessionsBetween(user.id, start, end), byId).map(({ session, exercises }) => ({
      key: session?.id ?? 'none',
      name: session ? ex.sessionName(session) : t('No session'),
      time: session ? `${timeOf(session.start)}–${session.end ? timeOf(session.end) : t('now')}` : null,
      exercises: exercises.map(({ exerciseId, exercise, groups }) => ({
        key: exerciseId ?? '',
        label: exercise ? ex.exerciseLabel(exercise) : t('(deleted exercise)'),
        groups: groups.map(({ text, sets }) => ({
          text,
          sets: sets.map((s) => ({ set: s, time: timeOf(s.datetime), rest: ex.restBefore(list, s) })),
          again: { ...newSet(sets[0]), datetime: new Date().toISOString() },
        })),
      })),
    })),
  }
}

const timeOf = (iso) => toLocalInput(new Date(iso)).slice(11)

/** screens/Sessions.jsx: the user's sessions, newest first; `new`, what "+ add session" opens. */
export async function sessions() {
  const user = await getCurrentUser()
  const list = await ex.loadSessions(user.id)
  const sets = await db.sets.where('[userId+datetime]').between([user.id, ''], [user.id, '\uffff']).toArray()
  const count = (x) => sets.filter((s) => s.datetime >= x.start && (!x.end || s.datetime < x.end)).length
  return {
    user: user.name,
    new: await ex.sessionToOpen(user.id),
    rows: list.map((x) => ({
      session: x, name: ex.sessionName(x), running: !x.end,
      line: [ex.sessionTimes(x), plural(count(x), '{n} set', '{n} sets'), ex.sessionEffortText(x)].filter(Boolean).join(' · '),
      deleteText: t('Delete the session “{name}”? Its sets stay.', { name: ex.sessionName(x) }),
    })),
  }
}

/** Sessions.jsx SessionEditor: its title and texts ({name, start, end, effort}: end '' while running); `ending`: the
 * running one being ended (the cursor goes to its effort). */
export const sessionEditor = (session) => ({ title: session.id ? t('Edit session') : t('New session'), isNew: !session.id, ending: !!session.ending, form: ex.sessionForm(session) })
export const saveSession = async (session, form) => (await ex.saveSession(session, form)) ?? {}
export const deleteSession = (id) => db.sessions.delete(id)

export const deleteSet = (id) => db.sets.delete(id)

/** The exercise picker's matches for what's typed (Exercises.jsx ExercisePicker): [{id, label, fields}]. */
export async function exerciseSearch(query = '') {
  return exerciseMatches((await ex.loadExercises()).list, query).map((x) => ({ id: x.id, label: ex.exerciseLabel(x), fields: ex.fieldsText(x) }))
}

/**
 * The set editor (Sets.jsx SetEditor). `args`: `set` (stored or new), `exerciseId`, `texts` (key -> {value, delta}; the
 * set's own if not given), `datetime` as typed. Returns its rows (the last set's values as hints, the digits' ± as
 * placeholders) and what the formulas give for what's typed.
 */
export async function setEditor({ set, exerciseId, texts, datetime }) {
  const user = await getCurrentUser()
  const exercise = await ex.getExercise(exerciseId)
  texts ??= ex.setTexts(set)
  datetime ??= toLocalInput(new Date(set.datetime))
  // What a row shows where nothing was typed yet: the exercise's default (a reference one's added weight: 0).
  const shown = ex.withDefaults(exercise, texts)
  const last = exercise ? (await db.sets.where('exerciseId').equals(exercise.id).reverse().sortBy('datetime'))[0] ?? null : null
  let preview = null
  if (exercise?.formulas.length) {
    try {
      const values = ex.setValues(exercise, { values: ex.readSet(exercise, texts), datetime: new Date(datetime).toISOString() }, await ex.loadWeighIns(user.id))
      preview = exercise.formulas.map((f) => ({ name: f.name, text: values[f.key] ? `${ex.resultText(values[f.key])} ${f.unit}`.trim() : '–' }))
    } catch { /* not numbers yet */ }
  }
  return {
    title: set.id ? t('Edit set') : t('New set'),
    isNew: !set.id,
    datetime, texts,
    exercise: exercise && { id: exercise.id, label: ex.exerciseLabel(exercise) },
    rows: exercise ? ex.setRows(exercise).map((r) => {
      const value = shown[r.key]?.value ?? ''
      const auto = ex.autoDelta(value, r)
      return {
        key: r.key, label: r.label, unit: r.unit, hint: r.hint ?? null, default: r.default ?? null,
        last: last?.values?.[r.key]?.text ?? '',
        // components.jsx DeltaInput with `auto`: blank until a value is typed.
        deltaPlaceholder: value.trim() && Number.isFinite(auto) ? String(+auto.toPrecision(3)) : 'auto',
      }
    }) : [],
    preview,
  }
}

/** Saves the set editor's: {alert}, or {done}. */
export async function saveSet({ set, exerciseId, texts, datetime }) {
  const exercise = await ex.getExercise(exerciseId)
  return (await ex.saveSet(set, { exercise, texts, datetime })) ?? { done: true }
}

/**
 * screens/Exercises.jsx: the exercises whose label holds what's typed, the user's own first; the reference databases'
 * (`readOnly`: no 🗑, ✎ opens a copy) after them.
 */
export async function exercises(query = '') {
  return {
    rows: exerciseMatches((await ex.loadExercises()).list, query)
      .map((x) => ({ exercise: x, label: ex.exerciseLabel(x), fields: ex.fieldsText(x), readOnly: !!x.readOnly })),
  }
}

/** The names of a form's fields and formulas, by key (what exerciseEditor renames from). */
const formNames = (form) => Object.fromEntries([...form.fields, ...form.formulas].map((f) => [f.key, f.name.trim()]))

/**
 * Renames, in the formulas, the fields and formulas whose name changed since `names` (Exercises.jsx setField,
 * setFormula): a field in all of them, a formula in those after it. A name cleared renames nothing.
 */
function renamed(form, names) {
  let formulas = form.formulas
  const rename = (old, now, keep) => {
    if (!old || !now || old === now) return
    formulas = formulas.map((x, j) => (keep(j) ? x : { ...x, formula: renameRefs(x.formula, (n) => (fold(n) === fold(old) ? now : null)) }))
  }
  for (const f of form.fields) rename(names[f.key], f.name.trim(), () => false)
  form.formulas.forEach((f, i) => rename(names[f.key], f.name.trim(), (j) => j <= i))
  return { ...form, formulas }
}

/**
 * The exercise editor (Exercises.jsx ExerciseEditor). `args`: `exercise` (stored, or null for a new one), `name` (a new
 * one's), then `form` as typed and `names` as this last returned them (formulas follow a field renamed since). Returns
 * the form, its names, and each formula's problem.
 */
export function exerciseEditor({ exercise, name, form, names }) {
  if (!form) form = { ...ex.exerciseForm(exercise), ...(!exercise && name && { name }) }
  else if (names) form = renamed(form, names)
  const copy = !!exercise?.readOnly
  return {
    form, names: formNames(form),
    title: exercise && !copy ? t('Edit exercise') : t('New exercise'),
    // A reference database's exercise: saving makes a copy, and there's nothing to delete.
    note: copy ? t('A {db} exercise, read-only: saving makes it an exercise of your own.', { db: ex.exerciseDbName(exercise) }) : null,
    canDelete: !!exercise && !copy,
    problems: ex.formulaProblems(form),
    newField: ex.newField(), newFormula: ex.newFormula(),
    efforts: [
      { value: '', label: t('none') },
      { value: 'rir', label: t('RIR: reps in reserve') },
      { value: 'rpe', label: t('RPE: 0–10') },
    ],
    formulasHelp: t('Worked out for each set: + − * /, parentheses, names in braces: {distance} / {time} * 60. Also {effort} and {bodyweight} (your latest weight).',
      { effort: `{${t('effort')}}`, bodyweight: `{${t('bodyweight')}}`, distance: '{distance}', time: '{time}' }),
  }
}

/** Saves the exercise editor's form: {alert}, or {done, id}. */
export async function saveExercise(exercise, form) {
  const r = await ex.saveExercise(exercise, form)
  return r.alert ? r : { done: true, id: r.id }
}

export const deleteExerciseQuestion = (exercise) => ex.deleteExerciseQuestion(exercise)
export const deleteExercise = (exercise) => ex.deleteExercise(exercise)

/** screens/ExerciseTargets.jsx: the user's targets, latest first; the active one with which checks hold now. */
export async function exTargets() {
  const user = await getCurrentUser()
  const list = await db.exTargets.where('userId').equals(user.id).reverse().sortBy('validFrom')
  const config = await getConfig()
  const { byId } = await ex.loadExercises(config)
  const now = new Date().toISOString()
  const active = list.find((tg) => tg.validFrom <= now)
  const status = active ? await ex.targetStatus(active, config.dayStart) : null
  return {
    user: user.name,
    new: ex.newExTarget(user.id, list[0]),
    help: t('Each check is a condition over the exercise\'s sets in its window: sum, mean, min, max of a field (or of an expression per set), count(); + − * /, < <= > >=, && ||. As in sum({reps}) >= 100.', { reps: `{${t('reps')}}` }),
    rows: list.map((tg, i) => ({
      target: tg,
      from: t('From {when}', { when: formatDateTime(tg.validFrom) }),
      tag: tg === active ? 'active' : tg.validFrom > now ? 'upcoming' : null,
      tagText: tg === active ? t('active') : tg.validFrom > now ? t('upcoming') : null,
      until: i > 0 ? t('until {when}', { when: formatDateTime(list[i - 1].validFrom) }) : null,
      blocks: tg.exercises.map((b, j) => {
        const x = byId.get(b.exerciseId)
        return {
          label: x ? ex.exerciseLabel(x) : t('(deleted exercise)'),
          checks: b.checks.map((c, k) => {
            const met = tg === active ? status?.[j]?.[k] : undefined
            return {
              met: met === true ? 'ok' : met === false ? 'no' : met === null ? 'broken' : null,
              formula: x ? ex.shownFormula(x, c.formula) : c.formula,
              window: t(ex.WINDOWS[c.window]),
            }
          }),
        }
      }),
    })),
  }
}

/**
 * The exercise target editor (ExerciseTargets.jsx TargetEditor). `args`: `target`, then `blocks` as typed (the
 * target's own if not given). Returns them, each check's problem, the exercises to pick and the windows.
 */
export async function exTargetEditor({ target, blocks }) {
  const { list, byId } = await ex.loadExercises()
  blocks ??= ex.targetForm(target, [...byId.values()])
  return {
    title: target.id ? t('Edit target') : t('New target'),
    isNew: !target.id,
    validFrom: toLocalInput(new Date(target.validFrom)),
    blocks,
    problems: blocks.map((b) => b.checks.map((c) => (byId.get(b.exerciseId) && c.formula.trim() ? ex.formulaProblem(byId.get(b.exerciseId), c.formula) : null))),
    exercises: [{ value: '', label: t('Pick an exercise') },
      ...ex.targetOptions(list, blocks, byId)],
    windows: Object.entries(ex.WINDOWS).map(([value, label]) => ({ value, label: t(label) })),
  }
}

/** Saves the exercise target editor's: {alert}, or {done}. */
export async function saveExTarget(target, validFrom, blocks) {
  return (await ex.saveExTarget(target, validFrom, blocks, [...(await ex.loadExercises()).byId.values()])) ?? { done: true }
}

export const deleteExTarget = (id) => db.exTargets.delete(id)

// --- Config -------------------------------------------------------------------------------------------------

export async function config() {
  return {
    form: forms.configForm(await getConfig()),
    placeholders: { coverage: forms.pct(DEFAULT_CONFIG.coverage), capMin: String(DEFAULT_CONFIG.adjCap.min), capMax: String(DEFAULT_CONFIG.adjCap.max) },
    references: forms.REFERENCE_DBS.map(([key, name, about]) => ({ key, name, about: t(about) })),
    exerciseDbs: forms.exerciseDbSwitches(),
  }
}

export const saveConfig = async (form) => (await forms.saveConfigForm(form)) ?? { done: true }

// --- Search external (Open Food Facts) -----------------------------------------------------------------------

let offDrafts = []

/** screens/External.jsx's results for `query`: each product as its row shows it; picked by index (offPick). */
export async function offSearch(query) {
  const q = query.trim()
  offDrafts = (await searchOff(q)).map(offDraft)
  return {
    rows: offDrafts.map((d) => ({ name: d.name, per: `${t('per')} 100 ${d.unit}`, subtitle: d.subtitle || null, macros: macroLine(d.nutrients) })),
    empty: t('Nothing found for “{query}”.', { query: q }),
  }
}

/** The button's label for what's typed: a barcode is looked up. */
export const offButton = (query) => (isBarcode(query) ? t('Look up') : t('Search'))

/** Picks result `i`: its full product, waiting for the food editor it goes back to (as External.jsx's pick). */
export async function offPick(i) {
  setPendingDraft(await offProductDraft(offDrafts[i]))
}

// --- Explore ------------------------------------------------------------------------------------------------

const exploreMeta = (nutrient) => ROWS.find((r) => r.key === nutrient) ?? NUTRIENTS.find((n) => n.key === nutrient)
let exploreLast = { ctx: null, nutrient: null, foods: [] }

/** Every food ranked for `nutrient` (explore.js), worked out again only when the foods change. */
async function exploreAll(nutrient) {
  const ctx = await ctxNow()
  if (exploreLast.ctx !== ctx || exploreLast.nutrient !== nutrient) {
    exploreLast = { ctx, nutrient, foods: exploreFoods(ctx, nutrient, exploreMeta(nutrient)) }
  }
  return exploreLast.foods
}

/** The foods listed: databases in `off` left out; with `loggedOnly`, only foods any user has logged. */
async function exploreShown(nutrient, off, loggedOnly) {
  const foods = await exploreAll(nutrient)
  const logged = loggedOnly ? new Set((await logsNow()).map((l) => l.itemId)) : null
  return { foods, shown: foods.filter((f) => !off.includes(f.db) && (!logged || logged.has(f.item.id))) }
}

/** screens/Explore.jsx's list and switches; `off`: the databases switched off. */
export async function explore(nutrient, off = [], loggedOnly = false) {
  const meta = exploreMeta(nutrient)
  if (!meta) return { title: t('Explore'), unknown: true, dbs: [], rows: [], empty: t('Unknown nutrient.') }
  const { foods, shown } = await exploreShown(nutrient, off, loggedOnly)
  return {
    title: meta.label,
    unknown: false,
    dbs: exploreDbs(foods).map((d) => ({ name: d, label: d === USER_DB ? t('user') : d, on: !off.includes(d) })),
    rows: shown.map((f) => ({
      id: String(f.item.id), label: itemLabel(f.item), value: fmt(f.n.value, 1), pm: `${pmText(f.n)} ${meta.unit}`,
      text: `${f.text} · ${t('per')} ${fmt(f.per[0], 2)} ${f.per[1]}`,
    })),
    empty: t('No food with {nutrient} here.', { nutrient: meta.label.toLowerCase() }),
  }
}

/** The search box: the index of the best-ranked listed food matching `query`, -1 if none (or nothing typed). */
export async function exploreFind(nutrient, off, loggedOnly, query) {
  const q = fold(query.trim())
  if (!q) return -1
  return (await exploreShown(nutrient, off, loggedOnly)).shown.findIndex((f) => searchText(f.item).includes(q))
}

/** The picked food on top: its name (a link to its info), per what, and its energy chart. */
export async function explorePicked(nutrient, id) {
  const f = (await exploreAll(nutrient)).find((x) => String(x.item.id) === id)
  if (!f) return null
  return {
    label: itemLabel(f.item), per: ` · ${t('per')} ${fmt(f.per[0], 2)} ${f.per[1]}`,
    link: `/foods/${f.item.id}?tab=info&nutrient=${nutrient}`, chart: energyChart(f.nutrients),
  }
}

// --- Breakdown ----------------------------------------------------------------------------------------------

/**
 * screens/Breakdown.jsx: one nutrient over `query`'s window (`from`, `to`; `win`, `per`), every row ready to lay
 * out. Bars: the low end, high end and value as fractions of the bar.
 */
export async function breakdown(nutrient, query = {}) {
  const { from, to, win, per } = query
  const meta = bd.breakdownMeta(nutrient)
  const when = from === to ? prettyDay(from) : `${from} → ${to}`
  if (!meta?.label) return { unknown: true, title: t('Breakdown'), subtitle: when }
  const byDay = !!ROLLING[win] && from !== to
  const perKcal = per === 'kcal' && nutrient !== 'energy'
  const data = await bd.loadBreakdown(nutrient, from, to)
  const st = bd.breakdownState(data, perKcal)
  const { dg } = st
  const unit = perKcal ? `${meta.unit}/100 kcal` : meta.unit
  const value = (r) => ({
    value: `${r.estimated ? '~' : ''}${fmt(r.value, dg)}`,
    more: ` ${pmText(r.n)} · ${perKcal ? `${fmt(r.e.value, 0)} kcal` : `${st.total ? fmt((r.value / st.total) * 100, 0) : 0}%`}`,
  })
  const bar = (r, scale) => {
    const [lo, hi] = bounds(r.n)
    const at = (x) => Math.max(0, Math.min(1, x / scale))
    return { lo: at(lo), hi: at(hi), mean: at(r.value), err: hi > lo }
  }
  const time = (datetime) => (from === to ? toLocalInput(new Date(datetime)).slice(11) : formatDateTime(datetime))
  const label = (item) => (item ? itemLabel(item) : t('(deleted item)'))
  const made = (item) => madeText(item) || null
  const amount = (c) => `${amountText(c.amount, c.amountText)} ${c.unit}`
  const link = (r) => `/consumptions/${r.c.id}?nutrient=${nutrient}`
  const entry = (e) => {
    if (e.groupId == null) {
      const r = e.members[0]
      return {
        key: e.key, group: false, label: label(r.item), made: made(r.item), ...value(r), bar: bar(r, st.scale),
        sub: `${time(r.c.datetime)} · ${amount(r.c)} · ${t('range')} ${rangeText(r.n, dg)} ${unit}`, link: link(r), members: [],
      }
    }
    const names = [...new Set(e.members.map((r) => label(r.item)))].join(' + ')
    const times = e.members.map((r) => r.c.datetime).sort()
    return {
      key: e.key, group: true, groupId: e.groupId, name: e.name, label: e.name || names, made: null, ...value(e), bar: bar(e, st.scale),
      sub: `${e.name ? names : t('Group of {n}', { n: e.members.length })} · ${time(times[0])}${times.length > 1 && times[0] !== times.at(-1) ? `–${time(times.at(-1))}` : ''} · ${t('range')} ${rangeText(e.n, dg)} ${unit}`,
      members: e.members.map((r) => ({ label: label(r.item), made: made(r.item), ...value(r), sub: `${time(r.c.datetime)} · ${amount(r.c)}`, link: link(r) })),
    }
  }
  const route = (kcal) => `/breakdown/${nutrient}?${new URLSearchParams({ from, to, ...(win && { win }), ...(kcal && { per: 'kcal' }) })}`
  return {
    unknown: false,
    title: meta.label, subtitle: when, cls: meta.cls,
    total: { value: fmt(st.shown.value, dg), unit, pm: pmText(st.shown), range: `· ${t('range')} ${rangeText(st.shown, dg)} ${unit}` },
    per: nutrient === 'energy' ? null : { kcal: perKcal, total: route(false), perKcal: route(true) },
    views: [...(byDay ? [['days', 'Days']] : []), ['ranked', 'Ranked'], ...(perKcal ? [] : [['quintiles', 'Quintiles']])].map(([key, l]) => ({ key, label: t(l) })),
    view: byDay ? 'days' : 'ranked',
    empty: st.rows.length ? null : t('No consumption with {nutrient} in this period.', { nutrient: meta.label.toLowerCase() }),
    rows: st.rows.map(entry),
    days: st.dayRows.map((d) => ({
      key: d.day, group: false, label: prettyDay(d.day), made: null, ...value(d), bar: bar(d, st.dayScale), members: [],
      sub: d.count ? `${plural(d.count, '{n} consumption', '{n} consumptions')} · ${t('range')} ${rangeText(d.n, dg)} ${unit}` : t('No consumption with {nutrient}', { nutrient: meta.label.toLowerCase() }),
      link: `/breakdown/${nutrient}?from=${d.day}&to=${d.day}${perKcal ? '&per=kcal' : ''}`,
    })),
    quintiles: perKcal ? [] : bd.quintiles(st.rows, st.total).map((g) => {
      const v = bd.sum(g.rows, 'value')
      return {
        name: g.name, keys: g.rows.map((r) => r.key),
        info: ` · ${fmt(v, 0)} ${meta.unit} (${st.total ? fmt((v / st.total) * 100, 0) : 0}%) · ${plural(g.rows.length, '{n} entry', '{n} entries')}`,
      }
    }),
    notes: [
      ...(st.noKcal > 0 ? [t('{n} without calories left out.', { n: st.noKcal })] : []),
      ...(data.missing > 0 ? [plural(data.missing, '{n} consumption without {nutrient}.', '{n} consumptions without {nutrient}.', { nutrient: meta.label.toLowerCase() })] : []),
    ].join(' ') || null,
    failed: data.failed > 0 ? t("{n} couldn't be computed.", { n: data.failed }) : null,
    explore: `/explore/${nutrient}`,
  }
}

/** Groups the ticked entries (`keys`) of the breakdown shown (`query` as breakdown's); `name` may be blank. */
export async function breakdownGroup(nutrient, query, keys, name) {
  const data = await bd.loadBreakdown(nutrient, query.from, query.to)
  const { rows } = bd.breakdownState(data, query.per === 'kcal' && nutrient !== 'energy')
  await bd.makeGroup(data.userId, rows.filter((e) => keys.includes(e.key)), name)
}

export const renameGroup = async (groupId, name) => bd.renameGroup((await getCurrentUser()).id, groupId, name)
export const ungroup = async (groupId) => bd.ungroup((await getCurrentUser()).id, groupId)

// --- Time graphs --------------------------------------------------------------------------------------------

let graphsLast = null // the data of the graphs shown last: {key, data}, for their readouts

/** The day graphs end on and how many days, from the route's query (`days`, `end`), as Graphs.jsx. */
async function graphsWindow(query) {
  const day = today((await getConfig()).dayStart)
  return { day, span: gr.spanOf(query.days), last: query.end && query.end < day ? query.end : day }
}

/**
 * screens/Graphs.jsx: a chart per dashboard row (body measurements after calories), each as columns in % of its
 * height (target regions, fill pieces, the estimate; a measure's dot and whisker), gridlines and the 7-day
 * average's points.
 */
export async function graphs(query = {}) {
  const { day, span, last } = await graphsWindow(query)
  const data = await gr.loadGraphs(last, span)
  graphsLast = { key: `${last} ${span}`, data }
  const { list } = data
  const n = list.length
  const empty = { zones: [], pieces: [], mean: null, dot: null }
  const chart = (kind, key, label, unit, cls, sc, column) => ({
    kind, key, label, unit, cls,
    grid: sc.grid.map((g) => ({ at: sc.pos(g), text: fmt(g, sc.digits) })),
    columns: list.map(column),
    week: gr.weekPoints(list, sc.avgOf, sc.pos),
  })
  const nutrient = (row) => {
    const sc = gr.nutrientScale(row, data)
    return chart('nutrient', row.key, row.label, row.unit, row.cls, sc, (d) => (
      { ...gr.columnShapes(sc.valueOf(d), data.targets[d][row.key], sc.pos), dot: null }))
  }
  const measure = (m) => {
    const sc = gr.measureScale(m, list)
    return chart('measure', m.key, m.label, m.unit, '', sc, (d) => {
      const v = m.daily[d]
      if (!v) return empty
      const [lo, hi] = bounds(v)
      return { ...empty, dot: { at: sc.pos(v.value), lo: hi > lo ? sc.pos(lo) : null, hi: hi > lo ? sc.pos(hi) : null } }
    })
  }
  return {
    subtitle: `${list[0]} → ${list.at(-1)} · ${t('daily')}`,
    span, last, today: day, defaultDays: gr.DEFAULT_DAYS, maxDays: gr.MAX_DAYS,
    // The slider's stops (graphs.js SLIDER_STOPS), 12 months on the left to 1 day on the right, as days ending on `last`.
    stops: gr.SLIDER_STOPS.map((st) => ({ days: gr.stopDays(st, last), label: t(st.label) })), stop: gr.stopIndex(span, last),
    list,
    xLabels: [...new Set([0, Math.floor((n - 1) / 2), n - 1])].map((i) => ({ at: (i + 0.5) / n, text: list[i].slice(5) })),
    charts: data.rows.flatMap((r) => [nutrient(r), ...(r.key === 'energy' ? data.measures.map(measure) : [])]),
  }
}

/** Under each chart, `day` spelled out: its value and the 7-day average's (rich spans), and where tapping goes. */
export async function graphsReadout(query, day) {
  const { span, last } = await graphsWindow(query)
  const data = graphsLast?.key === `${last} ${span}` ? graphsLast.data : await gr.loadGraphs(last, span)
  const pm = (x, digits, rangeDigits) => (x.v > 0 ? [{ t: ` ${pmText(x, digits)}` }, { t: ` (${rangeText(x, rangeDigits)})`, c: 'range', small: true }] : [])
  const head = { t: `${prettyDay(day)} · `, m: true }
  const avgHead = { t: `${t('7-day average')} · `, m: true }
  const out = {}
  for (const row of data.rows) {
    const sc = gr.nutrientScale(row, data)
    const v = sc.valueOf(day)
    const avg = sc.avgOf(day)
    const range = data.targets[day]?.[row.key]
    const bar = v && targetBar(v, range, sc.pos)
    const value = (x, cls) => [{ t: `${x.estimated ? '~' : ''}${fmt(x.value, digitsOfTotal(x))}`, b: true, c: cls }, { t: ` ${row.unit} ${pmText(x, Math.max(1, digitsOfTotal(x)))}` },
      ...(sdOf(x) > 0 ? [{ t: ` (${rangeText(x, digitsOfTotal(x))})`, c: 'range', small: true }] : [])]
    out[row.key] = {
      line1: [head, ...(v ? value(v, row.cls || null) : [{ t: t('no consumptions'), m: true }]),
        ...(range && (Number.isFinite(range.min) || Number.isFinite(range.max))
          ? [{ t: ` · ${rangeLabel(range)} ${bar ? statusMark(bar.status) : ''}`, c: bar ? ({ ok: 'kcal', under: 'prot', over: 'prot' })[bar.status] ?? null : null }] : [])],
      line2: [avgHead, ...(avg ? value(avg, 'accent') : [{ t: t('no consumptions'), m: true }])],
      link: v ? `/breakdown/${row.key}?from=${day}&to=${day}&win=daily` : null,
    }
  }
  for (const m of data.measures) {
    const x = m.daily[day]
    const avg = m.week[day]
    const value = (y, c) => [{ t: fmt(y.value, 2), b: true, c }, { t: ` ${m.unit}` }, ...pm(y, 2, 1)]
    out[m.key] = {
      line1: [head, ...(x ? value(x, null) : [{ t: t('not measured'), m: true }])],
      line2: [avgHead, ...(avg ? value(avg, 'accent') : [{ t: t('none'), m: true }])],
      link: null,
    }
  }
  return out
}

// --- Backup -------------------------------------------------------------------------------------------------

/** An action of the Backup screen: {} when done, {alert} when it failed (409: another device synced first, quiet). */
async function backupAct(f) {
  try {
    return (await f()) ?? {}
  } catch (e) {
    return e.status === 409 ? {} : { alert: t(e.message) } // backup.js's messages are in es.js
  }
}

/** screens/Backup.jsx: off, or the status line, the conflicts' count. The secret only when asked. */
export function backup() {
  const s = getState()
  if (!s) return { on: false }
  return {
    on: true,
    status: statusText(s), synced: status(s) === 'synced',
    conflicts: s.conflicts ?? 0,
    conflictLabel: conflictLabelShown(),
  }
}

/** The rows changed differently here and on another device, as Backup.jsx Conflicts lists them. */
export async function backupConflicts() {
  const [list, ctx] = await Promise.all([bk.getConflicts(), ctxNow()])
  // One entry that can't be shown mustn't hide the others (or their buttons, which go by position).
  return list.map((c) => {
    try {
      return {
        title: TABLE_NAMES[c.t] ?? c.t, label: rowLabel(c.t, c.local ?? c.cloud, ctx) ?? '',
        fields: c.local && c.cloud ? differingFields(c.local, c.cloud).map((f) => ({ name: f, here: shownValue(c.local[f]), there: shownValue(c.cloud[f]) })) : [],
        note: c.local && c.cloud ? null : c.local ? t('Deleted on the other device, changed here.') : t('Deleted here, changed on the other device.'),
      }
    } catch (e) {
      return { title: String(c.t), label: String(c.key), fields: [], note: t("Couldn't show this entry ({error}); its buttons still work.", { error: e.message }) }
    }
  })
}

/** The secret, its link and the link's QR code (qrRows). */
export function backupSecret() {
  const s = getState()
  if (!s) return null
  const link = bk.backupLink(s.secret)
  return { secret: s.secret, link, qr: qrRows(link) }
}

/** A text's QR code: rows of "1" dark, "0" light (the quiet zone left to the drawing). */
function qrRows(link) {
  const qr = qrcode(0, 'M')
  qr.addData(link)
  qr.make()
  const n = qr.getModuleCount()
  const rows = []
  for (let r = 0; r < n; r++) {
    let row = ''
    for (let c = 0; c < n; c++) row += qr.isDark(r, c) ? '1' : '0'
    rows.push(row)
  }
  return rows
}

export const backupStart = (invite) => backupAct(() => bk.start(invite))
export const backupSync = () => backupAct(() => bk.sync())
export const backupChangeSecret = () => backupAct(() => bk.changeSecret())
export const backupForget = () => backupAct(() => bk.forget())
export const backupResolve = (i, side) => backupAct(() => bk.resolveConflict(i, side))
export const backupConflictLabel = (on) => bk.showConflictLabel(on)

let fetched = null // the backup fetched to restore, until confirmed: {secret, backup}

/**
 * Restoring, step one: the secret pasted or this device's (`text` null), checked, and its backup fetched. Asks back
 * {confirm} (with {switching} first if the device is on another secret), or {alert}.
 */
export const backupFetch = (text) => backupAct(async () => {
  const secret = text == null ? getState()?.secret : bk.parseSecret(text)
  if (!secret) throw new Error("That isn't a backup secret or link.") // translated by backupAct
  const s = getState()
  fetched = { secret, backup: await bk.fetchBackup(secret) }
  return {
    switching: !!(s && secret !== s.secret),
    confirm: t("Restoring REPLACES all data on this device with the backup from {when}; changes here that haven't synced are lost. Continue?", { when: formatDateTime(fetched.backup.updated) }),
  }
})

/** Restoring, step two: the backup fetched replaces this device's data. */
export const backupRestore = () => backupAct(async () => {
  if (!fetched) throw new Error('Nothing fetched to restore.')
  const { secret, backup: b } = fetched
  fetched = null
  await bk.restore(secret, b)
  return { done: t('Restored.') }
})

// --- Language (i18n.js; this device's own, like the selected user) -------------------------------------------

/** The language and the Spanish texts native screens look their own up in (es.js, keyed by the English); {} in English. */
export async function language() {
  const lang = (await getConfig()).language
  setLang(lang)
  return { lang, label: lang.toUpperCase(), strings: lang === 'es' ? ES : {} }
}

/** Home.jsx's language button: the next language. */
export async function nextLanguage() {
  const next = LANGS[(LANGS.indexOf(getLang()) + 1) % LANGS.length]
  setLang(next)
  await setLanguageRow(next)
}

// --- Exercise dashboard (screens/ExerciseDash.jsx) ---------------------------------------------------------------

let dashLast = null // the last dashboard's exercises, for their trends (exerciseTrend)

/** The exercise tracker's homescreen: a card per exercise done in the last 30 days, the most recent first. */
async function exerciseHome(config) {
  const list = await loadExerciseDash((await getCurrentUser()).id, config)
  dashLast = { list, dayStart: config.dayStart }
  if (!list.length) return { empty: t('No exercise in the last 30 days.'), cards: [] }
  // What's compared (ExerciseDash.jsx's Compare): sessions, weeks or months.
  const compares = COMPARE().map(([value, label]) => ({ value, label }))
  const compare = compares.find((o) => o.value === config.exerciseCompare) ?? compares[0]
  return {
    empty: null,
    compareTitle: t('Compare'), compare: compare.value, compareLabel: compare.label, compares,
    cards: list.map((e) => {
      const { last, prev } = e
      const charted = e.attributes.filter((a) => e.sessions.some((x) => x.stats[a.key]))
      const preferred = charted.find((a) => a.key === e.preferred) ??
        [...charted].reverse().find((a) => e.exercise?.formulas.some((f) => f.key === a.key)) ?? charted[0]
      return {
        id: e.exerciseId, label: e.label, single: !!e.single,
        when: prev === last ? sessionWhen(last) : `${sessionWhen(prev)} → ${sessionWhen(last)}`,
        rows: e.attributes.filter((a) => last.stats[a.key] || prev.stats[a.key]).map((a) => ({
          label: a.label, unit: a.unit ?? '',
          cells: (e.single ? ['avg'] : ['avg', 'std']).map((k) => {
            const p = prev.stats[a.key]?.[k], l = last.stats[a.key]?.[k]
            return { prev: fmt(p, 2), last: fmt(l, 2), diff: Number.isFinite(p) && Number.isFinite(l) ? signedDiff(l - p) : null }
          }),
        })),
        // Best set by each field and formula (ExerciseDash.jsx BestSets).
        best: e.single ? [] : bestSetRows(e),
        charted: charted.map((a) => ({ value: a.key, label: `${a.label}${a.unit ? ` (${a.unit})` : ''}` })),
        preferred: preferred?.key ?? null,
        stop: DEFAULT_STOP,
      }
    }),
  }
}

/**
 * An exercise's trend (ExerciseDash.jsx Trend, TrendChart): attribute `key`'s average and max per session over the
 * span of slider stop `stop`. Points and ticks at 0–1 across and up the chart.
 */
export function exerciseTrend(exerciseId, key, stop) {
  const e = dashLast?.list.find((x) => x.exerciseId === exerciseId)
  if (!e) return null
  const i = Math.max(0, Math.min(gr.SLIDER_STOPS.length - 1, Number(stop) || 0))
  const days = gr.stopDays(gr.SLIDER_STOPS[i], today(dashLast.dayStart))
  const end = Date.now(), start = end - days * 864e5
  const points = e.sessions.filter((x) => x.stats[key] && Date.parse(x.start) >= start)
    .map((x) => ({ x: Date.parse(x.start), avg: x.stats[key].avg, max: x.stats[key].max }))
  const day = (ms) => toLocalInput(new Date(ms)).slice(5, 10)
  const out = { stops: gr.SLIDER_STOPS.length, stop: i, span: t(gr.SLIDER_STOPS[i].label), start: day(start), end: day(end), points: [], ticks: [], single: !!e.single }
  if (!points.length) return { ...out, empty: t('No session in this span.') }
  const ys = points.flatMap((p) => [p.avg, p.max])
  let lo = Math.min(...ys), hi = Math.max(...ys)
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.1 || 1
  lo -= pad; hi += pad
  const Y = (y) => (y - lo) / (hi - lo)
  return {
    ...out, empty: null,
    points: points.map((p) => ({ x: (p.x - start) / (end - start), avg: Y(p.avg), max: Y(p.max) })),
    ticks: gr.ticks(lo, hi).list.map((v) => ({ y: Y(v), text: fmt(v, 2) })),
  }
}

// --- Money (screens/Money.jsx) ----------------------------------------------------------------------------------

/** An amount and its currency; `pos` / `neg` as Money.jsx signClass (green, red). */
const moneyAmount = (v, c) => ({ amount: mo.money(v), currency: c, pos: signClass(v) === 'pos', neg: signClass(v) === 'neg' })

/** An amount behind an eye (moneyLock.js isShown): itself, or dots and no colour. */
const HIDDEN = '•••••'
const eyedAmount = (v, c, shown) => (shown ? moneyAmount(v, c) : { amount: HIDDEN, currency: c, pos: false, neg: false })
/** An eye's label: what it shows or hides. */
const eyeLabel = (shown, what) => (shown ? t('Hide {what}', { what }) : t('Show {what}', { what }))
const bucketAmounts = (name) => t('“{name}”’s amounts', { name })

const moneyCard = ({ bucket, entries }) => {
  const shown = ml.isShown(bucket.id)
  return {
    id: bucket.id, name: bucket.name || '…', shared: ms.isShared(bucket), shown, eye: eyeLabel(shown, bucketAmounts(bucket.name)),
    balances: mo.shownBalances(bucket, entries).map(([c, v]) => eyedAmount(v, c, shown)),
  }
}

const shortDay = (ms_) => new Date(ms_).toLocaleDateString(getLang() === 'es' ? 'es-AR' : 'en-US', { day: 'numeric', month: 'short' })
const compactMoney = (v) => new Intl.NumberFormat(getLang() === 'es' ? 'es-AR' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v)

/**
 * A budget's card (Money.jsx BudgetCard): its texts, amounts behind the eye for every amount, and its chart
 * (BudgetChart) at 0–1 across (its days) and up (0 to its top): spent so far as steps, the limit, the even pace,
 * where the pace leads (from now to its end), now.
 */
function budgetCard(b, s) {
  const shown = ml.isShown()
  const m = (v) => (shown ? mo.money(Math.round(v)) : HIDDEN)
  const c = b.currency
  const pace = s.running || s.over
  const now = Math.min(Date.now(), s.end)
  const top = Math.max(b.limit, s.spent, s.running ? s.projected : 0) * 1.08 || 1
  const X = (x) => (x - s.start) / (s.end - s.start), Y = (y) => y / top
  const last = s.points.at(-1)?.y ?? 0
  return {
    id: b.id, title: t('Budget'), span: `${shortDay(s.start)} – ${shortDay(s.end - 1)}`,
    tag: s.running ? t('{n} days left', { n: s.left }) : !s.over ? t('not started') : null,
    left: shown ? moneyAmount(Math.round(s.pending), c) : eyedAmount(0, c, false),
    leftNote: ` ${t('left of {limit}', { limit: m(b.limit) })} · ${t('{spent} spent', { spent: m(s.spent) })}`,
    status: pace ? (s.alive ? t('Default alive') : t('Default dead')) : null, alive: s.alive,
    statusNote: pace ? [
      '', t('{rate} {currency}/day so far', { rate: m(s.perDay), currency: c }),
      s.running && (s.alive ? t('{amount} by the end', { amount: m(s.projected) }) : t('runs out {day}', { day: shortDay(s.runsOut) })),
      s.running && t('{amount}/day left to spend', { amount: m(s.perDayLeft) }),
    ].filter((x) => x !== false).join(' · ') : '',
    chart: {
      steps: s.points.map((p) => ({ x: X(p.x), y: Y(p.y) })), nowX: now > s.start ? X(now) : 0, last: Y(last),
      limit: Y(b.limit), projected: s.running ? Y(s.projected) : null, running: s.running,
      ticks: shown ? [{ y: 0, text: '0' }, { y: Y(b.limit), text: compactMoney(b.limit) }] : [],
      start: shortDay(s.start), end: shortDay(s.end - 1),
    },
  }
}

/**
 * Money's views while it's locked (Money.jsx MoneyGate): nothing of the money. `hasLock` also says whether the view
 * may be kept for the next start (Snapshots, App.kt): not with a password.
 */
const lockedView = (user, extra = {}) => (ml.isOpen(user) ? null : { ...extra, locked: true, hasLock: true })

/**
 * The money tracker's homescreen (Money.jsx BucketList): the eye for every amount; the budgets (running and to come;
 * past ones apart); the user's buckets, the most used this week first, then the last used; the archived ones.
 */
async function moneyHome() {
  const user = await getCurrentUser()
  const shut = lockedView(user)
  if (shut) return shut
  const list = mo.byWeeklyUse(await mo.loadBuckets(user.id))
  const archived = await mo.loadBuckets(user.id, { archived: true })
  const entries = [...list, ...archived].flatMap((x) => x.entries)
  const now = Date.now()
  const budgets = (await mo.loadBudgets(user.id)).map((b) => [b, mo.budgetStatus(b, entries, user.id, now)])
  const current = budgets.filter(([, s]) => !s.over).reverse(), past = budgets.filter(([, s]) => s.over)
  const all = [...list, ...archived]
  const view = await mo.loadView(user.id)
  const conv = mo.converter(view, entries)
  return {
    spending: spendingCard(entries, user.id, conv),
    runway: runwayCard(all, user.id, conv),
    hasLock: ml.hasLock(user),
    password: ml.hasLock(user) ? t('Change the password') : t('Set a password'),
    allShown: ml.allShown(), eyeAll: eyeLabel(ml.allShown(), t('every amount')),
    budgets: current.map(([b, s]) => budgetCard(b, s)),
    past: past.map(([b, s]) => budgetCard(b, s)),
    pastTitle: t('Past budgets ({n})', { n: past.length }),
    bucketsTitle: t('Buckets ({n})', { n: list.length }), bucketsOpen: ml.areBucketsOpen(),
    buckets: list.map(moneyCard),
    archived: archived.map(moneyCard),
  }
}

const PERIODS = () => [
  { value: 'month', label: t('This month') }, { value: '30d', label: t('Last 30 days') },
  { value: 'year', label: t('This year') }, { value: 'all', label: t('All time') },
]
const missingText = (m) => (m.length ? t('Not counted, no rate: {currencies}', { currencies: m.join(', ') }) : null)

/** Money.jsx CategoriesCard: spending per category over the period (moneyLock.js spendingPeriod), in the base currency. */
function spendingCard(entries, userId, conv) {
  const shown = ml.isSpendingShown()
  const period = ml.spendingPeriod()
  const [from, to] = mo.periodSpan(period)
  const s = mo.spendingByCategory(entries, userId, conv, from, to)
  const top = s.rows[0]?.amount || 1
  return {
    title: t('Spending'), period, periods: PERIODS(), periodLabel: PERIODS().find((p) => p.value === period)?.label ?? '',
    total: { amount: shown ? mo.money(Math.round(s.total)) : HIDDEN, currency: conv.base, pos: false, neg: false },
    rows: s.rows.map((r) => ({
      name: r.category ? mo.categoryName(r.category) : t('No category'), n: r.n,
      amount: shown ? mo.money(Math.round(r.amount)) : HIDDEN, share: `${Math.round((r.amount / (s.total || 1)) * 100)}%`, bar: Math.max(0, r.amount / top),
      // Tapped open: its entries, those of one what merged (money.js mergedItems), the most first, each its what, else
      // its note (`what` null); a merged one's time its last.
      entries: r.items.map((m) => ({
        id: m.id, when: toLocalInput(new Date(m.datetime)).slice(5).replace('T', ' '), what: m.what, note: m.note || '—',
        amount: shown ? mo.money(Math.round(m.amount)) : HIDDEN,
      })),
    })),
    empty: s.rows.length ? null : t('Nothing spent in this period.'), missing: missingText(s.missing),
    shown, eye: eyeLabel(shown, t('the spending amounts')),
  }
}

/** Money.jsx RunwayCard: until when everything lasts at the last 30 days' pace. */
function runwayCard(list, userId, conv) {
  const shown = ml.isShown()
  const r = mo.runway(list, userId, conv)
  const m = (v) => (shown ? mo.money(Math.round(v)) : HIDDEN)
  const longDay = (ms_) => new Date(ms_).toLocaleDateString(getLang() === 'es' ? 'es-AR' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })
  return {
    title: t('Runway'),
    until: r.until == null ? null : r.days < 1 ? t('out of money') : t('until {day}', { day: longDay(r.until) }),
    days: r.until != null && r.days >= 1 ? t('{n} days', { n: Math.floor(r.days) }) : null,
    none: r.until == null ? t('no spending yet') : null,
    line: `${t('{money} {currency} at {rate}/day', { money: m(r.money), currency: conv.base, rate: m(r.perDay) })} · ${t('pace since {day}', { day: shortDay(r.since) })}`,
    missing: missingText(r.missing),
  }
}

/** Sets the spending card's period. */
export const moneyPeriod = (p) => ml.setSpendingPeriod(p)

/** Money.jsx ViewEditor: the currency to count in and each other currency's rate (placeholder: the recorded one). */
export async function moneyViewEditor() {
  const user = await getCurrentUser()
  const view = await mo.loadView(user.id)
  const buckets = [...await mo.loadBuckets(user.id), ...await mo.loadBuckets(user.id, { archived: true })]
  const entries = buckets.flatMap((x) => x.entries)
  const held = [...new Set(buckets.flatMap((x) => [...(x.bucket.currencies ?? []), ...x.entries.map((e) => e.currency)]))].filter(Boolean)
  const conv = mo.converter(view, entries, held)
  return {
    title: t('Currency and rates'),
    text: t('Spending and the runway are counted in one currency. Each other one at the rate you set, else the last exchange or move between them you wrote down (USDC and USDT are USD).'),
    currency: view.currency,
    rates: conv.rates.map((r) => ({
      currency: r.currency, value: view.rates[r.currency] != null ? mo.typedNumber(view.rates[r.currency]) : '',
      placeholder: r.rate != null && r.from !== 'set' ? mo.typedNumber(r.rate) : t('no rate'),
    })),
  }
}

/** Saves the view's form ({currency, rates: {[currency]: text}}): {alert} (null: saved). */
export async function saveMoneyView(form) {
  const user = await getCurrentUser()
  return { alert: (await mo.saveView(user.id, form))?.alert ?? null }
}

/** The eye for every amount (moneyLock.js): all shown, or all hidden again. Views come again (bridge.js). */
export const moneyEyeAll = () => ml.toggleAll()

/** The spending card's own eye (moneyLock.js toggleSpending). */
export const moneyEyeSpending = () => ml.toggleSpending()

/** Folds or unfolds the homescreen's buckets (kept until Money is left). */
export const moneyBucketsFold = () => ml.toggleBuckets()

/** A bucket's eye: its amounts shown or hidden. */
export async function moneyEyeBucket(id) {
  const user = await getCurrentUser()
  const ids = [...await mo.loadBuckets(user.id), ...await mo.loadBuckets(user.id, { archived: true })].map((x) => x.bucket.id)
  ml.toggleBucket(id, ids)
}

/** A budget's editor (Money.jsx BudgetEditor): its form; a new one's from today to the month's end, in ARS. */
export async function budgetEditor(id = null) {
  const user = await getCurrentUser()
  const b = id ? (await mo.loadBudgets(user.id)).find((x) => x.id === id) : null
  const d = new Date()
  return {
    title: b ? t('Budget') : t('New budget'),
    text: t('A limit on what goes out of your buckets in one currency, between two days: spending, not moves.'),
    form: {
      currency: b?.currency ?? 'ARS', limit: b ? String(b.limit) : '',
      from: b?.from ?? toDateStr(d), to: b?.to ?? toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
    },
    canDelete: !!b, question: t('Delete this budget?'),
  }
}

/** Saves a budget's form (`id` null: a new one): {alert} (null: saved). */
export async function saveBudgetForm(id, form) {
  const user = await getCurrentUser()
  return { alert: (await mo.saveBudget({ id: id ?? undefined, userId: user.id }, form))?.alert ?? null }
}

/** Deletes a budget (asked already). */
export const deleteBudget = (id) => mo.removeBudget({ id }, null)

// --- Money's password (moneyLock.js; Money.jsx MoneyGate, LockBox, PasswordSheet) ---------------------------------

/** Opens Money if `password` is the current user's: whether it was. Watched views then come again (bridge.js). */
export const moneyUnlock = async (password) => ml.unlock(await getCurrentUser(), password ?? '')

/** Money is left (the app out of sight): its password again next time. */
export const lockMoney = () => ml.lock()

/** Sets the current user's password (empty: removed): {alert} when the two differ. */
export async function setMoneyPassword(password, again) {
  if ((password ?? '') !== (again ?? '')) return { alert: t('The two passwords differ.') }
  const user = await getCurrentUser()
  if (password || ml.hasLock(user)) await ml.setLock(user, password ?? '')
  return { alert: null }
}

/** The password sheet's texts: its title and what it says. */
export async function moneyPasswordSheet() {
  const had = ml.hasLock(await getCurrentUser())
  return {
    title: had ? t('Change the password') : t('Set a password'),
    text: `${t('Money asks for it before it shows, each time: after another tracker, or the app was in the background.')}${had ? ` ${t('Leave both empty to remove it.')}` : ''}`,
  }
}

/** Syncs the shared buckets and channels now (moneyShare.js; the web screens do it every 20 s while open): errors. */
export const moneySync = () => ms.syncShared()

/**
 * The +/− and move sheets (Money.jsx EntrySheet, TransferSheet): the user's buckets (the last used first), the
 * currencies known, and each sheet's new form (`bucketId`: the bucket +/− starts on).
 */
export async function moneySheets(bucketId = null, entryId = null) {
  const user = await getCurrentUser()
  const changing = entryId ? await db.money.get(entryId) : null
  const list = mo.byWeeklyUse(await mo.loadBuckets(user.id)).map((x) => x.bucket)
  const known = new Set(list.flatMap((b) => b.currencies ?? []))
  for (const e of await db.money.toArray()) if (e.currency) known.add(e.currency)
  const b = list.find((x) => x.id === bucketId) ?? list[0]
  const [from, to] = [list[0], list[1] ?? list[0]]
  const now = toLocalInput(new Date())
  return {
    buckets: list.map((x) => ({ id: x.id, name: x.name, currencies: x.currencies ?? [], several: mo.memberIds(x).length > 1 })),
    currencies: [...known],
    categories: (await mo.loadCategories()).map((c) => ({ value: c, label: mo.categoryName(c) })),
    entry: changing ? mo.entryForm(changing)
      : { bucketId: b?.id ?? '', sign: -1, amount: '', currency: b?.currencies?.[0] ?? '', datetime: now, note: '', category: '', product: null, pooled: false, opening: false },
    // A food bought, as the picker shows it (the entry being changed).
    picked: changing?.product?.itemId ? { id: changing.product.itemId, label: changing.product.label } : null,
    move: {
      from: from?.id ?? '', to: to?.id ?? '', outAmount: '', outCurrency: from?.currencies?.[0] ?? '', inCurrency: from?.currencies?.[0] ?? '',
      mode: 'price', inAmount: '', price: '', priceOf: 'in', datetime: now, note: '', pooled: false,
    },
  }
}

/** Makes a category (Money.jsx BoughtFields "+ new category…"): {category} (maybe one already there), or {alert}. */
export async function moneyCategoryAdd(name) {
  const r = await mo.addCategory(name ?? '')
  return { category: r.category ?? null, alert: r.alert ?? null }
}

/** A category's past items and units (not Food's), the last used first: suggestions. */
export const moneyCategoryItems = (category) => mo.categoryItems(category)

/** Money out's food picked before a category (Money.jsx BoughtFields `foodFirst`): {category}, the Food it goes under (money.js moneyFoodCategory). */
export async function moneyFoodCategory(itemId) {
  return { category: (await mo.moneyFoodCategory((await ctxNow()).items.get(itemId))) ?? null }
}

/**
 * Saves a +/− form: {alert} (null: saved). Out, its category ('' none) and item: Food's a food {itemId, label,
 * amount, unit} (an own food's label made here), another's free text.
 */
export async function saveMoneyEntry(form) {
  let product = form.product
  // An own food's label as the web's picker gives it; a reference database's (not in items) as the search showed it.
  const item = product?.itemId && await db.items.get(product.itemId)
  if (item) product = { ...product, label: itemLabel(item) }
  return { alert: (await mo.addEntry({ ...form, product }))?.alert ?? null }
}

/** What a move form shows (TransferSheet): whether it changes currency, the amount it puts in, the price's currencies. */
export function movePreview(form) {
  const received = receivedAmount(form)
  const [unitOf, otherOf] = form.priceOf === 'in' ? [form.inCurrency, form.outCurrency] : [form.outCurrency, form.inCurrency]
  return {
    exchange: !!(form.outCurrency && form.inCurrency && form.outCurrency !== form.inCurrency),
    received: Number.isFinite(received) && received > 0 ? mo.money(received) : '–', unitOf, otherOf,
  }
}

/** The move form with its price the other way round. */
export const moveSwap = (form) => ({ ...form, ...swappedPrice(form) })

/** Saves a move form: {alert} (null: saved). */
export async function saveMove(form) {
  const received = receivedAmount(form)
  return { alert: (await mo.addTransfer({ ...form, inAmount: Number.isFinite(received) ? String(received) : '' }))?.alert ?? null }
}

/**
 * A bucket's screen (Money.jsx Bucket): balances, what's whose, who owes whom (`settle`, `pending`), its history.
 * {missing}: no such bucket here.
 */
export async function bucketScreen(id) {
  const user = await getCurrentUser()
  const shut = lockedView(user, { id })
  if (shut) return shut
  const d = await mo.loadBucket(id)
  if (!d) return { id, missing: t('No such bucket here.') }
  const { bucket, entries, history, members } = d
  const name = (pid) => members.find((m) => m.id === pid)?.name ?? t('someone')
  const several = members.length > 1
  const standing = several ? mo.standings(entries, members.map((m) => m.id)) : {}
  const asks = mo.deleteAsks(entries)
  const pending = several ? pendingPayments(entries) : []
  const settle = several ? mo.settlement(standing) : []
  const shown = ml.isShown(id)
  const amount = (v, c) => `${shown ? mo.money(v) : HIDDEN} ${c}`
  return {
    id, title: bucket.name, subtitle: [members.map((m) => m.name).join(', '), bucket.archived && t('archived')].filter(Boolean).join(' · '),
    shared: ms.isShared(bucket), several, hasLock: ml.hasLock(user), shown, eye: eyeLabel(shown, bucketAmounts(bucket.name)),
    balances: mo.shownBalances(bucket, entries).map(([c, v]) => eyedAmount(v, c, shown)),
    people: members.length > 1 ? members.map((m) => {
      const own = Object.entries(standing).map(([c, mm]) => [c, mm.get(m.id) ?? 0]).filter(([, v]) => Math.abs(v) >= 0.005)
      return { name: m.name, amounts: own.map(([c, v]) => eyedAmount(v, c, shown)) }
    }) : [],
    waiting: ms.isShared(bucket) && await ms.waiting(bucket) ? t('Waiting for everyone in it to open Money once: the bucket syncs after.') : null,
    asks: asks.size ? t('Asked to delete it: {names}. It goes once everyone has.', { names: [...asks].map(name).join(', ') }) : null,
    settle: settle.map((p) => ({
      text: t('{from} pays {to}', { from: name(p.from), to: name(p.to) }), amount: amount(p.value, p.currency), mine: p.from === user.id,
      pay: { to: p.to, value: p.value, currency: p.currency },
      question: t('Did you pay {to} {amount}? It counts once they confirm it.', { to: name(p.to), amount: amount(p.value, p.currency) }),
    })),
    pending: pending.map((e) => ({
      id: e.id, text: t('{from} paid {to}', { from: name(e.by), to: name(e.to) }), amount: amount(e.value, e.currency),
      waiting: e.to === user.id ? null : t('waiting for {name} to confirm', { name: name(e.to) }), canConfirm: e.to === user.id,
    })),
    even: settle.length === 0 && pending.length === 0 ? t('Everyone’s even.') : null,
    history: history.map((e) => ({ id: e.id, ...historyLine(e, history, name, shown), editable: mo.canEdit(e, bucket) })),
    currencies: bucket.currencies ?? [],
  }
}

/** "I paid it": a payment to `pay.to` in the bucket, counting once they confirm it. */
export async function bucketPay(bucketId, pay) {
  const user = await getCurrentUser()
  return { alert: (await mo.addPayment({ bucketId, by: user.id, to: pay.to, amount: pay.value, currency: pay.currency }))?.alert ?? null }
}

/** The payee confirms a payment (an entry's id). */
export async function bucketConfirm(entryId) {
  const e = await db.money.get(entryId)
  if (e) await mo.confirmPayment(e)
}

/** Cancels an entry (asked natively first: Money.jsx asks 'Cancel this entry?'). */
export async function bucketCancel(entryId) {
  const e = await db.money.get(entryId)
  if (e) await mo.cancelEntry(e, null)
}

/** Gives some of the user's in the bucket to it: `form` {amount, currency, note}. {alert}. */
export async function bucketGift(bucketId, form) {
  const user = await getCurrentUser()
  return { alert: (await mo.addGift({ bucketId, by: user.id, ...form }))?.alert ?? null }
}

/**
 * A bucket's editor (Money.jsx BucketEditor; `id` null: a new one): its form, the app's users (owners, when there's
 * more than one), the user's people (`locked`: in it already), others in it, and what deleting says.
 */
export async function bucketEditor(id = null) {
  const user = await getCurrentUser()
  const bucket = id ? await db.buckets.get(id) : null
  const users = await db.users.toArray()
  const people = await db.people.where('userId').equals(user.id).toArray()
  const inAlready = new Set((bucket?.shared?.members ?? []).filter((m) => !m.userId).map((m) => m.key))
  const shared = ms.isShared(bucket)
  const asked = bucket ? mo.deleteAsks(await mo.entriesOf(bucket.id)).has(user.id) : false
  return {
    isNew: !bucket, title: bucket ? t('Edit bucket') : t('New bucket'),
    form: mo.bucketForm(bucket, user.id),
    users: users.length > 1 ? users.map((u) => ({ id: u.id, name: u.name })) : [],
    people: people.map((p) => ({ key: p.key, name: p.name, locked: inAlready.has(p.key) })),
    others: (bucket?.shared?.members ?? []).filter((m) => !m.userId && !people.some((p) => p.key === m.key)).map((m) => m.name || t('someone')),
    note: people.length ? t('Each sees and adds to this bucket only. Once in, they stay.') : t('Nobody to share with yet:'),
    archived: !!bucket?.archived, shared, asked,
    deleteLabel: shared ? (asked ? t('Asked to delete') : t('Ask to delete')) : t('Delete'),
    deleteQuestion: bucket && (shared
      ? t('Ask to delete “{name}”? It goes, for everyone, once everyone in it has asked too.', { name: bucket.name })
      : t('Delete “{name}” and its history?', { name: bucket.name })),
  }
}

/** Saves a bucket's form (`id` null: a new one): {alert, id}. */
export async function saveBucketForm(id, form) {
  const r = await mo.saveBucket(id ? await db.buckets.get(id) : null, form)
  return { alert: r.alert ?? null, id: r.id ?? null }
}

export const bucketArchive = (id, archived) => mo.setArchived(id, !!archived)

/** Deletes a bucket (asked natively first); a shared one: asks for it to be deleted. {gone}: whether it's gone now. */
export async function bucketDelete(id) {
  const bucket = await db.buckets.get(id)
  if (!bucket) return { gone: true }
  if (ms.isShared(bucket)) {
    await mo.askToDelete(id, (await getCurrentUser()).id)
    return { gone: false }
  }
  return { gone: await mo.removeBucket(bucket, null) }
}

/** People you share with (Money.jsx People): the user's list, and their own link and its QR (null: no backup). */
export async function moneyPeople() {
  const user = await getCurrentUser()
  const shut = lockedView(user, { user: user.name })
  if (shut) return shut
  const list = await db.people.where('userId').equals(user.id).sortBy('name')
  const mine = await ms.myPersonLink(user)
  return {
    user: user.name, hasLock: ml.hasLock(user),
    list: list.map((p) => ({
      id: p.id, name: p.name, short: `${p.key.slice(0, 8)}…`,
      question: t('Take {name} off your people? Buckets already shared with them stay shared.', { name: p.name }),
    })),
    mine: mine && { link: mine.link, qr: qrRows(mine.link) },
    noBackup: mine ? null : t('Set up the backup first: sharing goes through it.'),
  }
}

/** Adds someone by what's pasted (their link or key) and the name typed: {alert}. */
export async function addPersonFrom(text, typed) {
  const user = await getCurrentUser()
  const { key, name } = personFrom(text ?? '', typed ?? '')
  return { alert: (await mo.addPerson(user.id, key, name))?.alert ?? null }
}

/** Takes someone off the user's people (asked natively first). */
export async function dropPerson(id) {
  const p = await db.people.get(id)
  if (p) await mo.removePerson(p, null)
}

/** Someone's link (Money.jsx PersonLink, `#/person?key=…&name=…`): what adding them means, for the current user. */
export async function personIntro() {
  const user = await getCurrentUser()
  return lockedView(user, { text: '' }) ?? { text: t('Add them to {user}’s people? Buckets they share with {user} then show up here, and {user} can share buckets with them.', { user: user.name }) }
}
