# Exercise tracker: exercises, sets, targets with formulas

- **Date:** 2026-12-04
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen; Sets, Exercises,
  Exercise targets, Temp notes screens)

## Context

The exercise tracker mirrors food's lists without its dashboard: consumptions -> sets, targets -> targets, temp
notes -> temp notes, foods -> exercises. A set: "New set", no concoctions, no entry error. The user names each
exercise's fields and units (no fixed "volume"), can add formulas over them, has an effort field, one entry per set
with a "+ again", and targets per exercise whose checks are formulas over a window (day or last 7 days) per check.
Formulas: + - * / only; checks: ( ) + - * / && || min max mean and more if wanted.

## Decision

- **Data** (db v19, export format 10): `exercises` (shared, like foods), `sets` and `exTargets` (per user). Shapes in
  `app/src/exercise.js`. Fields and formulas carry a random key; formulas are stored with keys (`{@k…}`) and shown with
  names (`{reps}`), so renaming a field never breaks a formula or target. The editor renames references as a field is
  renamed. Effort is stored as the value `effort`.
- **Parser** (`app/src/formula.js`): our own recursive descent, no `eval` (formulas sync between devices) and no library
  (mathjs is large and has no notion of our ± Δ). Formula mode: + - * /, unary minus, parentheses, numbers, `{names}`.
  Check mode adds `sum mean min max count`, comparisons `< <= > >=` and `&& ||`. Comparisons weren't in the user's
  list, but `&&`/`||` join conditions, so something has to make one; a check must end up a condition.
  - Aggregates take a per-set expression: `max({kg} * {reps})`. `min`/`max` with two or more arguments are the plain
    smaller/bigger. A field outside an aggregate is an error (a window has many sets). `count()` counts sets.
  - Over no sets: `sum` and `count` are 0, the rest have no value; a comparison with no value is false.
- **Δ in formulas:** interval arithmetic (each input value ± its Δ), shown as the larger half-width ("10.06 ±0.54").
  Division by an interval holding 0 shows "±?". Checks use the values only, not their Δ: a target shows met or not.
- **Default Δ:** counted units (anything not a measure: reps) exact, as foods' units; measures (kg, s, min, km…) and
  effort from the digits ("12" -> ±1, "5.2" -> ±0.1).
- **bodyweight** in formulas: the latest weigh-in at or before the set, with its Δ. A 7-day mean would be steadier, but
  the latest is what the user sees and can check; revisit if it's noisy.
- **Effort:** per exercise, none, RIR or RPE 0–10. Research:
  - RIR (reps in reserve; RPE ≈ 10 − RIR) is the standard for resistance sets. Classic Borg RPE underrates effort near
    failure, which is why the RIR-based scale was made ([Zourdos et al. 2016](https://pubmed.ncbi.nlm.nih.gov/30747900/)).
  - People underpredict reps to failure by about 1 rep, with large heterogeneity
    ([Halperin et al. 2022](https://pubmed.ncbi.nlm.nih.gov/34542869/)). Accuracy improves closer to failure, with fewer reps
    and heavier loads ([Russo et al. 2025](https://dspace.uevora.pt/rdpc/bitstream/10174/39438/1/2025%20Russo%20et%20al.%20Factors%20influencing%20the%20accuracy%20of%20the%20repetition%20in%20reserve%20scale%20in%20resistance%20training%20%20a%20systematic%20review.pdf)).
  - For timed, isometric or cardio work, CR-10 (0–10) is valid
    ([isometric](https://pmc.ncbi.nlm.nih.gov/articles/PMC7970867), [session RPE](https://research.vu.nl/en/publications/comparison-of-rpe-rating-of-perceived-exertion-scales-for-session/)).
  - Hence the choice per exercise. Its default ± 1 matches the typical misjudgement.
- **Sets screen:** consumptions' layout (day arrows, newest first). Each row's ↻+ opens a new set of the same exercise,
  now, its values copied. The editor's "+ new exercise" opens the exercise sheet on top and picks the new one when it's saved.
- **Targets:** like food's, valid from a timestamp. Per exercise, checks with their own window. The active target
  shows ✓/✗ (⚠ if broken: the exercise or a field it uses is gone). Deleting an exercise deletes its sets and drops it
  from targets (a target left empty goes).
- **Temp notes:** each tracker its own: exercise's carry `tracker: 'exercise'` (food's have none, from before). The
  log-food skill (`food.mjs notes`) and the Android native notes screen read food's only.
- **Sync safety:** export format 9 -> 10. An app build without these tables would otherwise merge them away (and
  crash writing to a table it doesn't have). With the bump, older builds stop syncing and say to update instead.

## Alternatives considered

- **mathjs / expr-eval:** large, or with a history of security problems, and neither carries a Δ.
- **Δ by first-order propagation** instead of intervals: about the same for small errors. Intervals are simpler, and
  never too narrow.
- **One target value per field (min/max, like food's):** the user asked for formulas; a check like
  `max({kg}) >= 20 || count() >= 5` needs them.

## Consequences

- **Phone sync stops** once a format-10 copy of the web app syncs to the backup, until the Android app is rebuilt
  with this code. The log-food skill reads the format from this repository, so it keeps up.
- Exercise has no dashboard yet ("No dashboard yet.").
- Android: not ported (README "Next port"). The bundled web app gets it on the next build.

## Open questions

- What the exercise dashboard shows (the user hasn't said yet).
- Whether checks should count the Δ (met only if the whole interval meets it, as food's dashboard does).
