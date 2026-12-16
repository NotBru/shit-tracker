# Exercise dashboard: compared by session, week or month

- **Date:** 2026-12-16
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: exercise)

## Context

Bru's note: the exercises' aggregates comparison (maxes) computed "sessionly" (the last two sessions that have the
exercise), weekly and monthly.

## Decision

- **A choice on top of the dashboard,** Compare: Sessions (as before), Weeks, Months. This device's own, like the
  tracker: config row `exerciseCompare`, not synced (sync.js LOCAL).
- **Weeks and months that have the exercise,** as sessions: the last two calendar weeks (from Monday) or months in
  which it was done, by the sets' logical day (the config's day start). Their sets are pooled: average, std, best set
  by vector and ↑ ↓ = exactly as for a session. A week with nothing of it is skipped, as a session without it is.
- **The trend follows the choice:** a point per week or month (at its first set), average and max.
- **Sessions card:** by week or month, each one's rated sessions' average and std of effort, duration and load
  (no longer `single`).
- Names: "week of 12-07" (its Monday), "Dec 2026" (Intl, es-AR in Spanish).

## Alternatives considered

- **Rolling windows (the last 7 days against the 7 before)** — an exercise not done this week would compare against
  nothing; "that have the exercise" is what the note asks for sessions, so weeks and months follow it.
- **A sum (weekly volume or load)** — not asked; average and std keep the table's columns as they are.

## Consequences

Checked: headless Chromium with a copy of the real data, 390 and 1000 wide: Weeks reads "week of 12-07 → week of
12-14" (Squat only this week: against itself); Months "Dec 2026" against itself; Sessions as before; no console
errors. Android: on the emulator (Android 0.2.27).
