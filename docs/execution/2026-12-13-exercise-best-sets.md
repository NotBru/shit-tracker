# Exercise dashboard: best sets by vector, average and std

- **Date:** 2026-12-13
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: exercise)

## Context

Asked: the last two sessions' maxima compared as whole vectors, one per field (reps: max of (reps, weight,
extension, RIR); weight: max of (weight, reps, extension, RIR)…): that field first, the rest sorted by how heavy
their distributions' tails are, so what moves comes first, RIR always last; scales differ, so not by std. And
single-number comparisons of average and std. Web only; Android queued.

## Decision

- **Order of the tail:** each field's coefficient of variation (std / |mean|) over all the exercise's sets, most first.
  It doesn't depend on the unit, and a field that never changes (an extension always 1) is 0 and goes last. Around a
  mean of 0 it's taken as Infinity. Over the whole history, so the order doesn't change from one session to the next.
  Ties keep the exercise's field order.
- **Effort:** last, as reserve: a higher RIR is more (the same set felt easier), and a lower RPE is more.
- **Heads:** every field, and every formula (e1RM, volume) too, so their max isn't lost now that the table has no max
  column. A formula's tail is the fields, effort last.
- **Max:** lexicographic. Inside a session a missing value is below any, so the set that has the head wins. Between
  the two sessions (↑ ↓ =) a tail value missing on either side is skipped: an RPE logged in only one session says
  nothing. A missing head stays below any (–, ↓).
- **Table:** average and std (sample, over the session's sets; one set: –), previous → last and the change, as before.
  The trend still charts average and max per session. The sessions card is unchanged.
- **Display:** "Best set by", one row per head: the previous session's set muted above the last's, the head in bold,
  the rest in vector order, ↑ green, ↓ red, =.

## Checked

Headless Chromium with a copy of the real data (37 sets, 10 exercises), 1000 and 390 wide: Pistol squat orders reps
before arm extension (constant), its last session ↑ on weight and reps, ↓ on arm extension (not logged); Bird-dog =
(RPE only in the last); one-session cards show the last only; no console errors.
