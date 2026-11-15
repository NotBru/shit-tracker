# Per-nutrient ± typed on a food (proposal)

- **Date:** 2026-11-15
- **Status:** proposed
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

## Open questions

- Should a typed ± be a hard bound (uniform, like amounts) or an SD?
