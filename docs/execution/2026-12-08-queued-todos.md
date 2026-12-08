# Queued TODOs: explore on a phone, fat and carbs' colours, sets' timeline (Android 0.2.16, 0.2.17)

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (UI; Breakdown screen: explore; Sets screen)

## Context

TODOs.md, queued:
1. The explore screen on a phone: the chart and the databases can't fold, so the list of foods is too small.
2. Fat mustard-ish, carbs white-ish.
3. "Sets must be editable! and their timeline expanded when clicking on them in the database edit field."

## Decision

- **Explore:** the picked food's line gets a fold button (chevron) for the chart; the databases and "logged only"
  fold into one bar that sums them up ("Databases: user, CIQUAL, USDA · Logged only"). Each fold is remembered on the
  device (localStorage); the chart open and the filters folded at first. At 360×640 the list had 14 % of the window;
  now 30 % at first, 60 % with the chart folded. `check:layout` checks those shares (fails on the old screen).
- **Colours:** `--fat` is the mustard (#d9a42b), `--carb` a warm white (#ece6d8). Their kinds' shades in the energy
  charts follow (mixed towards the background).
- **Sets:** read "the database edit field" as ✎ → Sets: the sets could already be edited by tapping their circles,
  but those are 12 px. Tapping the values ("added weight: 0 kg, reps: 8") now unfolds their timeline: a row per set on
  a line, its time and the rest since the set before it that day (any exercise: the rest you took), the whole row
  tapped to edit.

- **Then (0.2.17), asked:** the timeline is the exercise's, not one values row's: tapping the exercise's name or any
  of its values unfolds all its sets in that session, newest first, each with its values under its time and rest.

## Alternatives considered

- **Explore: fold to fit by screen height** (folded on small screens only) — a choice remembered is simpler and
  doesn't guess; the check makes sure the first view still leaves room.
- **Rest since the same exercise's set before** — between different exercises the rest is the real one too.

## Consequences

- Carbs white-ish sit close to the grey of the energy pie's overlapping flanks and the eaten ring's white edges; still
  told apart there (checked with a pizza), but less than the orange was.

## Open questions

- Is "the database edit field" the ✎ → Sets screen? If it meant something else, say where.

## Checked

- Web, headless Chromium: explore at 360×640 and 412×915 (`check:layout`: the list's share at first, chart folded,
  filters open; the old screen fails it), the folds kept after a reload; the colours in the explore chart and the
  energy pie (a pizza logged); Sets' timeline in English and Spanish, a row opening its set's editor.
- Android 0.2.16 on the emulator, nothing saved: explore with the chart open, folded, and the filters open. The
  emulator has no sets, so the timeline wasn't seen there; core.js's sets view (times and rests) checked in the
  browser.
- 0.2.17: web, the exercise's timeline (two values mixed, newest first; a row opens its set). Android: built, the Sets
  screen opens; the timeline not seen there (no sets on the emulator).
