# log-food skill: a known product's label is searched on the web first

- **Date:** 2026-12-01
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md)

## Context

Logging temp notes of 2026-11-29 → 12-01, I asked Bru whether a "Cunnington pomelo" was regular or light and for its
label, and defaulted unbranded "patitas" to a generic CIQUAL nugget. Bru: "If you know what product it is, first
Google to try to find it", and for patitas: find out which brands there are.

## Decision

The skill's "Open Food Facts only when strictly needed" paragraph became "A known product: search the web for its
label first": WebSearch the brand and product (supermarket pages give the EAN), fetch the label from Open Food Facts'
barcode API (its search endpoint was down; the barcode one works), add it as a new food tagged `database: OFF`, ε 0.
Varieties are found the same way before asking which one; an unknown brand takes the leading or original brand's label
with an ε covering the others found; only when nothing turns up, ask for a label photo or estimate.

Applied the same day:
- Cunnington Pomelo Classic (EAN 7790639003451, per 200 ml: 85 kcal, C 21, Na 42 mg); "sin azúcar" (…1907) is
  9 kcal. Bru kept the default "regular".
- Patitas: brands sold in Argentina include Granja del Sol's "Patitas" (the original drumstick shape), Grangy's,
  Solimeno, Ártico, Polly's, Sadia. Logged Granja del Sol "Patitas de Pollo" (EAN 7790070035936, per 130 g = 7 u:
  276 kcal, P 15, F 8, C 36), ε 15 % for the unknown brand (Granja del Sol nuggets: 256 kcal/100 g).
- Lucciano's "smallest option" has no published weight; estimated from the photo at 130 ± 50 g.

## Alternatives considered

- **Keep OFF for strictly needed cases** — Bru prefers a search to a question or a generic stand-in.

## Consequences

More web lookups per batch; fewer questions and fewer generic references for branded products.
