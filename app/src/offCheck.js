// Open Food Facts values that can't be right, found before they're imported (external.js, offDraft). OFF is typed in
// by anyone, and a value per serving or per package entered as per 100 g, or a % of daily value in a nutrient's
// field, gets there (sunflower oil with 554 mg of vitamin A per 100 ml, from its label's "Vitamina E 72%").
// Survey of 390k products: docs/execution/2026-11-13-off-implausible-values.md.
//
// - The product's values are impossible as a whole (more than 100 g of something in 100 g, more energy than its
//   macros give in both kcal and kJ, a part bigger than its whole): the product keeps its name and sizes, but none of its values.
// - One micronutrient beyond any food (3× the richest food in CIQUAL and USDA, or more for fortified foods), or
//   negative: that value is dropped.
//
// Input: OFF's nutriments, `<nutrient>_100g` in g (kcal, kJ, % vol). Output: { nutriments, problem }, the nutriments
// left to import, what was wrong (`problem`, null when nothing was) and whether it was the whole product (`whole`).

// Nutrients in g per 100 g: none can exceed 100 (+ 1 for rounding).
const MASS = ['proteins', 'fat', 'carbohydrates', 'sugars', 'added-sugars', 'fiber', 'saturated-fat', 'monounsaturated-fat',
  'polyunsaturated-fat', 'omega-3-fat', 'trans-fat', 'salt', 'water', 'creatine']

// Parts of a whole: a part can't exceed it (+ 1 g for rounding).
const PARTS = [
  ['fat', ['saturated-fat', 'monounsaturated-fat', 'polyunsaturated-fat', 'trans-fat', 'omega-3-fat']],
  ['carbohydrates', ['sugars']],
]

// Micronutrients, in g per 100 g: 3× the richest food in CIQUAL 2025 and USDA FoodData Central (in brackets), or
// the physical limit where that's lower.
const MICRO_MAX = {
  cholesterol: 9.3, // calf brain 3.1 g
  sodium: 41, // salt is 39.3% sodium (labels round it to 40 g)
  potassium: 50, // cream of tartar 16.5 g
  chloride: 62, // salt is 60.7% chloride
  calcium: 40, // calcium carbonate is 40% calcium (lithothamnion 30.4 g)
  phosphorus: 30, // baking powder 9.9 g
  magnesium: 8, // dried sea lettuce 2.66 g
  iron: 0.62, // dried gut weed 205 mg
  zinc: 0.27, // canned oysters 91 mg
  copper: 1.1, // a toddler formula 370 mg
  manganese: 0.81, // a shake powder 269 mg
  fluoride: 0.05, // tea leaves, up to ~40 mg (the databases' instant teas: 0.6 mg)
  selenium: 0.0058, // brazil nuts 1.9 mg
  chromium: 0.002, // brewer's yeast, ~0.1 mg (not in the databases)
  molybdenum: 0.0035, // dry beans 1.15 mg
  iodine: 1.4, // dried kelp 459 mg
  'vitamin-a': 0.09, // cod liver oil 30 mg
  // B vitamins: fortified nutritional yeast has ~65 mg of B1, B2 and B6 and ~120 µg of B12 per 100 g, more than any
  // food in the databases; the limits leave room for it.
  'vitamin-b1': 0.2, // yeast extract 23 mg
  'vitamin-b2': 0.2, // yeast extract 17.5 mg
  'vitamin-pp': 1, // yeast extract 128 mg
  'pantothenic-acid': 0.4, // royal jelly 133 mg
  'vitamin-b6': 0.2, // a fortified drink powder 8 mg
  biotin: 0.002, // sorghum bran 109 µg
  'vitamin-b9': 0.0114, // yeast extract 3.8 mg
  'vitamin-b12': 0.002, // royal jelly 150 µg
  'vitamin-c': 15, // acerola 2.85 g; ascorbic-acid anti-browning powders (Fruit-Fresh) 13.8 g
  'vitamin-d': 0.00075, // cod liver oil 250 µg
  'vitamin-e': 0.45, // wheat germ oil 149 mg
  'vitamin-k': 0.0051, // dried basil 1.7 mg
  caffeine: 17, // instant tea powder 5.7 g
}

