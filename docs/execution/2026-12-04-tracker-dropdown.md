# Trackers: a dropdown on the homescreen, everything so far is food's

- **Date:** 2026-12-04
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (UI, Homescreen)

## Context

The app is to track more than food: exercise, body measurements, food, money, prices, debts (shared too). First step
asked for: what the homescreen shows is picked with a dropdown on top, right of the sync status and version icons;
everything built so far belongs to "Food". "We'll go from there."

## Decision

- `Home.jsx`: `Home` draws the top bar (sync, version, tracker `<select>`, language, config, user) and below it the
  selected tracker. `FoodHome` is the old homescreen minus its top bar (dashboard, day steps, time graphs, Logs and
  Database menus). Other trackers: a muted "Not built yet.".
- The top bar reads the config and the current user itself (`getConfig`, `getCurrentUser`) instead of the dashboard's
  data, so it doesn't depend on the food dashboard being loaded.
- The choice is a config row of its own, `tracker` (default `food`), in `sync.js` `LOCAL` like `language` and
  `currentUser`: what one device is looking at shouldn't flip another's.
- Options in the order the user listed them. Their Spanish lives in `TRACKERS` itself, not `es.js`: `t('Food')` is
  already "Alimento" (a food), the tracker is "Comida".
- A native `<select>` styled as the top bar's pills: on phones it opens the system picker, no custom menu to build.
- Body measurements stay in Food's Logs menu for now; whether they move to their own tracker is for later.

Room on a phone (checked at 1000, 390 and 340 px, EN and ES): the row only just fitted before. Under 480 px Config is
only ⚙️ and the gaps are 4 px; the user's name gives way before the dropdown (min 88 px, "Food" whole). At 390 px with
the version pill on everything fits; at 340 px with it on, the row still overflows on the left (as it nearly did
before).

## Update: the Logs and Database look; weekly and monthly gone

The native `<select>` looked out of place ("looks like shit"); asked for the Logs and Database buttons' look instead.
`TrackerPicker`: a toggle ringed in mustard (filled when open, chevron down / up), its list dropping below as mustard
buttons, one per row, the current one ringed like the toggle; a tap outside (a transparent backdrop) or Escape closes
it. Smaller than Logs and Database in the bar (14 px, as the pills beside it); the list's buttons at their size.

Weekly and monthly windows removed (the user won't use them): `WINDOWS` is daily, last 7, last 30; their date ranges,
titles and Spanish went too. A stored `?win=weekly` URL falls back to daily.

## Alternatives considered

- **Tracker in the URL** (`/?tracker=money`): reopening the app would always land on food. Could be added beside the
  stored choice if deep links are wanted.
- **Synced choice** (in the `main` config row): one device switching would switch the others.

## Consequences

Android: its native homescreen doesn't have the dropdown yet (android/README.md "Next port").

## Update: grey

The dropdown takes the sync icon's grey (`--muted`, as when sync is off) where it had the mustard: Logs and Database
keep the mustard, the tracker picker reads as part of the top bar.
