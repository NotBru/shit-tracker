# Caffeine: the user's moka from its dose, café doubles per shot, targets rescaled

- **Date:** 2026-11-12
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (targets; Claude's log-food skill); request in chat

## Context

The user is lowering caffeine with step-down targets (500 → 250 mg) and asked whether their moka "Café" (176 mg/100 g,
see [caffeine-cv](2026-10-22-caffeine-cv.md)) and their logged espressos (doubles, as USDA fdc:171891 "espresso,
restaurant-prepared", 212 mg/100 g, 30–55 g per drink) are right. If the moka changed, they asked for targets rescaled to
the same scale.

Their moka: 32–34 g ground coffee → 221 g brewed (1:6.7), Cuervo Café's Trailblazer blend (specialty, taken as arabica).

## Decision

- **Moka: 152 mg/100 g** (was 176). 33 g × ~12 mg/g (roasted arabica 1.0–1.4 %) × ~85 % extracted (moka extracts
  caffeine efficiently; 75–95 %) / 221 g. Plausible range ≈ 110–205, inside the caffeine CV (30 %). Published moka
  concentrations span 128–540 mg/100 mL (pooled review), so no study value replaces the user's own dose.
- **Café espresso per shot, not per gram**: new own food "Espresso doble (cafetería)", 1 u = 36 ± 8 g, 130 mg
  caffeine (≈18 g arabica, 60–80 % extracted; specialty doubles measured ~110–175 mg). USDA's 212 mg/100 g (a long
  American shot, ~64 mg per fl oz) gave a 36 g double ~76 mg. Replaced fdc:171891 by 1 u (entry error 0.2) in the
  five flat white recipes; the generic café one keeps 170 g (Oatly 115 → 134 ml).
- Capu Kinder (Edison) left as a single (30 g, ~64 mg); the two lone 30 g fdc:171891 consumptions (2026-10-16,
  10-23) left as they are.
- **Targets × 152/176**: 300→259, 500→432, 450→389, 400→345, 350→302, 250→216 (all six rows, so past days compare
  the same). The tool's batch gained `targets` (change a row's bounds per nutrient) for this.

## Consequences

- Home flat white (75 g moka) ≈ 114 mg; café flat white (a double) ≈ 130 mg; a different (robusta-containing) coffee
  can be up to ~2× per gram.
- Past café-flat-white days rise ~50 mg each; home-moka days fall ~14 %.
