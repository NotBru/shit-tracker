# CIQUAL: EPA and DHA below the limit filled in from measured values

- **Date:** 2026-12-09
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Foods → nutrients); request in chat
- **Follows:** [omega3-mg-epa-dha](2026-12-09-omega3-mg-epa-dha.md)

## Context

An EPA or DHA given as "< x" counted x/2 (± x/2): 10 mg EPA + DHA per 100 g of bread or pastry for "< 0,01" each,
20–50 mg on a day of pastries against a 250 mg target. The user asked for a fill-in from data.

## Decision

Where both were measured under 0.01 g (469 non-plant CIQUAL foods; USDA foods under 20 mg), EPA + DHA averaged:

| Source | Group | n | mean (mg/100 g) | median |
|---|---|---|---|---|
| CIQUAL | all | 469 | 1.3 | 0 |
| CIQUAL | cereal products | 79 | 0.4 | 0 |
| CIQUAL | milk products | 25 | 1.1 | 0 |
| CIQUAL | sugar and confectionery | 65 | 0.9 | 0 |
| CIQUAL | meat, egg and fish | 129 | 2.4 | 0 |
| CIQUAL | starters and dishes | 21 | 4.5 | 1.4 |
| USDA | baked products | 417 | 1.9 | 0 |
| USDA | fast foods | 236 | 3.8 | 3 |
| USDA | poultry | 200 | 6.9 | 8 |

So an EPA or DHA "< x" outside land plants (which stay 0) is 0.1·x (1 mg for "< 0,01"), 0.25·x in starters and
dishes (01) and meat, egg and fish (04): `scripts/ciqual.py` `BELOW_LIMIT_SHARE`. Its stored Δ still reaches 0 and x.

When parts add up past their whole (n3_sum's cap), the value is now their sum kept within what's left, not that
range's middle (which would bring back the inflation the fill-in removes).

## Consequences

Baguette 10 → 2 mg EPA + DHA per 100 g; spreadable cheese ("< 0,06") 60 → 12. The user's days without fish: 11–90 mg
(eggs, chicken, ham), pastry days about half what they were (2026-12-06: 30 → 14 mg).
