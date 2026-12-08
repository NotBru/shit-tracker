# Exercise databases: built (gym, calisthenics, cardio)

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Sets screen, Exercises screen, Config:
  exercise database); the proposal: [2026-12-05-exercise-databases](2026-12-05-exercise-databases.md)

## Context

The proposal was committed without being built. The user answered its open questions by taking every suggestion
("Yes to all"):

1. Added weight left blank: those exercises fill it with 0, rather than blanks counting as 0 in every formula.
2. Effort: RIR on every strength entry; none on holds and cardio.
3. Cardio: its own database, off by default.
4. Gym: ~75 hand-picked (80 in the end), more from free-exercise-db later if wanted.
5. Progressions: one name, the step an attribute.

They also asked for the Android port and its publish.

## Decision

**Data:** `app/src/exerciseDbs.js`, a module in the bundle rather than a JSON file in `public/` as proposed: 225 entries
are ~30 kB, need no loading step, and are there offline at once (in the APK too). Each entry is a row (id, English and
Spanish name, template, attributes); templates give the fields, effort and formulas; attributes are translated through
a key and value dictionary (per key where a word differs: `variant=wide` is "abiertas", `grip=wide` "ancho"). Made per
language and cached. `app/scripts/exercise-dbs-check.mjs` checks ids are unique, no two entries are the same exercise
in either language, every formula parses, and every attribute has its Spanish.

**Ids:** `gym:…`, `calisthenics:…`, `cardio:…`, written out, never derived. Sets and targets point to them. Fields'
keys (`w`, `r`, `a`, `s`, `t`, `d`…) are fixed and don't depend on the language; formulas are stored with keys. Like
reference foods, they aren't rows: the sync's dependency check (`uses`, sync.js) already skips ids with a second
colon, and import merging leaves unknown ids alone.

**Listed:** `loadExercises(config)` (exercise.js) gives `list` (own, then the switched-on databases') and `byId`
(everything, switched-off databases too, since old sets and targets point there). `getExercise(id)` finds one either
way. Own first in every list and picker, then by label. Every reference exercise carries a `database` attribute
(Gym / Gimnasio…), as reference foods do, so a copy doesn't clash with its original.

**Read-only:** no 🗑 (the gap kept); ✎ opens "New exercise" prefilled with a note ("A Gym exercise, read-only:
saving makes it an exercise of your own."); saving makes a copy; `deleteExercise` does nothing to one.

**Added weight at 0:** a field can carry a `default` text. The set editor shows it where nothing was typed for that
field yet (`withDefaults`), and `readSet` saves it the same way. A value typed and then cleared stays blank. Only "added
weight" has one. A copy keeps it.

**Names:** proposed separate names became variants where the attribute already says it: "Close-grip bench press" is
Bench press (grip: close), "Trap-bar deadlift" is Deadlift (equipment: trap bar), and the gym's "Bulgarian split squat"
is Split squat (equipment: dumbbell, variant: Bulgarian). Beyond the proposal's attribute keys: `variant` / "variante"
for whatever isn't equipment, grip, angle, stance, position, side or step. Calisthenics went past the proposal's ~95
to 130 because L-sits are each step × floor, parallettes and rings.

**Templates:** as proposed, with field names that read in a set ("20 kg · 8 reps"): weight / peso (kg); weight per
dumbbell / peso por mancuerna; reps per side / reps por lado (one side; weight = what's held: one dumbbell on a row,
both on a Bulgarian split squat); added weight / peso agregado (kg, default 0); time / tiempo (s on holds, min on
cardio); distance / distancia; power / potencia (W); elevation / desnivel; jumps / saltos. Back extensions get added
weight and reps but no formula, since no share of bodyweight is known. One-arm chin-ups, assisted, are reps only: the
helping hand makes bodyweight + added wrong.

**Config:** a block "Exercise database" / "Base de ejercicios" with a switch each: `exGym`, `exCalisthenics` on,
`exCardio` off.

**Android (0.2.13):** core.js `exercises`, `exerciseSearch`, `setEditor`, `saveSet`, `exTargets`, `exTargetEditor`,
`saveExTarget`, `config` use the same lists. Kotlin: the Config block, no 🗑 on read-only rows, the editor's note and
no Delete on a copy, the set editor's default (also kept when a ± is typed first).

## Alternatives considered

- **A JSON file per database in `public/`** (the proposal): a fetch and a loading state for 30 kB; the module is
  simpler.
- **No `database` attribute** (shorter labels): a copy saved unchanged would read the same as its original in every
  list.
- **Blank counts as 0 for formulas:** turned down by the user (answer 1); it would change their own exercises too.

## Consequences

- An entry's id is permanent; renaming or re-attributing one keeps its id.
- Labels are long on a phone ("Pull-up (step: regular, database: Calisthenics)"); they wrap.
- The steps sort alphabetically, not in progression order.

## Checked

- Web, headless Chromium at 390 px, English and Spanish: the Exercises list and search, a reference exercise's copy
  editor, the set editor (added weight 0; load, volume from a weigh-in), the Sets list, Config, the target editor's
  picker. In-page logic: a set on a database switched off since still resolves, a target's check over it holds, a copy
  keeps the default, a reference one isn't deleted.
- Android 0.2.13 (debug build) on the emulator, looking only: Config's block, the Exercises list (no 🗑), the copy
  editor (note, no Delete), the set editor (added weight 0).
