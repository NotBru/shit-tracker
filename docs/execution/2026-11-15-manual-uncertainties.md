# Per-nutrient ± typed on a food

- **Date:** 2026-11-15
- **Status:** accepted (2026-11-26: the ± box built, web only)
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (foods, error model); request in chat

## Context

The user asked whether a UI item could let them adjust uncertainties by hand. Estimated values (Claude's fills, the
[Argentine database](2026-11-14-argentine-foods-database.md)) currently look as certain as label values.

Each stored nutrient already has a ± slot (`{value, delta, text, deltaAuto}`). `calc.js` (`baseNutrients`) ignores
it: it uses the category CV plus the ± implied by the digits typed.

## Decision

Proposed, waiting for the user's go:

- **Food editor:** an optional "±" next to each nutrient, as the amount fields have. Empty means from the digits;
  typed, it overrides them.
- **Error maths:** a typed ± (uniform, a hard bound like amounts) replaces the digits' error. The category's sampling
  CV still adds on top, so an estimate is never tighter than the variation between packs of its kind.
- **Fills:** the log-food fill sets the ± itself instead of only the `filled in` tag, e.g. ±30–50 % for values
  from a proxy food. The Argentine database would set one per value by its origin: analysed, median, proxy or
  recipe.
- **Optional:** a marker on totals with a large share of estimated values.

## Alternatives considered

- **A per-food extra error (like a consumption's entry error)**: it is simpler, but it widens label values and
  estimates alike.
- **Leave it to the category CV**: then estimates and labels stay indistinguishable.

## Consequences

- A data format change is not needed (`delta`/`deltaAuto` exist); `db.js` already recomputes `delta` only when
  `deltaAuto`.
- Past fills would need their ± set in one batch.

## Built (2026-11-26)

The user: "re-add the +- field right next to the value field in the food addition menu". It was there until the
[error model](2026-10-22-error-model.md) removed it.

- **Editor** (`Foods.jsx`, `foodForm.js`): a "±" box after each nutrient's value. The placeholder is the digits' Δ.
  Blank keeps the digits; a ± without a value is dropped.
- **Stored** as `delta`, `deltaAuto: false`, plus a new `deltaTyped: true`. `calc.js` reads `delta` only when
  `deltaTyped` is set. It is uniform (σ = Δ/√3), like amounts, which settles the open question. The category CV still
  adds.
- **Why a new flag** and not `deltaAuto: false`:
  - CIQUAL ships its min–max range (or half a "< x" limit) as a stored Δ. Reading it would widen every CIQUAL food on
    top of its category's CV.
  - The user's data has 1098 old `deltaAuto: false` values. 941 are ±0 written by the log-food tool before
    `86ce63d`, on 32 foods. 138 equal the digits. 19 on 6 foods look typed by the user before 2026-10-22 (e.g.
    Salamín energy 155 ± 10).
  - With the flag, none of these changes. The editor shows only a typed ±, so a copied CIQUAL food doesn't prefill
    its ranges.
- **log-food tool**: a nutrient as `{ value, delta }` sets a typed ±. The skill limits that to my own estimates.
- **Android**: not ported (`android/README.md`, Next port). Until then, typing a value in the native editor drops
  that nutrient's typed ±.
- Not done: setting a ± on the existing estimates, the totals' marker, the Argentine database's per-value ±.

## Open questions

- Should the 19 old user-typed ± be marked `deltaTyped` so they count again?
