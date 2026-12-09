# Money's password over Export and Import; Android 0.2.19 (password, in / out, green)

- **Date:** 2026-12-09
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Homescreen: top buttons, money; Bucket
  screen; Shared buckets); `TODOs.md`; `android/README.md` "Next port"

## Context

[money-todos](2026-12-09-money-todos.md) left the password a UI blocker and the storage open. Options were given in
chat: (1) keep the blocker and close its gaps, (2) encrypt the money under a key from the password, (3) plain but out
of the user's reach (not possible in a browser), (4) Android's keystore behind the phone's own lock. The user picked
(1): Export and Import behind it too, and everything ported. They also settled the open sharing question: anyone in a
bucket may add people from their own list, as it is (design.md already says so).

## Decision

- **Export and Import (web).** Home.jsx `DataMenu` asks before either when any user's Money is locked (`lockedOf`
  in moneyLock.js). The files hold every user's money, not only the current one's. `DataLockSheet` has one box per
  such user, each named when the app has several users. A wrong one says so under its box. Giving them doesn't open
  Money: they only let this export or import through. `onDone` runs inside the tap, so Import's file picker still
  opens.
- **Android, the same through core.js.** The lock lives in the web app (moneyLock.js in the WebView), so both share
  one state.
  - The money views (`home`'s money, `bucketScreen`, `moneyPeople`, `personIntro`) come back as
    `{locked, hasLock}` with nothing of the money while it's locked.
  - bridge.js re-runs its watches on `onLockChange`, since unlocking isn't a database change.
  - New calls: `moneyUnlock`, `lockMoney`, `setMoneyPassword`, `moneyPasswordSheet`, `dataLocks`, `dataUnlock`.
  - `setTracker` locks unless it's money: the web's Home effect doesn't run under native screens.
  - `MainActivity.onStop` calls `lockMoney`. That includes the system's file pickers (Export's save, Import's open),
    so Money asks again after them.
- **Kotlin.**
  - `LockBox` (focused password box, "Wrong password.") shows in place of the Money tab, without ± and ⇄.
  - `LockedScreen` ("Money" plus the box) shows for a bucket, People or a person link. A person link asks its intro
    again once opened.
  - The new sheets are `PasswordSheet` and `DataLockSheet`.
  - `TextBox` has a `password` mode: dots, and the keyboard's password type with no autocorrect.
- **Snapshots.** The views kept for the next start (`Snapshots`) are saved locked when they have `hasLock`, so a cold
  start shows nothing before core.js answers. Homescreen snapshots from 0.2.18 have no `hasLock` and load as locked,
  once.
- **In / out, green.** `BucketScreen` has "+ in" and "− out" side by side, each opening `EntrySheet` on its side
  (`startSign`). Amounts carry `pos` and `neg` (signClass) and are drawn green or red, including each person's share,
  now a list of amounts instead of one string.
- **Crash fixed.** A sheet opened from inside the Money tab's scrolling list crashed with "measured with an infinity
  maximum height". This was already true of "+ add bucket" in 0.2.18. MoneyHome now asks the homescreen to open
  "bucket" or "password", drawn outside the scroll like ± and ⇄. `DataLockSheet` is drawn by `HomeScreen` too, not
  inside the top bar.

## Checked

- **Web, headless Chromium.**
  - No password: Export downloads at once.
  - Two locked users: two named boxes, and no download before they're given. A wrong one is flagged under Ana's
    box; the right ones download, and Money stays locked.
  - Bru's Money opened: only Ana's box. Import: asks, then the file picker opens. Cancel: nothing.
  - Spanish texts. `check:layout` and the i18n check pass.
- **Emulator, throwaway `app.shittracker.scratch` build** (uninstalled after).
  - Green and red balances and shares. "+ in" opens Money in; "− out" opens Money out.
  - Setting the password: differing passwords refused, then set, and Money stays open.
  - Food → Money: locked, no ± or ⇄. A wrong password says so; the right one opens.
  - A bucket, the app to the background, back: "Money" and the box; unlocking there shows the bucket.
  - Export: straight to the save screen while open. Locked: asks "Bru’s password", a wrong one is flagged, the
    right one opens the save screen. Import asks too.
  - "+ add bucket" opens. A cold start shows the box; the saved snapshot's money is `{locked, hasLock}` only.
  - Removing the password works. The Spanish texts show.
- **Real `.debug` app.** Only looked at: it starts on 0.2.19.

## Consequences

- It's still only a blocker: the money is plain in IndexedDB, the backup, the snapshots of a Money view without a
  password, and the export.
- Restore from the Backup screen isn't behind it. It replaces the data with the backup's, which carries the password.