const fmt = (x) => String(Number(x.toPrecision(3)))

export function offCheck(nutriments = {}) {
  const v = (k) => {
    const x = nutriments[`${k}_100g`]
    return typeof x === 'number' && Number.isFinite(x) ? x : undefined
  }
  const whole = (problem) => ({
    nutriments: Object.fromEntries(Object.entries(nutriments).filter(([k]) => !k.endsWith('_100g'))),
    problem, whole: true,
  })

  for (const k of ['energy-kcal', 'energy-kj', 'alcohol', ...MASS]) if (v(k) < 0) return whole(`${k} ${fmt(v(k))}`)
  for (const k of MASS) if (v(k) > 101) return whole(`${k} ${fmt(v(k))} g`)
  // A label's values per serving, rounded to the gram, scaled to 100 g can add up to a few grams over 100.
  const p = v('proteins') ?? 0, f = v('fat') ?? 0, c = v('carbohydrates') ?? 0
  if (p + f + c > 110) return whole(`proteins + fat + carbohydrates ${fmt(p + f + c)} g`)
  if (v('alcohol') > 100) return whole(`alcohol ${fmt(v('alcohol'))}% vol`)
  for (const [of, parts] of PARTS) {
    for (const k of parts) if (v(of) !== undefined && v(k) > v(of) + 1) return whole(`${k} ${fmt(v(k))} g > ${of} ${fmt(v(of))} g`)
  }
  // Energy: kcal, or kJ / 4.184, whichever is possible. It can't be over 950 kcal (pure fat is 900), nor more than the
  // macros give (carbohydrates at 4 kcal/g even when they include fiber or polyols, ethanol 7 kcal/g; + 25% and 30 kcal
  // for organic acids and rounding). It can fall short of them (polyols, fiber), so only that bound is checked. When
  // both are possible but disagree, the one nearer the macros' energy is taken: often one of them was typed in the
  // other's field, or per serving.
  const dropped = []
  const kept = { ...nutriments }
  const macros = v('proteins') !== undefined && v('fat') !== undefined && v('carbohydrates') !== undefined
  const most = 4 * p + 9 * f + 4 * c + 2 * (v('fiber') ?? 0) + 7 * 0.789 * (v('alcohol') ?? 0)
  const possible = (e) => e !== undefined && e <= 950 && (!macros || e <= 1.25 * most + 30)
  const kcal = v('energy-kcal'), fromKj = v('energy-kj') !== undefined ? v('energy-kj') / 4.184 : undefined
  if (kcal !== undefined || fromKj !== undefined) {
    const e = kcal ?? fromKj
    if (!possible(kcal) && !possible(fromKj)) {
      return whole(`${fmt(e)} kcal${macros && e <= 950 ? `, more than its macros' ${fmt(most)}` : ''}`)
    }
    const useKj = kcal !== undefined && possible(fromKj) &&
      (!possible(kcal) || (macros && Math.abs(fromKj - kcal) > 0.15 * fromKj + 10 && Math.abs(fromKj - most) < Math.abs(kcal - most)))
    if (useKj) {
      delete kept['energy-kcal_100g']
      dropped.push(`energy-kcal ${fmt(kcal)} (kJ's ${fmt(fromKj)} kcal taken)`)
    }
  }

  for (const [k, max] of Object.entries(MICRO_MAX)) {
    if (v(k) > max || v(k) < 0) {
      delete kept[`${k}_100g`]
      dropped.push(`${k} ${fmt(v(k))} g`)
    }
  }
  // Added sugars beyond the sugars: the added ones are the doubtful value (often OFF's own estimate).
  if (v('added-sugars') !== undefined && v('sugars') !== undefined && v('added-sugars') > v('sugars') + 1) {
    delete kept['added-sugars_100g']
    dropped.push(`added-sugars ${fmt(v('added-sugars'))} g > sugars ${fmt(v('sugars'))} g`)
  }
  return { nutriments: kept, problem: dropped.length ? dropped.join(', ') : null, whole: false }
}
