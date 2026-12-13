# Food (outside) / Food (homemade), consumptions pre-filled, a "what", spending details

- **Date:** 2026-12-13
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Consumptions screen, Foods screen, Homescreen: money)

## Context

Bru's queued TODOs (2026-12-13), with their answers:
1. "Food entries should pre-fill to the last entered values. Clicking a field from that state should blank the
   field." — the consumption form.
2. Default spending categories Food (outside) and Food (homemade), replacing Food. A food has a default (editable), a
   consumption its own: "a pizza may be homemade or eaten outside. We can relate those *afterwards*". Not tied to the
   money entries for now.
3. "Keep free text, but it shouldn't be a 'note', it should be a 'what'": the note stays, and spending details show
   the what.
4. Tapping a spending category shows what was spent on.

## Decision

- **Categories** (money.js): `food:out`, `food:home` built in, both with the food picker as their what; switching
  between them keeps the food picked. The old `food` stays on old entries (and shared buckets'), shown as "Food",
  never offered (an old entry being changed lists it until it's moved). "Food" typed as a new category's name asks to
  pick one of the two. Spanish: "Comida (afuera)", "Comida (casera)".
- **Spend category** (`spendCategory`): on consumptions and foods, one of the two or absent. The food's is its
  consumptions' default (else the one it was last eaten with); not part of a food's values (`foodValues`), so it
  doesn't make copies of a food "differ".
- **Pre-fill**: picking a food on a new consumption fills amount, Δ, unit and entry error from the user's last
  consumption of it (`pickItem`, `prefilled`). A filled box is in italics; tapped (pointer down) it blanks; reached
  from the keyboard (Enter after the food) its text is selected, so typing replaces it and Enter keeps it — blanking
  on focus would have emptied the amount right after picking. Grey was tried first: it read as a placeholder.
- **What**: the money sheet's item is "What", right under the category; the note follows.
- **Spending details**: a category's row is a button; open, its entries in the period, newest first: day and time,
  the what (with its quantity), else the note greyed, the amount as counted (base currency, the user's share). One
  open at a time.

## Checked

Headless Chromium with a copy of the real data, 1000 and 390 wide: pre-fill from the last Yogurísimo (139 g), tap
blanks, typing replaces; spend category saved on a consumption, a food's default saved and offered; the money
sheet's order (Category, What, Note), the categories offered (no Food), a food kept across the two Foods and saved
as `food:home`; Spending details for Insumos de arte. `i18n-check`: nothing missing.

## Consequences

- The user's existing Food entries get sorted into the two (their data, via log-shit), and their three art-supply
  notes become whats.
- Consumptions' and money's categories aren't related yet ("afterwards").
