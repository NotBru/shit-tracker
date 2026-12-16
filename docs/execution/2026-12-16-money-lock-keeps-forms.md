# Money's password asked again keeps what was being typed

- **Date:** 2026-12-16
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: money, the password)

## Context

Bru's note: with Money blocked by its password again after swapping apps, a form being filled in (a −, to copy a
price from elsewhere) was gone. MoneyGate swapped its children for the password box, so every sheet unmounted with
its form; on Android the money branch (HomeScreen.kt) and BucketScreen left the composition the same way.

## Decision

- **Web:** MoneyGate keeps its children mounted once Money was opened for that user on this screen, in a
  `display: contents` div that is `hidden` while the password is asked; the box shows above it. Never opened: nothing
  of Money is mounted, as before. Leaving Money (another tracker) still unmounts it, so its sheets go, as the lock
  meant.
- **Android:** a native `MoneyGate` (MoneyScreens.kt): once open, the content stays composed under an opaque box
  with the password (no semantics, taps absorbed). The homescreen and BucketScreen keep the last view they had while
  open (core.js sends only `locked` while it's asked), read outside the gate's lambda so a new view recomposes it.
  People and Add someone already kept their typed text (it lives above their early return).
- The amounts' eyes still close when Money locks (moneyLock.js `lock`); the kept screens show them hidden once open.

## Alternatives considered

- **Saving the forms' state somewhere (moneyLock.js, a draft row)** — each sheet would need it; keeping them mounted
  covers every sheet (entry, move, budget, bucket, gift, view, password) at once.
- **Not locking while a sheet is open** — weakens the password for exactly what it hides.

## Consequences

While locked, the kept screens are still in the page (hidden) and in memory: the password was only ever a blocker
in the UI (design.md), and the data is in the database anyway. On Android, Back on the password box goes to the
hidden sheet (closes it) before leaving.

Checked: headless Chromium, 390 wide: Money out with amount and note typed, the app hidden and shown: only the
password box; unlocked: the sheet with the same amount and note. Android: on the emulator (Android 0.2.27).
