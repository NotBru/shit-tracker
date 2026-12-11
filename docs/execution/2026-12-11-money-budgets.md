# Money: budgets ("default alive"), amounts behind eyes, buckets by weekly use

- **Date:** 2026-12-11
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money; Bucket screen)

## Context

Three dev notes (TODOs.md "Queued"): hide everything by default with an eye for all and one per bucket; "improve
dashboard for guilt in money". Asked what the latter meant, Bru: "total egress limits for money in any currency
desired. It should show pending, and whether we're 'default alive' with how much we've been spending. For the
remaining of December set up 500k ARS as limit. It should show the time graph of the budget so far, and only below
that a dropdown for the buckets, which should be sorted by weekly frequency; for those not used the last 7 days, use
the last usage time." The eyes as proposed (hidden again on leaving Money) were accepted.

## Decision

- **Budgets** live in a config row, `moneyBudgets` ([{id, userId, currency, limit, from, to}], days both included,
  local), so they sync like the categories, with no new db or backup version. What counts (money.js `budgetStatus`):
  − entries of the user's buckets in the budget's currency between its days, not moves or exchanges (`transfer`),
  nor marks, nor cancelled entries or their cancellations; in a bucket of several people, the user's share
  (`among`). Other currencies don't count: there are no rates.
- **Default alive**: the pace so far (spent ÷ days gone, at least one, so a first morning doesn't explode it) carried
  to the last day; within the limit = alive, else the day it runs out at that pace. Also per day left to spend.
- **Chart**: spent so far as steps (one per entry), its area faint; the limit (muted line); the even pace from 0 to
  the limit (dotted); the projection from now to the end (dashed, green alive, red dead); a "now" line. Drawn at its
  own width in px (ResizeObserver) so its text keeps its size at 1000 px; an svg scaled by viewBox grew 3×.
- **Eyes** (moneyLock.js, beside the lock): module state, all or per bucket id, reset by `lock()`, which already
  runs when Money is left (another tracker, the app hidden). Hidden amounts read "•••••" and lose their colour (the
  colour would tell the sign). The budget's numbers and its chart's axis go with the eye for all; its status words
  ("Default dead") and the chart's shape stay. A bucket's screen: balances, people's standings, settling and history
  amounts and unit prices, by its eye (in the top bar). With all shown, a bucket's eye hides it alone.
- **Buckets folded** ("▸ Buckets (n)", closed when Money opens), below the budgets; `byWeeklyUse` sorts them: entries
  in the last 7 days, most first; then the last used. The sheets' bucket pickers use the same order.
- **Real data**: Bru's budget, 500,000 ARS from 2026-12-11 to 2026-12-31, pushed with the log-shit tool (`budgets`).

## Alternatives considered

- **A budget table (db version)** — more machinery for a handful of rows; the config row syncs as is.
- **Pace over calendar days only** — on a budget's first day it divides by a fraction of a day; a whole day minimum
  keeps the first reading sane.
- **Converting other currencies** — no rates in the app; a budget is per currency.

## Consequences

- Checked in headless Chromium at 390 and 1000: hidden, all shown, one bucket's eye, the bucket screen, the budget
  editor; `check:layout` (now with the budget sheet; it waited for bucket cards, which are folded now) passes.
- Android shows none of it yet: queued in android/README.md "Next port".
