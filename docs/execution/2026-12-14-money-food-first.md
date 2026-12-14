# Money out: a food found before its category

- **Date:** 2026-12-14
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money, the +/− sheet)

## Context

Bru's note (2026-12-14): "food should have a 'default spend category' but not force that to be the category you
input in the spend tracker". Asked what it meant: "in the money registry, when I wanna choose a food, if I miss the
category, the searchbar doesn't find it": the food search only appeared once a Food category was picked.

## Decision

- Money out: with no category, What is the food search. A food picked there sets the category to its spend category
  (money.js `moneyFoodCategory`: an own food's default, else its last consumption's (anyone's), else a reference
  food's; none of these, the Food used last). The category stays a normal pick: changing it between Foods keeps the
  food, to another category drops it, as before.
- Money in (paid back) unchanged: What only after a category, so plain income doesn't get a food search.
- The consumption form's rule (`spendCategoryFor`) moved to money.js as `foodSpendCategory`, shared by both.

## Alternatives considered

- **Food picker listing foods under every category**: a non-food category's what is free text; mixing both is noise.
- **Category from the food whenever one is picked**: would override a category chosen on purpose (the "force").

## Checked

Headless Chromium, 390 wide: no category → food search; Oatly (default luxuroid) → Food (luxuroid); switching to
affordabloid keeps it; a food without a default → the first Food (none used in that profile); money in → no search
before a category. `vite build` clean.

## Consequences

Android: Next port (its money sheet is Kotlin).
