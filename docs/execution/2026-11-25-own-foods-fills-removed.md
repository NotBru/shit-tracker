# Own foods: the filled-in nutrients removed, labels re-entered as printed

- **Date:** 2026-11-25
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Foods: nutrients, Δ, `NaN`; Backup: a food gets only
  the values its source states)

## Context

Reverses [2026-11-14](2026-11-14-own-foods-missing-nutrients.md) in the user's data, after
[the log-food tool's fix](2026-11-25-log-food-tool.md). The user: "anything that has a label should retain that label and
only that"; "I'm OK with your estimates being estimates"; on the foods to clean up: "Research every one of them".

81 of 281 own foods had the `filled in: Claude` tag. The tag names foods, not values, so each value's origin was
traced: the user's typed values in the 2026-11-03 snapshot (`.secrets/snapshots/`), every batch the tool pushed since
(the sessions' scratchpads), and the label photos in the transcripts.

## Decision

- **Foods I estimated whole** (`database: Claude estimate`, 33): left as they are. Three also tagged `database: OFF`
  (Cachafaz Marroc, both Franui) are OFF foods (the user, 2026-11-26): fills dropped, the estimate tag removed, the
  Marroc back to its 28 g serving.
- **Every other food**: the fills are dropped (back to `NaN`, 1638 values on 69 foods). Kept: what the user typed,
  with its typed Δ; values a label, OFF, Argenfoods or USDA states; values the user agreed to before (the moka's 152 mg
  caffeine, Coca-Cola Zero's 9.5 mg from Coca-Cola).
- **Kept values the tool stored ± 0** are re-entered as text, as printed (`"2.0"`, `"0.10"`): the Δ of their digits.
- **Back to the source's own serving** where the stored values were a conversion: AGD oil per 13 ml, Alfajorcito Marroc per 20 g (the label photo on OFF:
  "Porción: 20 g (1 unidad)"; from it too trans fat 1.1, fibre 0.2 and sodium 10 mg, where OFF had 40),
  Gatorade Zero per 200 ml. The same food, each value with its printed digits' Δ.
- **Sources found for foods without one**: Mandarina is USDA's raw tangerine (its 12 typed values match), so it gets
  USDA's other values and `database: USDA`. Pan flauta is Argenfoods #36 "Trigo, pan francés" (its 4 values match):
  sodium, potassium, calcium, phosphorus, iron, B1, B2 and B3 from it, no fibre (it states none), `database: Argenfoods`.
  The vacío vacuno gets #240's water. The fatsecret meats, the bondiola and the chimichurri match fatsecret's generic
  entries, which give only kcal and macros, so nothing is added to them.
- **Label fixes**: the Kinder bar's monounsaturated fat is back to the user's 1.5 (overwritten by me the same day);
  the Verrine gets fibre 0 (its label: not significant).
- **Coca-Cola's caffeine**: 9.6 mg/100 ml from Coca-Cola Canada (48 mg/500 ml); the Argentine site only says it has
  caffeine. My 10 is dropped. Kept by the user, as Oatly's sodium worked out from its printed salt
  (and the Marroc's salt from its sodium).
- **The tag** is removed where no fill is left. It stays on Café, Yogucream (rebalanced label) and Sal fina (computed
  from the law), which still hold an estimate of mine. Removing it changes a food's ID: no two foods end up sharing one.
- Backup before the push: `.secrets/snapshots/*-before-fills-cleanup/`. Day totals in kcal unchanged.

## Consequences

- Micronutrient totals with these foods show as incomplete again, as the data really is. Estimates need a proper
  place in the app ("insert your estimates when needed").
