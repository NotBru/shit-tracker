# Seaweed: its own error class, iodine at CV 0.6

- **Date:** 2026-12-03
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (every amount has an error; a food's
  sampling error comes from its category)

## Context

A kombu (ArgenDiet, own food at 20,000 µg iodine per 10 g, my estimate from the literature) logged in a dish showed
the user's plate at 1,198–115,418 µg iodine (99% coverage). The width came only from the category: seaweed (CIQUAL
1007) was in the produce class, whose trace-mineral CV (1.1, USDA vegetables) is lognormal ×/÷ ~10 over 99%. The most
iodine-rich kombu measured (4,921 µg/g) puts that plate at ~45–50 mg, so the top of the range was unrealistic.

## Decision

A `seaweed` class for CIQUAL 1007: iodine CV 0.6, everything else as produce. 0.6 is kombu's spread between products
(set from data, not fitted, like caffeine's):

| Source | Species | n | CV |
|---|---|---|---|
| Chen et al. 2014, J Food Drug Anal 22:189 (single products, Taiwan) | kombu | 10 | 0.62 (241–4,921 µg/g) |
| | wakame | 10 | 0.23 |
| | nori | 10 | 0.14 |
| Aakre et al. 2021, Food Nutr Res 65:7584 (composites, Norway) | kombu | 3 | 0.42 |
| | wakame | 5 | 0.37 |
| | winged kelp | 5 | 0.73 |
| | sugar kelp | 4 | 1.19 |
| | nori | 2 | 0.22 |

Kombu, the richest common seaweed and the one that matters for limits, sets it. The same plate now reads about
3.5–60 mg.

## Alternatives considered

- **A CV per species** (nori 0.15, kombu 0.6): categories are CIQUAL subgroups; there's no finer level.
- **The species median (~0.4)**: too narrow for the kelps, which carry the iodine.
- **A lognormal fitted to Chen's kombu** (log-SD 1.05, CV-equivalent 1.4): its two low products (241, 303 µg/g,
  probably boiled or another species) stretch it wider than before; the bulk lies 1,700–4,900. The lognormal can't
  hold both; the arithmetic CV keeps the top realistic.

## Consequences

- Those two low Taiwanese products would fall under the 99% range's low end (~0.25× the mean). A minimum iodine
  target is read from the low end, so a kombu day may show iodine low that wasn't; the max reads the high end, now
  realistic.
- Other seaweed nutrients keep produce's CVs (no seaweed data gathered).
- Android gets it at its next build (the web part comes from `app/src`); no native code reads the CVs.
