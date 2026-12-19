# The TUI: every screen

- **Date:** 2026-12-19
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Stack)

## Context

The first TUI ([2026-12-19-tui.md](2026-12-19-tui.md)) left foods, breakdown, explore, the time graphs, exercises,
exercise targets, people, import and export, the nutrition label, the energy pie and the exercise trends out. Bru:
"Do all bro. And test it".

## Decision

- **Same rule**: every one draws a `native/core.js` view the Android app already uses (`foods`, `foodEditor`,
  `foodInfo`, `offSearch`, `labelSheet`/`labelImage`, `breakdown*`, `explore*`, `graphs*`, `exercises`,
  `exerciseEditor`, `exTargets`, `exTargetEditor`, `moneyPeople`, `personIntro`, `dataLocks`, `exportFile`,
  `importFile`, `pieScene`/`pieReadout`, `exerciseTrend`). No view had to be added; nothing is worked out in `tui/`.
- **What a browser gives, in Node** (`browser.js`): a canvas is `@napi-rs/canvas` (prebuilt, no build step), so
  `label.js` draws the label PNG as on the web; `getComputedStyle` reads `styles.css`'s `:root` colours, so
  `pie.js piePalette` gets the app's.
- **Pictures in characters**: the pie as Home.jsx's PieCanvas paints `pieScene` (the same pixel loop, its arcs,
  error ranges, edges and dashed target lines), in half blocks with 24-bit colour, two pixels a character; a ring is
  read by typing its kcal (or − +) instead of a tap. Graphs: a column a day (up to three characters wide, or several
  days a character for long spans), the target's range and the 7-day average as backgrounds, the interval shaded,
  the estimate ━, measures ● with │ whiskers; the day read out is stepped with ◂ ▸. Breakdown bars and exercise
  trends as rows of characters.
- **Files** (exports, labels, imports): paths typed in a box, relative to where the TUI was started (`run.sh` passes
  it on), instead of the browser's downloads and file picker. Import and export are the TUI's own `/data` route
  (on the web they're a menu on the homescreen).
- **Editors opened from editors** (a component or consumption's "+ register food", "+ new exercise" from a set):
  the editor stays open under the new one, which hands its id back when saved; no stash as the apps need for
  navigation. The pick waits 300 ms, as core.js's foods (a live query) take a moment to have the new one.
- **Long lists** (foods, explore, exercises): at most a few hundred rows; typing narrows them. Explore's "find"
  shows the list from just above the match, under the box.
- **Spanish**: the TUI's own texts are now in `es.js` (a group at its end).

## Alternatives considered

- **The label as text in the terminal** (its rows from `label.js`): not a view core.js has, and the PNG is what's
  shared; the Info tab already shows every nutrient as text.
- **The pie as a legend only**: the scene is the point of the pie (the targets' room at every calorie level); half
  blocks show it at 16–32 pixels.
- **node-canvas**: a native build (Cairo); `@napi-rs/canvas` ships binaries.

## Consequences

- Checked against a local backup server, never the real one, in tmux: foods (search, a CIQUAL food's editor and Info
  tab, its label saved as PNG and looked at), a recipe with a component made from inside it, a consumption's
  "+ register food" (picked with its unit), Open Food Facts by barcode (its text search answered 503 that day: their
  service; the server's `/off` copy isn't on the test server), breakdown (per 100 kcal, ticking, grouping, renaming,
  ungrouping), explore (find, pick, databases off), graphs (spans, a week), an exercise (fields, a formula renamed
  with its field), an exercise target (a problem shown as typed, ✗ for the active one), a set and its trend, people
  (added by link and by someone's link, removed), export, replace and merge imports, the pie and a ring's readout,
  and the new foods synced to the other test device.
- Not checked: import or export with Money locked (core.js asks the password; the TUI only passes it).
- `@napi-rs/canvas` is a dependency of `tui/` only, loaded the first time a label is drawn.
