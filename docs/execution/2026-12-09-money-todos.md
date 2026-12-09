# Money: in and out apart, green balances, a password before Money shows

- **Date:** 2026-12-09
- **Status:** accepted; the storage was decided in [money-password-0.2.19](2026-12-09-money-password-0.2.19.md)
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money; Bucket screen);
  `TODOs.md`

## Context

Three queued TODOs: "+ in or out" split into in (left) and out (right); positive balances green; a user-set password
before the Money tab shows, each time. For the password the user asked for a UI blocker only for now, and options on
how to handle it (encrypt, or keep the plain data away from the user) once everything else is done.

## Decision

- **In / out.** The bucket screen's "+ in or out" row is two dashed buttons side by side: "+ in", "− out". Each opens
  the entry sheet with its side picked (`EntrySheet`'s `sign`). The sheet keeps its toggle. The homescreen's ± button
  stays one: it's an icon, not the "+ in or out" row.
- **Green.** `signClass(v)`: `pos` from 0.005 up, `neg` from −0.005 down, so a rounding speck is neither. It applies to
  bucket cards, a bucket's totals, and each person's share. Green is `--kcal`, red `--prot`, as the history's deltas.
- **Password (moneyLock.js).**
  - Stored on the user's row as `moneyLock: {salt, hash}`, so it syncs and every device asks for the same one. The
    hash is SHA-256 over salt and password, iterated 20,000 times (about 60 ms). It's written in plain JS because the
    dev server (http on 172.17.0.3) has no WebCrypto; checked against Node's SHA-256.
  - `MoneyGate` wraps the Money tab (buckets and the ± / ⇄ buttons) and the `/bucket/:id`, `/people` and `/person`
    routes. Locked, a route shows only "Money" as its title, not the bucket's name.
  - It stays unlocked in memory for the current user until Money is left: another tracker picked (Home's effect), the
    page hidden (`visibilitychange`), or a reload.
  - Set, change or remove it from the Money home: "Set a password" / "Change the password". Leaving both boxes empty
    removes it. Changing it doesn't ask for the old one, since Money is already open to whoever is changing it.
- **Checked** in headless Chromium:
  - colours (18,000 green, −2,000 red, 0 USD plain; shares green and red);
  - "+ in" opens Money in, "− out" opens Money out;
  - mismatched passwords refused; locked after food → money;
  - a wrong password says so, the right one opens, and buckets stay open;
  - hiding the page locks a bucket's screen; a reload locks People;
  - removing it works; the Spanish texts.
  - `check:layout` passes.

## Consequences

- Only a blocker: the money is in IndexedDB and the backup as before, readable with devtools or an export. Export and
  Import weren't behind the password (they are since [money-password-0.2.19](2026-12-09-money-password-0.2.19.md)).
- A forgotten password has no way out in the app yet. Nothing is lost: it's on the user's row and can be removed
  there.
- Android 0.2.18's native Money screens don't ask yet (queued in `android/README.md` "Next port").

## Open questions

- ~~How to hold the money: encrypted under the password, or plain but out of the user's reach.~~ Options given in chat
  on 2026-12-09; the user picked the screen blocker, with Export and Import behind it too
  ([money-password-0.2.19](2026-12-09-money-password-0.2.19.md)).
