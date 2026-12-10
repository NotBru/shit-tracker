# Money out: a category and an item, Food built in

- **Date:** 2026-12-10
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money; Bucket screen)

## Context

Asked: expenses get a category and an item. Categories are the user's to make, with Food there from the start and
working as the food bought did (the item a food, with an amount). Other categories' items get a quantity too
("1 month" of gym), where the unit may be empty.

## Decision

- **Data.** A − entry gets `category`: `'food'` (built in) or a name the user made. `product` stays its item
  ({itemId, label, amount, unit}): Food's is a food from the database (itemId); another's is free text (itemId null),
  and a quantity alone is enough ("Gym · 2"). An entry with a product and no category (before this, or Android
  0.2.22's form) is Food's (`categoryOf`). No migration and no new db/backup version: synced rows aren't rewritten.
- **Categories made** live in a config row, `moneyCategories` (a list of names), so they sync with the backup. The
  list offered is Food, those made and those used (shared buckets bring the other side's), the last used first.
  A name equal but for case to one there is that one; "Food" or its Spanish ("Alimento") is Food.
- **Sheet.** Under Note: Category (the app's dropdown: None, the categories, "+ new category…", which turns into a
  name box with Add and Cancel). Then the item: Food's the food picker and quantity / unit (g by default) as before;
  another's a text box suggesting its past items, quantity and unit (suggesting the category's past units; may be
  empty). Changing the category clears the item.
- **History:** "Gym: membership · 1 month · 45,000 ARS/month"; Food's "Food: Coffee beans · 1,000 g · 37 ARS/g". The
  price per unit shows whenever there's a quantity ("/unit" when the unit is empty).
- **Shared buckets:** `category` goes up with the entry as it is (a name; Food as `'food'`, shown in each side's
  language).

## Checked

Headless Chromium, 1000 and 390 wide: a category made from the sheet ("Gym"), saved with item, quantity and unit, then
with only a quantity; Food picked with and without a food from the database (bananas, 1,5 kg: price per kg); an old
food bought shown as Food's; "food" / "alimento" typed as a new name gives Food; the dropdown's order; Spanish texts.
`check:layout` passes; `i18n-check` has nothing missing.

## Consequences

- Categories can't be renamed or removed yet (a made one stays in the list).
- In Spanish the built-in one reads "Alimento", the app's word for food elsewhere; "Comida" typed makes a new one.
- Android's native sheet still has only the food bought (saved as Food's); queued in `android/README.md` "Next port".
