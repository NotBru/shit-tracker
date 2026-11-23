# A typed 0 is exact

- **Date:** 2026-11-23
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Δ fields); request in chat

## Context

One 1 u creatine (5 g) showed 5 −1.4 +1.9 g in its detail but a day range of up to 1–27 g. The digits Δ read a typed
"0" as ±1 (uniform, σ 0.58) per base amount, so every food labelled "creatine 0" (oat milk, yogurt, whey, coffee…)
added error with a mean of 0. User: "Exact 0 must not imply anything."

## Decision

- `deltaFromInput` returns 0 for a typed zero ("0", "0.0", …): no rounding Δ. This applies to nutrients, amounts and
  units alike, on the web and in the Android app (same JS). The category's CV is relative, so a 0 adds no error at all.
- Effect on the user's days (99% coverage): creatine 1–27 → 4–7 g (Nov 20); fibre 3–12 → 4–9 g; fat and sugars a
  little narrower; energy unchanged.

## Alternatives considered

- **Half the last digit (0 to 0.5)** — still implies an amount the label says isn't there.

## Consequences

- A label's "0" that hides a rounded-down trace (e.g. < 0.5 g) now counts as exactly 0.
