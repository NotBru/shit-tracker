# Exercise sessions; the Sets screen grouped by session, exercise and values (Android 0.2.14)

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: exercise; Sets screen)

## Context

Asked: a "session" button at the bottom left of the exercise tracker. A click asks the session's name, another stops
it. Under ✎ (Sets), per session, every exercise (with its attributes) groups its sets by their values, latest to
oldest, a circle per set: `weight: 16kg, reps: 6   ° °`. Web, and ported to Android at once.

## Decision

- **Data:** a synced table `sessions` (Dexie v20): `{id, userId, name, start, end}`, end null while running. Exported,
  backed up and merged like the other per-user tables (a user's deletion takes theirs).
- **Membership by time:** a set is in the session whose start..end holds its time (a running one: from its start).
  Sets don't store a session, so one added or moved to a time in a session joins it, and stopping or syncing needs
  nothing more.
- **One running per user:** starting one stops a running one (another device's, after a sync).
- **The button:** round like + and ✎, opposite them. ▶ opens a sheet with a name (blank: "Session") and Start; while
  running it's filled, ■, the name beside it; tapped, it stops at once (no question: as asked, "another click").
- **Sets screen:** still a day at a time with day arrows and "+ add set". Per session (its name, start–end or
  "–now"; sets in none under "No session"), an exercise card (its label with attributes), then a row per distinct
  values: "name: value unit", comma-separated, effort included, a typed ± kept (it's part of the value). Groups in
  order of their newest set. A circle per set: tapped, its editor (deleting it is there); ↻+ on the row: a new set
  like them, now.
- The rows no longer show formulas' results nor 🗑: the example shows neither; a set is deleted from its editor.

## Alternatives considered

- **A `sessionId` on each set** — a set edited to another time would stay in its session; and a set added while a
  session runs on another device wouldn't join it.
- **A screen of sessions apart from Sets** — asked to be what ✎ shows.

## Consequences

- No way yet to rename a session or change its times; an empty session doesn't show anywhere.
- A session spanning midnight shows under both days, each with that day's sets.
