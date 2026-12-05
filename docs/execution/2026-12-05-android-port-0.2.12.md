# Android 0.2.12: trackers, action buttons, 🗑 on lists, the exercise tracker, the secret's QR, nutrients' ±

- **Date:** 2026-12-05
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Android app; Homescreen; Backup);
  `android/README.md` "Next port"

## Context

The six items queued in `android/README.md` "Next port" after the web changes of 2026-12-04
([tracker-dropdown](2026-12-04-tracker-dropdown.md), [action-buttons](2026-12-04-action-buttons.md),
[list-trash](2026-12-04-list-trash.md), [exercise-tracker](2026-12-04-exercise-tracker.md)), plus the Backup QR
and the food editor's per-nutrient ±.

## Decision

- **Homescreen.** core.js `home` returns the tracker, the tracker list, user and version for every tracker. The food
  dashboard comes only for food, `body` (as `body()`'s `BodySummary`) only for body measurements. Kotlin branches on it:
  food's day/window dashboard, body's summary, exercise's "No dashboard yet." (as the web), the rest "Not built yet.".
  + / ✎ are 52 dp rings at the bottom right, each opening its list to the left (one open at a time). Data (Import,
  Export) and Analysis sit in the top bar. The tracker picker has a fixed width (screen − 278 dp, as the web), and the
  user pill shrinks first: with flexible widths the picker was the one squeezed, to "Fo…".
- **🗑 on lists.** `ListCard` takes `onDelete` and optional `actions` (users' ✎, sets' ↻+). Each asks first, with the
  web's question, then calls the existing core.js delete. Read-only foods get no 🗑, but their text keeps the same
  room so rows line up.
- **Exercise tracker.** Three native screens (`ui/ExerciseScreens.kt`) over new core.js views. The web screens' logic
  stays in `exercise.js` / `formula.js`. `removeExercise` is split into `deleteExerciseQuestion` + `deleteExercise` so
  the native screen can ask with its own dialog. The web still calls `removeExercise`. Renames in the exercise editor
  go through core.js (`formNames`/`renamed`) as on the web: a field rename rewrites all formulas, a formula rename the
  formulas after it. Temp notes take `?tracker=`: core.js `notes(tracker)` filters by it and gives the new note's
  `tracker`.
- **Editors drop stale replies.** The exercise editor sends the form to core.js on each change. A reply to an older
  form is ignored (`form != sent`), and the exercise target editor works the same way. On the emulator, fast typing
  lost letters ("Pushups" became "Pusps") when an older reply overwrote the newer text.
- **"Now" is stamped in Kotlin.** A view's `new` (a new set, a new target's `validFrom`) is computed when the view is
  built. Views are only rebuilt when data changes, and they're snapshotted across launches, so "now" can be minutes
  or days old (seen on the emulator: a new set at 18:26 at 18:33). Kotlin sets it when the editor opens
  (`JsonObject.stamped`). Sets: when the day shown is today (core.js `sets` says `today`), and always for ↻+. Food and
  exercise targets: always. Body entries already did this (`newBodyEntry`). Notes take their time at Save.
- **Backup QR.** A QR button beside "Secret or link" opens zxing-android-embedded's scanner (already used for
  barcodes). The scanned text fills the box and restores right away, as opening the QR link would.
- **Food editor ±.** Each nutrient row has its ± box (80 dp) beside the value (96 dp). The placeholder comes from
  core.js (`nutrientDeltaPlaceholder`), so it follows the typed digits. Typing either part keeps the other.
  `removeNutrient` clears both.

## Alternatives considered

- **core.js computing "now" on every call** (making `new` a function call instead of view data): an extra round trip
  each time an editor opens. Stamping in Kotlin is simpler and matches what body entries already do.
- **Debouncing the exercise editor's refresh** instead of dropping stale replies: it still lets a slow reply land
  after newer typing.

## Consequences

- Checked on the emulator, in a separate debug install with no backup secret (it never syncs; the user agreed to test
  saves there; uninstalled afterwards):
  - homescreen for each tracker, the tracker list, the + / ✎ lists and the Data menu;
  - exercise temp notes and Backup's QR button, which opens the scanner after the camera prompt;
  - the food editor's ± boxes, whose placeholder follows the digits and whose typed ± widens the interval;
  - exercises: new, live formula problems, renames, save alert, saved row with 🗑, the delete question counting its
    sets;
  - sets: new (time now), value/± rows, formula preview, ↻+ (now, same values), 🗑 with confirm;
  - exercise targets: new, live problem, saved with ✓/✗ per check;
  - body measurements' 🗑; users' ✎ (no 🗑 for the only user).
- Not checked with entries: the 🗑 on food targets, temp notes and foods (the debug copy had none). They use the same
  `ListCard`. Also not checked: a real QR scan (the emulator's camera shows no QR), and Spanish on the new screens
  (texts go through `tr()`; i18n-check 0 missing).
- Unit tests: `HomeScreenTest` 3/3 (the buttons test follows the new + / ✎ / Data layout).
