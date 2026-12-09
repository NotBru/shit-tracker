import { addScaled, bounds, zero } from './stats'
import { translated } from './i18n'

// Known nutrient keys. Values are stored per ingredient as { value, text } (plus the digits' delta, kept but unused).
// `default: 0` = preset to 0 (design.md); anything else not filled in is stored as NaN.
export const NUTRIENTS = translated([
  { key: 'energy', label: 'Energy', unit: 'kcal' },
  { key: 'proteins', label: 'Proteins', unit: 'g', default: 0 },
  { key: 'fat', label: 'Fat', unit: 'g', default: 0 },
  { key: 'saturatedFat', label: 'Saturated fat', unit: 'g' },
  { key: 'monounsaturatedFat', label: 'Monounsaturated fat', unit: 'g' },
  { key: 'polyunsaturatedFat', label: 'Polyunsaturated fat', unit: 'g' },
  { key: 'omega3Mg', label: 'Omega-3', unit: 'mg' }, // was `omega3`, in g (upgrade.js)
  { key: 'epaDha', label: 'EPA + DHA', unit: 'mg' }, // part of the omega-3: the long-chain ones (fish, seafood)
  { key: 'transFat', label: 'Trans fat', unit: 'g' },
  { key: 'cholesterol', label: 'Cholesterol', unit: 'mg' },
  { key: 'carbohydrates', label: 'Carbohydrates', unit: 'g', default: 0 },
  { key: 'sugars', label: 'Sugars', unit: 'g' },
  { key: 'addedSugars', label: 'Added sugars', unit: 'g' },
  { key: 'fibers', label: 'Fibers', unit: 'g' },
  { key: 'sodium', label: 'Sodium', unit: 'mg' },
  { key: 'salt', label: 'Salt', unit: 'g' },
  { key: 'potassium', label: 'Potassium', unit: 'mg' },
  { key: 'chloride', label: 'Chloride', unit: 'mg' },
  { key: 'calcium', label: 'Calcium', unit: 'mg' },
  { key: 'phosphorus', label: 'Phosphorus', unit: 'mg' },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg' },
  { key: 'iron', label: 'Iron', unit: 'mg' },
  { key: 'zinc', label: 'Zinc', unit: 'mg' },
  { key: 'copper', label: 'Copper', unit: 'mg' },
  { key: 'manganese', label: 'Manganese', unit: 'mg' },
  { key: 'fluoride', label: 'Fluoride', unit: 'mg' },
  { key: 'selenium', label: 'Selenium', unit: 'µg' },
  { key: 'chromium', label: 'Chromium', unit: 'µg' },
  { key: 'molybdenum', label: 'Molybdenum', unit: 'µg' },
  { key: 'iodine', label: 'Iodine', unit: 'µg' },
  { key: 'vitaminA', label: 'Vitamin A', unit: 'µg' },
  { key: 'vitaminB1', label: 'Vitamin B1 (thiamin)', unit: 'mg' },
  { key: 'vitaminB2', label: 'Vitamin B2 (riboflavin)', unit: 'mg' },
  { key: 'vitaminB3', label: 'Vitamin B3 (niacin)', unit: 'mg' },
  { key: 'vitaminB5', label: 'Vitamin B5 (pantothenic acid)', unit: 'mg' },
  { key: 'vitaminB6', label: 'Vitamin B6', unit: 'mg' },
  { key: 'vitaminB7', label: 'Vitamin B7 (biotin)', unit: 'µg' },
  { key: 'vitaminB9', label: 'Vitamin B9 (folate)', unit: 'µg' },
  { key: 'vitaminB12', label: 'Vitamin B12', unit: 'µg' },
  { key: 'vitaminC', label: 'Vitamin C', unit: 'mg' },
  { key: 'vitaminD', label: 'Vitamin D', unit: 'µg' },
  { key: 'vitaminE', label: 'Vitamin E', unit: 'mg' },
  { key: 'vitaminK', label: 'Vitamin K', unit: 'µg' },
  { key: 'alcohol', label: 'Alcohol', unit: 'g' },
  { key: 'caffeine', label: 'Caffeine', unit: 'mg' },
  { key: 'creatine', label: 'Creatine', unit: 'g' },
  { key: 'water', label: 'Water', unit: 'g' },
])

export const MACROS = ['proteins', 'fat', 'carbohydrates']

export function emptyNutrients() {
  return Object.fromEntries(
    NUTRIENTS.map((n) => [n.key, { value: n.default ?? NaN, delta: n.default === 0 ? 0 : NaN, text: '', deltaAuto: true }]),
  )
}

// Default Δ from the digits typed: one unit of the last digit, same precision as the input ("59.8" -> 0.1, "12" -> 1).
// A trailing dot means one decimal place: "3." is read as "3.0".
export function normalizeNumber(text) {
  const s = String(text).trim()
  return /^[+-]?\d+\.$/.test(s) ? `${s}0` : s
}

