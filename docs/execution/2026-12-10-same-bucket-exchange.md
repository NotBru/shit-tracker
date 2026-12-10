# Moves within one bucket: exchanges

- **Date:** 2026-12-10
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money)

## Context

Asked: the move sheet (⇄) should allow From and To to be the same bucket, for currency conversions.

## Decision

- `addTransfer` no longer refuses the same bucket. Within one bucket the two currencies must differ (the same one
  would change nothing): "Within one bucket, pick two different currencies."
- The move sheet opens with one bucket (it needed two); with one, From and To are both it.
- History: when both sides of a move are in the bucket's history, each reads "exchange" instead of "to / from
  <bucket>". A shared bucket's other side sees it that way too (the wire carries only the transfer id).
- Nothing else changes: still two entries tied by a transfer id; ✕ cancels both. In a shared bucket it counts as a
  move does (each side the writer's; "give it to the bucket" pools what comes in).

## Checked

Headless Chromium, 390 wide, one bucket (USD, ARS): the sheet opens with Wallet → Wallet; the same currency is
refused; USD → ARS at a price saves both sides ("exchange"), balances follow; ✕ removes both.

## Consequences

- Android's native move sheet still asks for two buckets before it opens; with two or more, picking the same one
  works once the APK carries this web build. Queued in `android/README.md` "Next port".
