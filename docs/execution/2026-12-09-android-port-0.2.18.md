# Android 0.2.18: the exercise dashboard, Money (buckets, sheets, shared buckets, people)

- **Date:** 2026-12-09
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Android app; Homescreen: exercise,
  money; Money); `android/README.md` "Next port"

## Context

"Next port" after the web changes of 2026-12-08: Body's new name,
[exercise-dashboard](2026-12-08-exercise-dashboard.md), [money](2026-12-08-money.md) and
[shared-buckets](2026-12-08-shared-buckets.md). The 0.2.17 app stopped syncing once a backup held people (format 12).

## Decision

- **Logic stays in the web app.** The new core.js views reuse the web's functions: `loadExerciseDash`, money.js
  (standings, settlement, gifts, payments, archive, delete by agreement), moneyShare.js (`syncShared`). Money.jsx
  exports what the native screens need to show the same text: `historyLine` (a history row's delta, what, price, meta,
  cancel state), `markText`, `pendingPayments`, `personFrom`. ExerciseDash.jsx exports `DEFAULT_STOP`, `signed`,
  `when`.
- **Exercise tab.** `home` carries `exercise` (the dashboard's cards). `ui/ExerciseDash.kt` draws each card's
  prev → last table and the folded Trend: attribute picker, span slider, a Canvas chart (average in the text colour,
  max in mustard), as the web. The trend asks `exerciseTrend(exerciseId, key, stop)` when the picker or slider moves.
- **Money tab.** `home` carries `money` (bucket cards, archived count). + / ✎ become ± (entry sheet) and ⇄ (move
  sheet), with their own icons. The sheets get their buckets and defaults from `moneySheets(bucketId)`. The move's
  price row (`movePreview`, `moveSwap`) is worked out in core.js, so its rounding is the web's.
- **Bucket, People, Person routes.** `/bucket/:id` watches `bucketScreen`. A bucket that's gone comes back as
  `{id, missing}` rather than null, since null means still loading. `/people` watches `moneyPeople`. `/person` (a
  person link opened on the phone) asks `personIntro`. The person QR reuses the Backup screen's `Qr`, now public.
- **Sync.** `rememberMoneySync` calls `moneySync` every 20 s while a money screen is shown, as the web's interval.
- **Questions asked natively.** `removeBucket` and `removePerson` take `question = null` to skip `confirm()`. Kotlin
  asks with its own dialog, as with the exercise deletes.
- **Web fix found while porting.** The price swap showed "0" for small prices (`money(1/p)` rounds to the currency).
  `typedNumber` (6 significant digits) now gives e.g. 0.000833333, on the web too.

## Checked

On the emulator, in a throwaway `app.shittracker.scratch` build seeded with five bench sessions and three buckets
(the real `.debug` app was only looked at). Exercise card and trend chart. Money home. An entry through ± (shares
moved by half each). Who owes whom (Ana pays Bru 30,000, then 25,000 after a 10,000 gift). Cancelling an unsynced
entry (removed). The editor, Archive (folded "Archived (1)"). A move USD → ARS at 1 USD = 1200 ARS (60,000).
People, adding by a `#/person` link. Not seen: "Your link" with its QR, since neither app had a backup set up.

## Consequences

- Once 0.2.18 is installed, the phone syncs again with backups that hold people.
- Testing on the emulator went through the WebView's devtools socket (`webview_devtools_remote_<pid>`, adb-forwarded)
  to import seed data and switch trackers. The native bridge's replies can't be read that way (a Java object), but
  `core.call` still runs.