export function deltaFromInput(text) {
  const s = normalizeNumber(text)
  if (!s || Number.isNaN(Number(s))) return NaN
  if (Number(s) === 0) return 0 // a typed 0 is exact: it implies nothing
  const decimals = s.includes('.') ? s.split('.')[1].length : 0
  return Number((10 ** -decimals).toFixed(decimals))
}

// Built-in conversions to a base unit per dimension: the measures (calc.js converts with them).
export const BUILTIN_UNITS = {
  g: ['mass', 1], kg: ['mass', 1000], mg: ['mass', 0.001], oz: ['mass', 28.349523125], lb: ['mass', 453.59237],
  ml: ['volume', 1], l: ['volume', 1000], cl: ['volume', 10], dl: ['volume', 100],
  tsp: ['volume', 4.92892], tbsp: ['volume', 14.7868], cup: ['volume', 236.588], 'fl oz': ['volume', 29.5735],
}

/**
 * Counted units: any unit but a measure ("u", "portion", "potesito", "slice": what a food defines itself). A count
 * is exact, so its default error is 0; a typed Δ overrides it ("1 ± 0.5 slice").
 */
export const isCountUnit = (unit) => {
  const u = String(unit ?? '').trim().toLowerCase()
  return u !== '' && !Object.hasOwn(BUILTIN_UNITS, u)
}

/** Default error of an amount typed as `text` in `unit`: 0 for counted units, otherwise from the digits. */
export function autoAmountDelta(text, unit) {
  return isCountUnit(unit) ? 0 : deltaFromInput(text)
}

/**
 * An amount typed as `text` with its error typed as `deltaText`. A blank error defaults from the digits, like
 * nutrient values ("250" -> ±1, "1.5" -> ±0.1). Stored as {value, text, delta, auto}; the text keeps the precision.
 */
export function measure(text, deltaText, unit) {
  const t = normalizeNumber(text ?? '')
  const auto = String(deltaText ?? '').trim() === ''
  return {
    value: t === '' ? NaN : Number(t),
    text: t,
    delta: auto ? autoAmountDelta(t, unit) || 0 : Math.abs(Number(deltaText)) || 0,
    auto,
  }
}
/** Form texts from stored fields: the amount as typed, and the error (blank when it's the digits default). */
export const amountText = (value, text) => text ?? (Number.isFinite(value) ? String(value) : '')
export const deltaText = (delta, auto) => (auto || !Number.isFinite(delta) ? '' : String(delta))

// Calories shown everywhere: stored energy if known, otherwise Atwater estimate 4/4/9 (+7 alcohol), a linear
// combination of the macros' distributions (stats.js).
export function calories(n) {
  if (n.energy && Number.isFinite(n.energy.value)) return { ...n.energy, estimated: !!n.energy.estimated }
  const out = { ...zero(), estimated: true }
  for (const [k, f] of [['proteins', 4], ['carbohydrates', 4], ['fat', 9], ['alcohol', 7]]) {
    if (Number.isFinite(n[k]?.value)) addScaled(out, n[k], f)
  }
  return out
}

export function fmt(x, digits = 1) {
  if (!Number.isFinite(x)) return '–'
  return x.toFixed(Math.abs(x) >= 100 ? 0 : digits).replace(/\.0+$/, '')
}

/**
 * Decimals for showing amounts up to `x` (the largest on show): none from 10 up, one from 1, two below, so a small
 * amount (0.25 g of creatine, a target of 1.5 g of salt) isn't rounded to 0 or 1.
 */
export const digitsFor = (x) => (!(Math.abs(x) < 10) ? 0 : Math.abs(x) >= 1 ? 1 : 2)

/** "1800–2200", "≥ 120" or "≤ 2300" for a target range; "0.25–0.5" for a small one (digitsFor). */
export function rangeLabel({ min, max } = {}) {
  const hasMin = Number.isFinite(min)
  const hasMax = Number.isFinite(max)
  const d = digitsFor(Math.max(hasMin ? Math.abs(min) : 0, hasMax ? Math.abs(max) : 0))
  const f = (x) => fmt(x, d).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') // a target as typed: 0.5, not 0.50
  if (hasMin && hasMax) return `${f(min)}–${f(max)}`
  return hasMin ? `≥ ${f(min)}` : `≤ ${f(max)}`
}

/** Decimals for a nutrient total `n` ({value, v, s}) on show with its interval: digitsFor its high end. */
export const digitsOfTotal = (n) => digitsFor(Math.max(Math.abs(n.value), Math.abs(bounds(n)[1])))

/** A nutrient's interval around its value, "±12" or, when lopsided, "−10 +14" (stats.js bounds). */
export function pmText(n, digits = 1) {
  const [lo, hi] = bounds(n)
  const a = fmt(n.value - lo, digits)
  const b = fmt(hi - n.value, digits)
  return a === b ? `±${a}` : `−${a} +${b}`
}

/** "1912–2288": a nutrient's interval. */
export const rangeText = (n, digits = 0) => bounds(n).map((x) => fmt(x, digits)).join('–')
