# Omega-3 in mg, EPA + DHA apart, CIQUAL's omega-3 rebuilt

- **Date:** 2026-12-09
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Foods → nutrients: fat kinds); request in chat
- **Supersedes, in part:** [omega3-creatine](2026-10-17-omega3-creatine.md) (omega-3's unit and CIQUAL sum)

## Context

The user's omega-3 target (0.25–0.5 g: the EPA + DHA recommendation) was passed by every day's total, 0.5–2 g, which
they rightly found implausible. Two causes:

- **Bad data.** CIQUAL's omega-3 was ALA + EPA + DHA, each "< x" taken as x/2 ± x/2 and added up. Raw carrot (all
  three "< 0.15") came to 0.225 g/100 g, three times its polyunsaturated fat (real ALA ≈ 0.002 g). 147 CIQUAL foods had
  more omega-3 than polyunsaturated fat, and every "< 0.01" EPA and DHA in a pastry or a vegetable added 10 mg/100 g.
- **The wrong measure.** 250–500 mg/day is advice for EPA + DHA (fish), not ALA + EPA + DHA (ALA: about 1.6 g/day for
  men). The app had no EPA + DHA.

They asked for omega-3 in mg, EPA + DHA tracked apart, the CIQUAL rebuild, and the reference data fixed so fish
omega-3 is tracked properly.

## Decision

- **Nutrients** (`nutrients.js`): `omega3Mg` (Omega-3, mg) replaces `omega3` (g); `epaDha` (EPA + DHA, mg) follows it.
  Energy chart: EPA + DHA is a kind of omega-3, itself of polyunsaturated fat (`energy.js` `perG`: mg → g). Label:
  under omega-3. Explore: 0.009 kcal/mg. Error class: fat, as omega-3 was.
- **Stored data: a new key, not a format bump.** A food's or target's `omega3` (g) becomes `omega3Mg` (mg, ×1000) where
  rows come in (`upgrade.js`): this device's database (Dexie v23), imports (`readImport`), the backup's copies
  (`backup.js tablesOf`, base and cloud alike, so the three-way merge sees converted rows on every side) and the log-food
  tool. The key says the unit, so converting is idempotent, and a phone on an older app that still writes `omega3` (g)
  is converted again when its rows come in. A format bump would also have been safe, but it would have stopped the
  phone (0.2.19, which bundles format 12) syncing until a new APK. Text keeps its digits ("0.26" → "260"); where the
  digits no longer give the old Δ (± 0.01 g = ± 10 mg, not ± 1), it's kept as a typed one.
- **CIQUAL** (`scripts/ciqual.py` `omega3_cells`), in mg: omega-3 = ALA + EPA + DHA (all three given), EPA + DHA = EPA +
  DHA (both given). A part above its whole can't be: each part is an interval (value ± Δ; "< x" is [0, x]); when the
  parts' high ends add up past the polyunsaturated fat's high end (EPA + DHA: past omega-3's), the sum is that capped
  interval's middle ± half of it. Carrot: 225 → 75 mg omega-3 (PUFA "< 0.15"), 0 EPA + DHA.
- **No EPA or DHA in land plants** (`NO_EPA_DHA`): CIQUAL group 02 (vegetables, potatoes, legumes, fruits, nuts and
  seeds) and the plant drinks (water, juices, nectars, soft drinks, plant-based drinks, wine, beer, spirits) get EPA =
  DHA = 0, whatever the table says: their "< x" is the lab's limit, and the few values (cashews, 0.032 g DHA; "raw
  vegetables", 0.011 g each) are noise. Seaweed (1007) and every mixed group keep the table's values.
- **USDA** (`scripts/fdc.py`): the same two sums, ×1000 with the digits kept. Its EPA (1278) and DHA (1272) are
  measured, mostly 0.000 in plants; no cap needed.
- **Open Food Facts** (`external.js`): `omega-3-fat` → mg; `eicosapentaenoic-acid` + `docosahexaenoic-acid` → EPA +
  DHA, when both are given.

## Checks

- Both importers reproduced the committed JSONs exactly before the change (same 2025-11-03 CIQUAL XML, same FDC CSVs).
- CIQUAL after: 1785 foods with omega-3, 2442 with EPA + DHA; none with EPA + DHA above omega-3; 26 with omega-3 above
  polyunsaturated fat's value, all within its digits. Salmon, farmed, raw: 1820 / 1500 mg; egg: 111 / 53; tuna in
  brine: 1082 / 1070; baguette: 50 / 10 ± 10 ("< 0.01" each).
- The user's data (copy, headless Chromium): Dexie v22 → v23 turns Mandarina's 0.018 g into 18 mg and the target 0.25–
  0.5 g into 250–500 mg; converting twice changes nothing. Days since 2026-11-25: EPA + DHA 10–100 mg without fish (eggs,
  chicken), 1206 mg (hake), 3000 mg (200 g salmon); omega-3 0.35–1.7 g, 3.8 g with the salmon.

## Consequences

- The phone (0.2.19) shows no omega-3 until its next APK; editing a food or a target there may drop `omega3Mg` and
  `epaDha` (its forms list only the nutrients it knows). Noted in `android/README.md` "Next port".
- The user's target moved as it was (250–500 mg of omega-3). For the advice it stands for, it belongs on EPA + DHA;
  omega-3 total wants a min (~1.6 g), not that max. The user's call.
- Mixed foods' "< 0.01" EPA and DHA still count 5 mg/100 g each (honest: they may hold traces from egg or butter),
  20–50 mg on a day of pastries.
- Open: calc.js reads a reference value's Δ from its digits and the category CV, not CIQUAL's stored Δ, so a "< x"
  midpoint (carrot's 75 mg) is treated as nearly known. Taking those as typed (uniform [0, x]) would widen the
  intervals honestly; it changes every nutrient's "< x", so it's left for a decision.
