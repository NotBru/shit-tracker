# Open Food Facts: impossible values left out before import

- **Date:** 2026-11-13
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (V2 external databases); user in chat:
  "What's that Vitamin A value? oww. Make it right, in my own DB at least. Then check the OFF database (do we have it
  locally?); filter those that are clearly wrong first, programmatically"

## Context

The user's own food "Aceite puro de girasol · AGD" (OFF 7790272001029) had 553,800 µg of vitamin A per 100 ml. OFF
has `vitamin-a_serving` 0.072 g; the label photo has no vitamin A at all, but "Vitamina E 7.2 mg, 72% VD" per 13 ml:
someone typed the 72 % into vitamin A, in grams. Fixed in the user's data from the label (vitamin A removed;
vitamin E 55.38 mg, saturated 9.231, mono 32.31, poly 49.23 g per 100 ml).

OFF locally: only a test import from 2026-11-03 (390,453 products, ~10% of the copy, the lowest barcodes, so US-heavy)
in an old session's scratchpad; production's copy (3.7 M products) is on the VPS. Surveyed the sample:

- ~5% of products are impossible as a whole: fat 373 g/100 g (Miracle Whip), carbohydrates 130 g, salt 1,640 g,
  4,590 kcal. Values per serving or per package typed as per 100 g, so all of the product's values are suspect.
- ~2% have an energy that disagrees with its kJ: the kcal field holds the kJ number, 0, or a per-serving value
  (Le Beurre Tendre: 375 kcal beside 3,060 kJ and 82 g of fat). No single pattern (ratios spread from 0.2 to 17).
- ~0.3% have one micronutrient beyond any food (vitamin K 69.6 g in broccoli, B12 5 mg in liver sausage).
- Our copy matches live OFF for every product checked: these are OFF's data, not our import.

## Decision

`app/src/offCheck.js`, run by `offDraft` on every OFF product (our copy and OFF itself alike):

- **Whole product rejected** (keeps name, brand and sizes, no values): a mass nutrient > 101 g/100 g or negative;
  proteins + fat + carbohydrates > 110 g (per-serving labels rounded to the gram, scaled up, overshoot 100 by a few);
  alcohol > 100% vol; a part > its whole + 1 g (saturated/mono/poly/trans/omega-3 > fat, sugars > carbohydrates);
  energy impossible in both kcal and kJ.
- **Energy**: kcal or kJ / 4.184, whichever is possible: ≤ 950 kcal (pure fat is 900) and ≤ 1.25 × the macros'
  energy + 30 (carbohydrates at 4 kcal/g even with fiber or polyols in them, fiber 2, ethanol 7). Only the upper bound:
  energy below the macros' is real for polyols and fiber. When both are possible but differ by > 15% + 10 kcal, the
  one nearer the macros' energy is taken.
- **One value dropped**: a micronutrient above 3× the richest food in CIQUAL and USDA, or the physical limit (sodium
  41 g, salt being 39.3% sodium; calcium 40 g, carbonate being 40%); B vitamins higher, for fortified nutritional yeast
  (~65 mg B1/B2/B6, ~120 µg B12 per 100 g); vitamin C 15 g, for ascorbic-acid powders (Fruit-Fresh 13.8 g). Added
  sugars above the sugars (+ 1 g). A negative micronutrient.
- The search list says what was left out, in the hit's subtitle (web and Android show it): "⚠ Left out, impossible:
  vitamin-a 0.554 g" or "⚠ Impossible values (fat 373 g): none imported, type them from the label".
- A text search drops rejected products; a barcode still finds its product (the user is holding it), with no values.

Sample results: 17,520 products rejected (4.5%), 9,128 with a value dropped or kJ taken (2.3%).

## Alternatives considered

- **Filter at the server's import** (`off/server.mjs`): the copy would be clean and its 24 hits all usable, but OFF
  itself (the fallback) would still give the bad values, and the server image only copies `server.mjs`. The app is the
  one place both pass through. The copy's text search can now return fewer than 24 usable hits.
- **Only drop the bad field** for impossible macros: when fat is 373 g, the rest of the product was entered the same
  way; keeping its other values would import a consistent-looking wrong food.
- **Reject on energy far below the macros**: polyol sweets, erythritol and high-fiber foods are legitimately below.
- **Caps per nutrient from OFF's own percentiles**: they'd move with OFF's errors; foods' real maxima don't.

## Consequences

- Dietary supplements (vitamin tablets, ~5,000 µg vitamin D per 100 g) lose their micronutrients; they're typed in
  as own foods anyway (see the supplements category).
- Errors within the plausible ranges (a µg/mg mix-up on a small value, fat 39 g on a butter with matching kJ) pass.
- The user's own foods checked with the same rules: the 15 from OFF and all 76 own foods per g or ml pass (after the
  AGD fix).

## Open questions

- Report the AGD error upstream to OFF (the vitamin E in vitamin A's field)? Not done: it publishes under the user's
  name or an account.
