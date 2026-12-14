# Foods made by the user: "Food (luxuroid)"

- **Date:** 2026-12-14
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Money; Consumption, Food: spend category)

## Context

Bru wants a third kind of food spending, Food (luxuroid), beside outside and homemade: its what a food, and
consumptions and foods able to take it.

## Decision

- A category made with a name "Food (…)" or "Comida (…)" is a Food: stored `food:<kind>` ("food:luxuroid") in the
  made list (config moneyCategories), shown "Food (kind)" / "Comida (kind)". "(outside)", "(afuera)", "(homemade)",
  "(casera)" give the built-in two.
- money.js `isFood` is any `food:`; `spendCategory` takes any Food but the old plain one; the spend pickers
  (`loadSpendCategoryOptions`) add the Foods made or used to the built-in two.
- The logging tool reads "Food (luxuroid)" / "food:luxuroid", keeps a new one in the made list, and keeps the food
  when a money entry moves between Foods (as the sheet does).

## Alternatives considered

- **A third built-in**: every user would get it; it's Bru's own.
- **A "its what is a food" switch on new categories**: more UI for the same result; the name says it already.

## Consequences

Android: the spend pickers come with the next build (core.js); the money sheet's Food test is Kotlin (Next port).
A Food can't be renamed or removed yet.
