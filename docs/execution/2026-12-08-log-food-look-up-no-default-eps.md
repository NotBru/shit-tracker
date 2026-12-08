# log-food skill: no close match means looking it up, not a stand-in at ε 20 %

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md)

## Context

Logging the temp notes of 2026-12-05 → 12-07, I stood in the nearest reference for foods with no close match and gave
each ε 0.2: tapa de asado as a USDA grilled ribeye cap steak, a pastafrola de dulce de leche as the own "Pastafrola de
membrillo", a dulce de leche and coconut roll as the own "Cañoncito de dulce de leche" (hojaldre, a different pastry).
Bru: the rib-cap stand-in is "bullshit"; look these things up, and change the skill so that it doesn't just go
ε = 20 %.

## Decision

The skill's "Picking foods" gained "No close match: look it up, don't settle": never a reference from another cut or
cuisine because its name sounds alike, never a sibling recipe with another filling. Cuts and local foods come from
Argenfoods (UNLu's PDFs), then INTA/IPCVA, INAC, labels, nutrition databases last; an unlisted cut takes its raw
composition from what's found plus the cooking change of a listed one. Dishes and pastries are recipes built from the
middle of two or three published recipes, component deltas covering their spread. The ε list's "0.2: the variety or
preparation is guessed" became: more than 0.1 only for what's still uncertain after looking it up.

Applied the same day (new own foods, all `database: Claude estimate`):
- **Tapa de asado (vacuno), a la parrilla**: in neither Argenfoods (`Carnes.pdf`, `CarnesAG.pdf`) nor the IPCVA PDFs
  found. Raw ≈ P 19, F 11–15 (FatSecret "tapa de asado" 213 kcal, P 19, F 15; Argenfoods "asado, fresco, crudo"
  P 18.4, F 10.7). Grilled with Argenfoods vacío's change (raw novillito P 20 → a la parrilla P 25.6): 240 ± 35 kcal,
  P 24 ± 2.5, F 16 ± 4 per 100 g, category cooked meat, logged at ε 5 %.
- **Pastafrola de dulce de leche**: recipes from Tunota (250 g flour, 125 butter, 100 sugar, 2 yolks, 300 DDL),
  Cookpad (300 flour, 180 butter, ~100 sugar, 2 eggs, 500 DDL repostero) and Crónica (300 flour, 150 butter, 120
  sugar, 2 eggs, 400 DDL): flour 275 ± 25, butter 140 ± 40, sugar 110 ± 20, egg 70 ± 30, DDL 400 ± 100 → 940 ± 30 g
  baked (~415 kcal/100 g).
- **Rol de dulce de leche y coco**: Crónica's rolls de dulce de leche (300 g flour, 120 ml milk, 50 butter, 50 sugar,
  1 egg, 7 g yeast) plus DDL 200 ± 80 and desiccated coconut 25 ± 20 → 730 ± 40 g baked (~357 kcal/100 g). Yeast left
  out (~25 kcal in the batch).
- **Sánguche de focaccia con tapa de asado marinada · Lebrel** (Lebrel Focacceria, La Plata), a recipe of the weighed
  parts of 2026-12-07: focaccia 63 g (ε 15 %: plain focaccia 233–249 kcal/100 g, oilier ones higher), mayo 3 ± 2,
  chimichurri 2 ± 2, Tybo 24 g as CIQUAL Edam (Tybo 94–101 kcal/30 g on Fitia ≈ Edam's 320/100 g), tapa 76 g;
  1 u = 168 g.

## Alternatives considered

- **Keep stand-ins, widen ε**: a wrong food with a wide bar still centres on the wrong value; Bru rejected it.

## Consequences

Logging takes more searching per batch. Other entries of the same batch still at ε 0.2 (apple tart, chocolate sponge as
Savoy sponge, milk rolls, fruit salad, the biscuits) predate the rule and weren't revisited.
