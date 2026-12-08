# Sessions: a form with start and end, and a screen of their own under + and ✎ (Android 0.2.15)

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: exercise; Sessions screen)

Changes [exercise-sessions](2026-12-08-exercise-sessions.md): the bottom-left start/stop button is gone.

## Context

Asked: the session's form has name, start time and end time. With none active, start defaults to now and end is
blank ("TBD", grey); with one active, the button edits it, end defaulting to now. And the button moved "to the bottom
of the add and edit buttons, to the bottom right, so that sessions can be edited all the same".

## Decision

- **"Bottom of the add and edit buttons":** read as the last entry of + and ✎'s lists, Sessions, like the
  tracker's other things: + → the form (new, or the running one ending now), ✎ → a Sessions screen where any session
  is edited or deleted. Not a third round button: that would only reach the running session.
- **Sessions screen:** newest first, name, "start–end" ("–TBD" and a "running" tag while running), how many sets it
  holds, 🗑 (its sets stay, in no session). "+ add session" does what + → Sessions does.
- **Editor:** name, start, end (the date fields; a blank end is allowed and shows "TBD"). Tapping a running session in
  the list shows its end blank: the end defaults to now only as asked, from + (to stop it), not when opened to rename.
- **Checks on save:** a start; an end after it; no overlap with another session (a set would be in two); at most one
  running.
- The Sets screen keeps "13:40–now" for a running session.

## Checked

- Web, headless Chromium at 390 px: + → Sessions with none running (start now, TBD), saved; + again opens it as
  "Edit session" with end now; an end before the start and an overlap with an older session are refused; the list
  with a running and a past session and their sets' counts; the Sets screen still groups by them. `check:layout`
  passes with the editor in place of the old sheet.
- Android 0.2.15 on the emulator, nothing saved: no button left at the bottom left; ✎ and + list Sessions last; ✎ →
  the empty Sessions screen; "+ add session" and + → Sessions open "New session" with start now and a grey "TBD" end,
  Save and Cancel above the keyboard. Editing a running session (end now) wasn't seen there, since it needs a saved
  one; it runs the same core.js as the web, checked above.
