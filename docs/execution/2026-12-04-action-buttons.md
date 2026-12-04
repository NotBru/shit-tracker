# Homescreen: add, modify and analysis buttons; body measurements their own tracker

- **Date:** 2026-12-04
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (UI, Homescreen)

## Context

Asked for: what Logs, Database and "Time graphs" opened, relocated behind three small buttons: add (+), modify, and
one for data analysis that for now opens the time graphs. Body measurements out of Food, into the Body measurements
tracker. Builds on [tracker-dropdown](2026-12-04-tracker-dropdown.md).

## Decision

- `ActionBar` (`Home.jsx`), shared by trackers: three round 56 px buttons, centred at the bottom, icons (+, pencil, bar
  chart; aria-label and title Add / Modify / Analysis). Mustard ring, filled while its list is open: the Logs and
  Database toggles' look, which the user had. `add` / `modify` take either an action or a list of [label, action];
  a list opens above the buttons, one mustard button per row, one list open at a time (kept while the app is open,
  as Logs / Database were).
- Food: + lists consumption, target, temp note, food (each straight into a new one: the old `+`s). ✎ lists the
  screens (consumptions, targets, temp notes, foods) and import / export under them: changing what's stored. Both
  consumption entries keep the old behaviour of opening the day being looked at. Analysis -> /graphs.
- Body measurements: `BodyHome`, the Body screen's top (7-day averages, maintenance: `BodySummary`, now exported) as
  its dashboard; + -> /body?new, ✎ -> /body (the entries), analysis -> /graphs (it has the weight chart).
- Temp notes stay in Food: their use is the log-food skill.
- es.js keeps "Add consumption", "Logs", "Database" etc.: the Android homescreen still uses them.

## Alternatives considered

- **Labels under the icons**: clearer at first, but "small buttons" was asked; the icons are the usual ones.
- **Import / export in Config**: they're database actions; kept with modify, where Database had them.

## Consequences

The dashboard gets the room the time graphs button had. Android: not ported (android/README.md "Next port").
Dev-server note: Vite's watcher once missed a write to Home.jsx (served stale until touched); if the page doesn't
match the code, touch the file.

## Update: stacked at the bottom right

Asked for: bottom right, one above the other. The column floats (absolute, in `.home-main`) over the dashboard rather
than taking a band of the screen: in the flow, a 176 px column would cost the dashboard that height for the width of
one button. An open list sits to its left, bottom-aligned, on the page background with a shadow.

To keep a scrolling dashboard's last rows reachable, it then ends in 150 px of room (its last line's margin), only
while it overflows (`useOverflowMark` toggles `.overflows`, measuring without that room): a short dashboard would
otherwise show an empty band. Buttons 52 px, with a drop shadow since they're over content.

## Update: data and analysis at the bottom left

Asked for: analysis to the bottom left, a database button above it popping up a sign "Data" with Import and Export.
Import / export left ✎'s list. `ActionBar` now draws two columns (`.menu-left`, `.menu-right`); the data list opens
towards the middle, titled "Data", the same mustard buttons. Import / export (and the import sheet) moved into
`ActionBar`: they're the whole app's data, so every tracker has them (body measurements too). Lists are as wide as the
gap between the columns on a phone (≤ 360 px). The dashboard's end room is now 104 px: both columns are two buttons.

## Update: + lists in plural

+'s entries now read like ✎'s (Consumptions, Targets, Temp notes, Foods), so switching between the two lists changes
no size or wording: asked for.

## Update: data on every tab

Asked for: the database button independent of the tab, importing and exporting everything. Import / export already
were everything (`exportAll` / `importAll`: every table in db.js `TABLES`; note pictures excepted as before, they
sync as files of their own). What changed: tabs not built yet get `ActionBar` too, with only data (add, modify and
analyze optional), and data keeps its place when a tab has no analysis (an empty slot), so it doesn't move between
tabs. New trackers' tables must join `TABLES` to be in exports.

## Update: data and analysis to the top bar

Asked for: both to the top right, left of what's there (language, config, user). The top bar is now a left group
(sync, version, tracker) and a right group (`.home-top-right`: data, analysis, language, config, user), as pill icons
like their neighbours; the open data button fills grey, as the tracker toggle does. Data's sign (`DataMenu`) drops
below it like the tracker list; import / export moved there from `ActionBar`, which is back to + and ✎ only.
Analysis per tracker (`ANALYSIS`: food and body -> /graphs); without one its slot stays empty, so data doesn't move.

Room on a phone: the right group needs ~208 px. The bar wraps (`flex-wrap`): with the version pill shown at 390 px,
the right group takes a second row; without it, one row (at 340 px, always two). On a phone the tracker pill has a
fixed width (100vw − 278 px), so a long tracker name doesn't squeeze the user's name and shift the buttons: data sits
at the same x on every tab (checked at 340, 390 and 1000 px).

## Update: analysis on every tab

Asked for: the analysis button on every tab. Unbuilt trackers have nothing to analyse yet, so for now it opens the time
graphs there too, as everywhere (`ANALYSIS` and the empty slot dropped).
