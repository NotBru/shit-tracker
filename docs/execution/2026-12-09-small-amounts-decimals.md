# Small amounts keep their decimals (graphs, dashboard bars, target labels)

- **Date:** 2026-12-09
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (dashboard bars; time graphs; targets)

## Context

The user set an omega-3 target of 0.25–0.5 g. The time graph's readout showed it as "0–1" and the day's total as
"4 g": every total and target bound was printed with no decimals, which is fine for kcal or protein but hides
amounts under 10 (omega-3 in g, salt, creatine).

## Decision

- `nutrients.js digitsFor(x)`: no decimals from 10 up, one from 1, two below. `digitsOfTotal(n)` applies it to a
  total's high end, so a value and its interval share their decimals.
- Target labels (`rangeLabel`: graphs, dashboard, targets list) take digitsFor of their larger bound, trailing zeros
  dropped ("0.25–0.5", "≥ 1.5"; unchanged from 10 up).
- Graph readouts (web and `native/core.js`), the dashboard's bar notes (`dashboard.js barNotes`) and the native
  dashboard's value use them. The ± keeps at least one decimal, as before.

## Consequences

Everything from 10 up reads as before. The native screens get it at the next APK build (`android/README.md`).
