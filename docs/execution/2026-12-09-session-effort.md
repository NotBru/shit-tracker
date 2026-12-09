# Session effort and load

- **Date:** 2026-12-09
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: exercise; Sessions screen)

## Context

The user wants an effort level per session, also for sessions without sets (aerial silks, ping pong games). Proposed
in chat; they chose load too.

## Decision

- **Effort:** session RPE (Foster's CR-10), 0–10, optional, rated for the whole session. Stored `effort: {value,
  text, delta}` on the session, Δ from the digits like set effort ("7" ± 1, "7.5" ± 0.1); 10 exact, as an RPE 10 set.
  Blank: no effort (null). Out of 0–10: refused.
- **Load:** effort × minutes (session-RPE training load), ± effort's Δ × minutes; none while running.
- **Where:** the session editor's last field; ending the running one (+ → Sessions) puts the cursor there. The
  Sessions list shows "effort 7 ±1 · load 630 ±90".
- **Dashboard:** a Sessions card first (exerciseDash.js `sessionsCard`), in an exercise card's shape: rated, ended
  sessions, effort, duration and load, one value each (`single`: one column, one trend line), the trend on load. Shown
  while one ended in the last 30 days.
- No backup format change: a new optional field on sessions; sync merges whole rows, so older apps keep it, until
  they save that session (which drops it): the phone gets it in the same go (Android 0.2.22).
