# Shared buckets: people's keys, a secret from everyone's shares, who owes whom

- **Date:** 2026-12-08
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money; Bucket screen)
- **Supersedes:** the shared buckets of [money](2026-12-08-money.md) (a link carrying one secret)

## Context

Asked: not a link with the sharer's derived secret, but a shared secret built from a derived secret of each person,
encrypting the selected buckets. Each person's contributions stay theirs, so a bucket of several people tracks debt;
money put in can be given to the bucket (then, or later), spending is nobody's in particular. A button says who owes
whom. Answers after: spending split equally; money moved out to one's own bucket is the taker's withdrawal; each user
keeps a whitelist of keys and a bucket's maker picks whom to share with, the data then encrypted to the shared secret
by itself; deleting takes everyone's agreement, archiving doesn't; settling is a new operation, paying someone through
the bucket, which counts once the payee confirms it.

## Decision

- **People** (db v22 `people`: {userId, key, name}, synced in the backup; export format 12). Each app user has an
  X25519 key pair from the backup's secret (HKDF "person <userId>", backup.js personKeysOf): the same on all their
  devices. Its public half travels as a link or QR (`#/person?key=…&name=…`, People you share with).
- **Channels:** two people's X25519 secret, through HKDF, opens a blob of their own on the backup server (sponsored
  key, like the buckets'). Each writes only their part: their name and, per bucket they share with the other, its
  name, its people (keys, names) and their share of its secret; the other's part is kept as is (compare-and-swap,
  retried on the next run). A device reads its users' channels with everyone they whitelisted or share a bucket with.
- **Taking a bucket in:** an offer from someone on the user's list is taken in at once (the bucket appears). From
  someone not on it, only updates to a bucket the user already shares with them (so a co-member nobody whitelisted can
  still pass on their share). A bucket marked gone is never brought back.
- **The bucket's secret:** SHA-256 over every member's [key, share], sorted; a share is HKDF(backup secret, "bucket
  share <bucket> <user>"). It takes all of them, so no single person makes it. Someone joining changes it: the old one
  goes into `past`, whose blobs are still read (merged in) so whatever was written there before everyone moved isn't
  lost; only the newest is written. Until someone's share arrives the bucket says it's waiting.
- **Blobs:** as before (name, currencies, history; no food ids or other buckets' names), but people by key: user ids
  become keys going up, ours come back as user ids. Version 2.
- **What's whose** (money.js standings): + is the putter's, or split among the bucket's people when given to it
  (`pooled`); a move out is the mover's; − is split among the people the bucket had when it was written (`among`).
  Gifts (`give`, a value moved from the giver to everyone alike), payments (`pay`, by → to) and their confirmations
  (`confirm`) and deletion asks (`delete`) are entries with amount 0, so balances don't move. ✕ takes any of them back.
- **Who owes whom:** per currency, everyone's fair share is the mean; the fewest payments, largest debt to largest
  credit first, rounded to cents. "I paid it" (only the payer) adds a payment; it counts once the payee confirms.
- **Deleting:** a shared bucket goes once every member has asked (history wiped, row kept as `gone`). One of only this
  backup's users is deleted at once, as before. Archiving is per backup: out of the list, folded under it, still synced.
- **Anyone in it adds people** from their own list; nobody leaves (removing someone needs a new secret they lack and
  a way to tell everyone else; not built).
- **Old link-shared buckets** (a few hours old, test-only) stop being shared on upgrade.

## Checked

- Headless, a local backup server: Bru and Ana add each other by link; Bru makes "With Ana" shared with Ana; it
  appears for Ana, both reach the same secret. Bru +10.000 (theirs), Ana −4.000, Ana +2.000 given to the bucket:
  Bru 9.000, Ana −1.000; Who owes whom: Ana pays Bru 5.000; Ana marks it paid, Bru confirms: 4.000 each, on both.
  Bru gives 1.000 to the bucket; both ask to delete: gone on both.
- Three people: Bru shares "Trip" with Ana, later adds Cami (whom Ana never whitelisted); Ana writes under the old
  secret meanwhile. All three end with the same four entries and standings; Cami got Ana's share through the channel.
- `check:layout`; English and Spanish strings.

## Alternatives considered

- **Pairwise secrets only (X25519 between the maker and each person)** — not a secret of everyone's; a third person
  couldn't open what the second wrote.
- **Approval per join** — asked against: the list of keys is the approval.
- **Debts as their own table** — they're the bucket's history read differently; entries keep it append-only and
  conflict-free.

## Consequences

- A backup key change (new secret) changes the user's person key: people must add the new link, and shared buckets
  need sharing again. Not handled.
- Each channel and each bucket secret is a sponsored key on the server (100 per backup): a bucket uses one more per
  person joining.
- Spending written by someone who hasn't yet seen a new member is split without them.
- Android (format 12) stops syncing once someone is on the list; port queued in android/README.md.

## Open questions

- ~~Should only the bucket's maker add people?~~ No: anyone in it can, from their own list (the user, 2026-12-09).
