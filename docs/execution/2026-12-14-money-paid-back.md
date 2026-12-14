# Money in that pays back a category; a category's entries of one what merged

- **Date:** 2026-12-14
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Money)

## Context

Bru got 17,000 ARS back for a 35,000 ARS pizza and still saw 35,000 spent: spending counted money out only. He also
wants a category's details to merge entries of the same thing (two Flat Whites).

## Decision

- **Paid back**: money in may take a category (and a what), in a bucket of one person's only (a shared bucket's + is
  between its people: pooled, settled). money.js `spentBy` counts it negative, so it comes off the category's
  spending, the total, the runway's pace and budgets (their points may now go down).
- **Merged details** (money.js `mergedItems`): one line per what (the same food by id, else the same item by name),
  its amount net of what was paid back on it, its time the last, "×n" over the money out, quantities summed when all
  in one unit. Entries with no what stay one each (their note). Cow and oat Flat Whites are two foods: two lines.
- The logging tool takes a category on +.

## Alternatives considered

- **Editing the −35,000 to −18,000**: the bucket's balance would be wrong (the 17,000 came into another bucket).
- **Paid-back lines apart from what they pay back**: tried; "Pizza 35,000" and "Pizza −17,000" read worse than
  "Pizza 18,000".

## Consequences

Android: the counting and the merged details come with the next build (shared JS); the + sheet's category is to port.
