# The log-food tool in the repo; nutrients with their digits' Δ, never filled in

- **Date:** 2026-11-25
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Backup: Claude's log-food skill; Foods: nutrients, Δ, `NaN`)

## Context

The log-food skill (`.claude/skills/log-food/`: `SKILL.md`, and the tool `scripts/food.mjs` it runs) was written
since 2026-10-27 but never committed: a global gitignore (`~/.gitignore_global`) hides `.claude/`. The README already
pointed at it. The user: "I want it committed and documented."

Found while logging the day's notes:

- The tool stored every nutrient a batch gave as `delta: 0, deltaAuto: false`: exact. The app's form gives a typed
  value the Δ of its last digit (`deltaFromInput`), so every label entered through the tool lost its rounding Δ
  (± 0.1 on "2.3", ± 1 on "70"); only the category's sampling CV was left.
- A dry run prints ids for new rows that the real push doesn't keep (it makes new ones): a change sent with a dry
  run's id fails ("no such own food").
- The user: "I don't want you filling in quantities. Those are nans at a database level… I want unknown values to
  stay as nans." This reverses [2026-11-14](2026-11-14-own-foods-missing-nutrients.md) (fills from reference
  proxies); the data's cleanup is its own entry.

## Decision

- **In the repo**: the repo's `.gitignore` un-ignores `.claude/skills/log-food/` only (the rest of `.claude/`, e.g.
  `settings.local.json`, stays out). The tool has no secrets: the backup secret is read from `.secrets/backup` or
  `FOOD_TRACKER_SECRET`; the server URL is the app's own, already in the README.
- **What it is**: a Node script that syncs with the user's encrypted backup as one more device, with the app's
  crypto and three-way merge (`app/src/backup-crypto.js`, `sync.js`): `sync`, `find`, `show`, `day`, `notes`,
  `push <batch.json> [--dry-run]`, `conflicts`/`resolve`, `copies`. Its usage is in the file's header; the batch
  format and the workflow are in `SKILL.md`.
- **Nutrients as the form takes them**: a number, or text keeping its digits (`"3.0"`), gets `deltaAuto: true` and
  the Δ from its digits (the app's `deltaFromInput`, copied: node can't import `nutrients.js`). A text with a comma
  is read as a decimal point. (A `{ value, delta }` typed Δ was added too, then removed: see below.)
- **Never filled in**: `SKILL.md` says a food gets only the nutrients its source states; `design.md` says so too.
- **Dry-run ids**: `SKILL.md` warns they're thrown away; a new row's id comes from the push's printout or `find`/`day`.

### Every value a user controls (later the same day)

The user: "The log tool should give you control over every value that a normal user has control of." Compared with
the app's editors (`foodForm.js`, `consumptionForm.js`, `body.js`, Targets, Users, Config, Notes):

- **Amounts as the forms store them** (`measured`, mirroring `nutrients.js` `measure`): text keeps its digits
  (`amountText`), a ± is typed or blank (`null`: `deltaAuto`, from the digits, 0 for a counted unit). For a food's
  `per` and `perDelta` (a new food's default is the form's: 100 g ± 1, from the digits), components, consumptions,
  body values. Before, every one was stored typed, ± 0 unless given.
- **Units**: both sides any unit, each with its ± (`fromDelta`, `delta`), as the Units list; before, only
  `x unit = y g` with the left side exact.
- **Entry errors**: `null` is the form's blank (the default 10 %), on consumptions and components.
- **Nutrients**: no typed ± (the form has none: a nutrient's error is its category's spread), so the `{ value, delta }`
  form added this morning is gone.
- **Body**: the `extra` measurements (named per entry).
- **Targets**: new rows (`from`, valid until the next one) and deletion, besides changes.
- **Users** added or renamed; **Config** settings; temp notes' **text** changed, notes deleted (their pictures are
  left for the server's 10-day cleanup).

Not covered: the selected user and language (per device, not synced), Export/Import, the backup's secret.

## Alternatives considered

- **`git add -f` without touching `.gitignore`**: tracked files stay tracked, but a new file in the skill would be
  silently left out.
- **Importing `deltaFromInput`**: `nutrients.js` imports `./stats` without an extension, which node's ESM loader
  doesn't resolve; the function is 5 lines.

## Consequences

- Foods the tool made or changed before today carried `± 0` nutrients; fixed in
  [the data's cleanup](2026-11-25-own-foods-fills-removed.md).
