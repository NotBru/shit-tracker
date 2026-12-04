# A trash button on every list entry

- **Date:** 2026-12-04
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (UI)

## Context

Asked for: every list to have a trash icon at the right of each entry, for fast deletion. Consumptions already had
one.

## Decision

- `TrashButton` (components.jsx): the consumptions list's 🗑 made shared; the li is `with-trash`, its content a
  `list-body`. Tapping it doesn't open the entry.
- On: targets, body measurements, temp notes, foods, users (and consumptions, now through it). Each asks the same
  question its editor's Delete asked (the delete moved to a function both use): fast, but not one mis-tap from
  losing data.
- Not on what can't be deleted: a reference database's food (read-only; an empty slot keeps the rows aligned) and
  the last user. A user's 🗑 asks with the count of what goes with them; ✎ moved beside the 🗑, so both line up.
- Lists left without one: Breakdown and Explore (analysis views, ranking consumptions / foods), External (search
  results, not stored), and the editors' own lists (units, components), which have their ×.

## Open questions

- Should Breakdown's consumption rows get the 🗑 too?
