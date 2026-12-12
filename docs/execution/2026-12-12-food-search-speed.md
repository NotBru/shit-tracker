# Food searches faster (typing in the food box)

- **Date:** 2026-12-12
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (food picker, Foods list: one search over every food)

## Context

Bru: the web app is slow, "specially when I type in the food name field". Measured with a copy of the real data
(325 own foods, CIQUAL + USDA ~11.6k) in headless Chromium, per keystroke, typing "pechuga de pollo":

| | consumption's food box | Foods list search | new food's Name |
|---|---|---|---|
| dev server, before | 70–200 ms, first letter ~1 s | 120–490 ms | ~20 ms |
| production, before | 35–85 ms, first letter 880 ms | 60–190 ms | ~17 ms |
| production, after | 17–35 ms, first letter 165 ms | 16–35 ms (first 180) | ~17 ms |
| production, CPU ÷4, before | 100–440 ms, first letter 3.8 s | 150–850 ms | ~30 ms |
| production, CPU ÷4, after | 50–150 ms, first letter 0.7–1.5 s | 50–400 ms | ~25 ms |

The profile: `matchRank` compared every typed word with every word of every one of the 11.6k foods; the picker ran
the whole search again on every render (arrow keys, hovering a match, and twice under the dev build's StrictMode);
the first letter also made all 11.6k reference foods (~400 ms) and their search text. The Foods list also re-checked
same-ID conflicts over all foods and redrew every row (with its nutrients) per letter.

## Decision

Same results, less work (checked: old and new `foodMatches` / `foodListMatches` identical over 154 queries on the
real data, with and without `show` / `oldBefore`, and `matchRank` on every food):

- **A substring check first** (search.js `queryKeys`): every way a typed word matches leaves its stem (or, for a
  longer form, its first max(4, length − 2) letters) in the food's cached search text, which holds name, brand,
  attributes and other names. Foods without every key are dropped before the word-by-word ranking.
- **Memoized**: the picker's matches (`useMemo` on what's typed and the foods offered); the Foods list's rows and
  conflicts; each Foods row a `memo` component, so a food still listed isn't drawn again.
- **Warm-up in idle time** (`warmSearch`, from the picker and the Foods list): CIQUAL's and USDA's foods made a few at
  a time (external.js `prepare`, calc.js `prepareGeneric`) and their search text and names cached, so the first
  letter doesn't wait for them.
- Sort tie-breaks: names with one shared `Intl.Collator` (the order `localeCompare` gives, much faster over the ~9k
  matches of one letter); ISO times by plain string order.

## Alternatives considered

- **Debouncing the box** — hides the cost behind a delay on every search; the work itself was the problem.
- **Reference foods only from the second letter** — would make "p" cheap (8.9k matches, ~70 ms to rank and sort) but
  changes what a one-letter search lists. Not done; asked in chat.

## Consequences

- A one-letter search is still the slowest (thousands of matches sorted); from the second letter it's a frame or two.
- The dev server (React's development build, StrictMode) stays ~2× slower than a build for the same work.
- Android: the native screens use search.js through core.js, so the faster ranking goes into the next build as is;
  the warm-up isn't started there (android/README.md "Next port").
