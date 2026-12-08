# Sheets on a phone: over what's visible, buttons always in sight

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (UI: sheets)

## Context

On the phone (web app), after the keyboard went down the set sheet's bottom was grey; and the exercise sheet's
buttons (new, edit) were below the screen, reached by scrolling.

Seen in headless Chromium (phone sizes, touch):
- the exercise sheet is taller than the screen, its buttons at its scrolled-away end (at 412×915, Save 40 px below);
- with the keyboard up, the set sheet's buttons too (90vh of the whole window, while less is visible);
- sheets narrowed with the keyboard up: `--phone` was 56dvh, and the keyboard shortens dvh where the window resizes
  for it (360 px instead of 412).

The grey itself can't be seen headless. Browsers that only shrink the visual viewport for the keyboard keep a fixed
sheet the window's height, with its bottom under the keyboard; the size given back as it closes can come late, the
sheet relaid (narrower → wider) and its bottom not yet painted.

## Decision

- `viewport.js` keeps `--vv-top` and `--vv-height` (the visual viewport) on `<html>`; `.modal` sits over that, so a
  sheet is above the keyboard whichever way the browser does it, and is resized as it closes.
- `.sheet` max-height 90% of that; its last child `.actions` sticky at its bottom, on the sheet's background.
- `--phone` from lvh, and 480 px on screens up to 480 px wide: the keyboard doesn't narrow sheets.
- `scripts/layout-check.mjs` (`npm run check:layout`, against the dev server; Playwright 1.55 a dev dependency): 7
  sheets (new set, exercise from a reference, a long own exercise, both targets, consumption, body measurement) at
  360×640 and 412×915, keyboard up both ways (window shrinking; visual viewport only) and down again: buttons in
  sight, sheet on the bottom and painted there, width unchanged. The old styles fail it (60 problems); these pass.

## Alternatives considered

- **`interactive-widget=resizes-content` in the viewport meta** — not every browser reads it; the visual viewport is.
- **Buttons at the top** (like the food editor's Save) — sheets keep theirs where they were, only always in sight.

## Consequences

The Android app's native screens aren't affected; its WebView screens get the same.
