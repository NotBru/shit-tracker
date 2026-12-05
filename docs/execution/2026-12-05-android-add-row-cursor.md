# Android: "+ add unit", "+ measurement", "+ add component" put the cursor in the new row

- **Date:** 2026-12-05
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Foods, Consumptions and Body
  measurements screens); TODO in `TODOs.md`

## Context

On the web, these rows (components.jsx `pressable`) move the cursor to the new row's first empty box. A component's
row is also scrolled up so its search list has room. The native screens only added the row.

## Decision

- `FocusNewRow` (Kit.kt): once the list has the new row, focus its box. It's the same pattern AttributesEditor already
  used, which now uses it too.
- New unit: its name ("slice"), the first empty box, since "1 ± 0" is filled in.
- New measurement (Body): its name.
- New component (food editor, concoction): its food search box. The concoction editor now uses the food editor's
  `ComponentCard` (the same layout, written out twice before). The unused `amountFocus` went.
- FoodPicker brings its list into view again as the keyboard comes up: it now waits until the keyboard's inset has
  been still for 150 ms. Before, it ran once, before the keyboard was up, so the list ended up under it. That was
  true when tapping the box by hand too. This takes the place of the web's "scroll to the top".

## Verification

Emulator, debug install: "+ add unit" put the cursor in "slice". "+ add component" (new food, and a new concoction)
put it in the search box, with the list of foods above the keyboard. "+ measurement" put it in the name box.
