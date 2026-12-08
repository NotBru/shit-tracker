# Exercise dashboard: last two sessions compared, trend folded

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: exercise)

## Context

Asked: every exercise of the last month, newly done first; each comparing its two last sessions (one session: as if
both were it) by the averages and maxes of all attributes; a time trend, a dropdown folded at first. Agreed after:
a day's sets outside sessions count as a session; attributes are fields, effort and formulas; no errors; the trend's
span on a slider.

## Decision

- `exerciseDash.js` (data) and `screens/ExerciseDash.jsx`. "Last month" = the last 30 days; an exercise is on it if
  it has a set in them, ordered by its newest set.
- A session: the user's session holding the set, else the logical day (the config's day start) of sets outside any.
- Card: the exercise's name; "previous → last" (session name and date, or the day); a table: attribute | average
  previous → last | max previous → last, the change under each (+, −, ±0). Formulas worked out per set (setValues:
  the bodyweight at the time), then averaged.
- Trend: one attribute (a picker; the last formula first, e1RM for the reference lifts), average (white) and max
  (mustard) per session over the span; the slider has Time graphs' stops (12 months … 1 day), 3 months at first.
  Not remembered.
- Web only for now (Android: README "Next port").

## Consequences

- All the user's sets are read each time the dashboard opens; fine for years of sets, revisit if it gets slow.
