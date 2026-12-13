# A note's new picture deleted by a sync's clean-up

- **Date:** 2026-12-13
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (temp notes: text and pictures, synced)

## Context

Bru's temp note of 2026-12-12 21:09: "Claude yo, this picture didn't upload fix this shit". The note named its
picture (`photo-1797120584532.jpg`), but the picture was on no device and never reached the server; the next note's
picture (21:14) synced fine, so the phone didn't hold it waiting to upload either: it was gone from the phone.

`dropUnusedFiles` (db.js) deleted the pictures no note names in three steps outside a transaction: read the notes,
read the pictures' ids, delete. Every sync runs it first (backup.js `pushFiles`, `pullFiles`), and syncs come every
few seconds. A note saved with a new picture between the first two reads (`saveNote` writes picture and note in one
transaction) left its picture in the second read but not the first: deleted as unused, the note kept naming it.
Reproduced in Chromium: a clean-up overlapping a save lost the picture 200 times out of 300.

## Decision

`dropUnusedFiles` runs in one read-write transaction over `notes` and `files`, so a save comes wholly before or after
it. The same test: 0 lost out of 300; unused pictures are still dropped, and a deleted note's with it. No caller runs
it inside another transaction.

## Consequences

- The 21:09 picture can't be recovered: the phone's copy was deleted, and the camera's shot is removed from the app's
  cache at the next photo (MainActivity `launchCamera`). The pizza slice it showed was logged from Bru's answer.
- The Android app runs this code (core.js → notes.js, backup.js): the fix reaches the phone with the next build.
