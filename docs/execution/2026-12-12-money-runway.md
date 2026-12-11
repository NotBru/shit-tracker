# Money: spending by category, runway, opening balances, editable entries

- **Date:** 2026-12-12
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money; Bucket screen)

Asked: a general spending-per-category dashboard, first on Money (not per budget or bucket); a marker of when the money
runs out; entries editable in buckets nobody else is in.

- **One currency to count in** (config row `moneyView`: per user `{currency, rates}`, ARS by default). Every other
  currency at a rate: the one the user set, else the last exchange or move between two currencies written down,
  walked through others (USDC → USD → ARS), USDC and USDT pegged to USD. A currency with no rate is left out and named
  ("Not counted, no rate: …"), tapping to the editor (the runway card opens it too). Rates aren't fetched: the app
  has no network but the backup, and the user's own exchanges are their real rate.
- **Spending** counts as budgets do (`spentBy`): − entries, the user's share in a bucket of several; not moves,
  exchanges, cancelled ones or opening balances. Per category (`categoryOf`: an old food bought is Food's), "No
  category" apart; periods: this month (default), last 30 days, this year, all time. With amounts hidden, the bars
  and percentages still show (shares, not amounts).
- **Runway**: everything in the user's buckets (their share of one of several; archived ones too; debts in people's
  buckets count, negative) over the spending pace of the last 30 days, or since their first entry when that's later
  (a day at least). The date and days always show; amounts behind the eye. No colour threshold: none was asked.
- **Opening balances** (`opening: true`): the user's "Genesis"/"Origin" entries were + and − that would count as
  income and spending; now a switch on the +/− sheet. They count in balances only.
- **Editing**: the main backup syncs money rows with the same three-way merge as everything else, so a changed row
  merges like any other (a conflict if changed differently on two devices). Shared buckets merge by union (their
  people add, never change: moneyShare.js), so their entries stay cancel-only (`canEdit`). Moves too: both sides would
  have to change together; cancel and redo. The log-shit tool changes entries the same way (`"id": "money:…"`).
- Data: the user's 10 Dec swap (two plain entries, −500 USD / +805,000 ARS) cancelled and made an exchange; their
  nine Genesis/Origin and unnoted first entries made opening balances. Their December spending was all Food already
  (bought foods without the category field: `categoryOf`).
