# Own foods: missing nutrients filled from reference proxies, Argentine fortification, creatine and caffeine

- **Date:** 2026-11-14
- **Status:** superseded by [2026-11-25-own-foods-fills-removed](2026-11-25-own-foods-fills-removed.md)
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (foods, nutrients, error model); request in chat; `TODOs.md` ("fix the missing ones")

## Context

The user: "Research the missing nutrients from my manual entries … until you're confident enough." 78 own foods
without components (labels, OFF copies, earlier estimates) left most of the app's 44 nutrients empty, so every total
with them was flagged missing. Done in the user's data (through the log-food tool), not in the code.

## Decision

77 foods filled (the "Comida no recordada" placeholder left alone), ~2600 values, only where a value was empty: no
label value changed. Each tagged `filled in: Claude estimate`.

- **Proxy per food**: the closest CIQUAL food, USDA as fallback per nutrient; a mixture of ingredients for dishes
  and confections (chimichurri, chipá, empanadas, fainá, Franui, Marroc…).
- **Scaling** to the food's own label: fat fractions by fat (mono/poly from the unsaturated left after the label's
  saturated); sugars and fibre by carbohydrates; minerals and vitamins by protein (meat, fish, dairy), by energy
  (mixtures, bakery, sweets), by caffeine (coffee) or as is (drinks, fruit, oil); fat-soluble vitamins of meat and
  dairy by fat. Water by mass balance (proxy's ash plus the label's salt). Salt = 2.5 × sodium; chloride from the
  proxy, else 1.5 × sodium (≥150 mg) or 1 × sodium.
- **Wheat flour enrichment (Ley 25.630, art. 3: all wheat flour sold in the country)**: per kg Fe 30, folic acid 2.2,
  thiamine 6.3, riboflavin 1.3, niacin 13 mg, added × the food's estimated flour share (pan flauta 72 %, tapas
  52–58 %, facturas 42–50 %…), baking retention B1 and folic acid 0.8, B2 0.9. CIQUAL's French breads have none of
  it. Brazil's minimum (Fe 4.2 mg, folic acid 140 µg per 100 g flour) for KitKat and Trento. USDA bakery proxies
  already carry US enrichment (empanada de carne, tequeños, Oreo): not added again.
- **Iodized salt (Ley 17.259, 1 part in 30 000 ± 25 %, ≈33 µg I/g)** only where home salt goes in (chimichurri,
  fainá): art. 8 exempts industrial salt, so processed foods keep their proxy's iodine.
- **Creatine** (a user target): g per g of protein, 0.021 raw and 0.015 cooked beef/pork/chicken (≈0.45 and
  0.4 g/100 g: Purchas 2004, Mora 2008, Harris 1997), 0.03 sprats (herring family), 0.002–0.005 skin and membrane;
  0 for dairy and plants.
- **Caffeine** (a user target): from the cocoa share, milk chocolate ~20 and 50 % dark ~45 mg/100 g (USDA 167587,
  170273); coffee from its own label.
- **Trans fat** as a share of fat where no proxy has it: ruminant 3–3.5 %, beef-tallow pastries 3 %, else 0.5–1 %.
- **Fixes to labels' gaps**: sports drinks get only their labels' vitamins (CIQUAL's sports drink is a fortified
  average); oat drink selenium 1 µg (CIQUAL's 10 is a limit); crisps' niacin from USDA (CIQUAL's 19 mg is off).
- **Categories** of three own estimates corrected: helado 0401 → 0801, membrillo 3103 → 0704, fainá → 0104.

Left empty: biotin, chromium, molybdenum, fluoride (no proxy has them; nor do CIQUAL's foods), Gandara's added sugars.

## Alternatives considered

- **Leave the gaps**: totals stay flagged missing; the user asked for them filled.
- **A per-nutrient error for estimated values**: the app has none (a value's error is its category CV plus its
  digits); values were rounded to 2 significant figures, and the trace and vitamin CVs are wide already.

## Consequences

- Estimated micronutrients look as certain as label ones in the app; the `filled in` tag is the only mark.
- Found in the user's own entries, raised in chat, then fixed on their go:
  - Alfajorcito Marroc: its OFF entry (7730303010330, no serving size) is per piece. 97 kcal with 18.4 g of
    macros needs ≥ 19 g, so it's taken as a 20 g serving: every value × 5, water 2 g, added sugars 30 g.
  - Vacío vacuno: saturated fat was the total fat copied (ARGENFOODS has no fatty acids). Now 7.7 / 7.4 / 0.57 g
    from the Argentine beef profile.
  - La Serenísima Zero Lactosa: the label (OFF 7790742333605) says 0.65 g saturated per 100 ml, not 1.
  - Pringles: category 0202, as CIQUAL files crisps. The fill now comes from USDA's crisps made from dried
    potatoes (fdc:169678), not ordinary chips (vitamin C 14 → 1.9 mg per 25 g).
  - Salamín (La Campestre) left as is: the label was copied.
  - Magnesium of the coffees (found in a diet review): USDA espresso's 80 mg/100 g (fdc:171891) is an outlier, its
    Mg:K far above any bean's. Now scaled by caffeine from brewed coffee (fdc:171890, 3 mg per 40 mg caffeine):
    Café (moka) 57 → 11 mg/100 g, Espresso doble 49 → 10 mg per unit.
  - ENA whey: its proxy (fdc:173180) is a commercial powder with added minerals (P 1321 mg/100 g). Per 31 g now
    Mg 62 → 12, P 423 → 75 mg, as an unfortified concentrate + isolate blend (the user's word; attribute `blend`
    now says so). Average magnesium over 2026-10-15…11-13: 424 → 299 mg/day.

## Open questions

- A fill skill (the TODO) or a per-nutrient "estimated" flag with its own error, if this is to be repeated.
