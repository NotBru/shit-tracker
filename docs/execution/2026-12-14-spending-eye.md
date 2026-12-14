# Money: the spending card's eye, its entries by amount, concoctions last in the money picker

- **Date:** 2026-12-14
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Money)

## Context

Three dev notes (TODOs.md 19–21): the spending breakdown had no eye of its own; a category's entries were newest
first, not by amount as the categories; the money "what" picker didn't list the plain Flat White.

## Decision

- **Eye**: the spending card's own eye (moneyLock.js `isSpendingShown`, `toggleSpending`). It follows the eye for every
  amount until used: two flags, shown while all are hidden (`spendingOn`) and hidden while all are shown
  (`spendingOff`); the all-eye and leaving Money reset both. The runway and budgets keep following the all-eye.
- **Order**: a category's entries the most first, then the newest (money.js `spendingByCategory`, shared with Android).
- **Picker**: the cause was 60 Flat White concoctions (one per café visit) sorting before the 2 plain foods, and the
  list stopping at 50. The money picker passes `oldBefore` past every date, so every concoction goes last (a purchase
  is seldom one). They stay listed, not hidden: old entries may point at one.

## Alternatives considered

- **Spending eye as a pseudo-bucket in `shown`**: hiding it while all are shown would turn every other eye into
  per-bucket ones, and the runway and budgets (no bucket) would hide too.
- **Raising the list's 50**: the plain foods would still come after 60 concoctions.

## Consequences

Android: the order comes with the next build; the eye's button and the picker's `oldBefore` are to port
(android/README.md "Next port").
