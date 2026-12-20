# The TUI: what the apps had that it hadn't

- **Date:** 2026-12-20
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Stack)

## Context

Bru: "Work autonomously until everything is ported between the three UIs (WebApp, Android, and TUI). Graphs need not
porting for the TUI." Android was at the web's level once 0.2.27 went out
([2026-12-16-android-0.2.27.md](2026-12-16-android-0.2.27.md)). The core.js views the Android app uses and the TUI
didn't: `bucketGift`, `lockMoney`, `bodyNames`, `notePick`, `notePicture` (`nutrientTable` and `energyChart` are in
`consumptionInfo`, which the TUI draws).

## Decision

- **Notes' pictures**: added by their file's path (the apps' camera and gallery), read into a data: URL and given to
  core.js `notePick`, so the app's own notes.js shrinks them; for that, `browser.js` gives `createImageBitmap`
  (`@napi-rs/canvas` loadImage) and `FileReader.readAsDataURL`. A picture (in a note's list row or its editor) opens a
  viewer: `notePicture` drawn in half blocks as big as the terminal allows, ◂ ▸ (or `n` `p`) through the note's, and
  saved to a file. The editor also has Delete, the Done switch's explanation and the placeholder, as the web's.
- **Money's password asked again**: the terminal's focus reports (`CSI ?1004h`) make the page hidden or shown
  (`browser.js setVisible`, a real `visibilitychange`), so the app's own listeners run as when a tab or the Android app
  goes to the background: moneyLock.js locks, backup.js syncs on hiding and checks on showing. Screens keep their
  forms under the password (the TUI's sheets hold them), as MoneyGate does.
- **A bucket of several people's**: "Who owes whom" (shown when asked, or while a payment waits) and "Give to the
  bucket" (GiftSheet, `bucketGift`), as on the web and Android; "Nothing in or out yet." for an empty history.
- **Smaller things the Android app read from the views and the TUI didn't**: the money eyes' labels (translated, from
  the views, not "show"/"hide" in English); an entry being cancelled in italics; maintenance as the web's line
  ("Maintenance ≈ value kcal/day (range)", then how it's worked out), not its parts one per line. Found by listing the
  fields of Models.kt the TUI never reads; the rest are the graphs' (bars' notes, the budget chart, the energy pie's
  slices).
- **Body's measurement names**: the names used before that match what's typed (`bodyNames`, with "did you mean"),
  picked by label or Enter for the first; its unit comes along if none is set.

## Alternatives considered

- **Locking Money on a timer in the TUI**: logic of its own; the apps lock on leaving, and focus is the terminal's
  leaving.
- **Pictures shown with a terminal image protocol (kitty, sixel)**: not in every terminal or tmux; half blocks are
  what the pie already uses.

## Consequences

- Checked in tmux on a throwaway data folder: a picture added (a test PNG), the note saved, its picture after a
  restart in the viewer (round circle: the aspect holds) and saved to a file; Delete from the editor; focus out (as
  the terminal sends it) locks Money and focus in keeps it locked; a bucket of two users: who owes whom, a gift in the
  history and the settling; "bic" lists Biceps · cm and "Bicpes" offers "did you mean Biceps", Enter takes it.
- Maintenance seen only in its "needs weigh-ins" form (the test data has no weeks of weigh-ins); the value line is
  Body.jsx's, from the same `maintenanceText`.
- Focus reports need a terminal that sends them (most do; tmux with `focus-events on`). Without them Money stays open
  while the TUI runs, as before.
- `@napi-rs/canvas` applies a JPEG's EXIF orientation (checked: a 200×100 marked "rotate 90°" decodes 100×200), as
  the web's `createImageBitmap(…, {imageOrientation: 'from-image'})` does.
- Graphs aren't ported further (Bru's call); the TUI's text graphs stay as they are.
