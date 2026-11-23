# Temp notes: Save doesn't wait for a picture being read; date fields take space and ':'

- **Date:** 2026-11-23
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Temp notes screen); requests in chat

## Context

1. On a slow connection, after taking or picking a picture, Save showed "…" for a while.
2. Typed date-and-time fields (Android, and the web on a phone) opened the number pad: no space, no ':'.

## Why Save waited

The picture is read and shrunk by the web engine (core.js `notePick`), and Save was disabled until it answered. That
engine is single-threaded and also runs the sync. Leaving the app for the camera or gallery starts a sync, and coming
back starts a check. Each sync downloads the whole backup and then parses, compares and merges about 2.4 MB of
JSON (about 0.4 s of CPU on the container's Node; more on a phone, plus IndexedDB and every open view re-rendering).
On a fast connection that work is done before you're back. On a slow one it lands right when the picture
arrives, and the picture waits behind it.

Ruled out on the emulator, behind a throttling proxy, in a separate debug install (`app.foodtracker.debug`, no
backup): the picture's own fetch is served from the app and took 2 ms even with 8 slow requests in flight, and the
whole pick was quick with no sync running. The engine's CPU share couldn't be reproduced with a real sync without
touching the real backup, so that part is inferred from the measurements above.

## Decision

- **Android:** a picked picture shows at once as "…"; Save stays enabled. Kotlin gives each picture its id
  (`makeId`'s format) and sends `notePick` and then `saveNote` straight away. In core.js, `saveNote` waits for its
  pictures (`picking`) before saving, so the save can't run too early. It's already queued in the engine, so
  closing the editor or leaving the screen can't drop it. A new note gets the time Save was tapped (`at`). A picture
  that can't be read is left out; the rest is saved and the error shown.
- **Web:** the same: pictures are shrunk one at a time behind, shown as "…", and the save awaits them.
- **Date and time fields:** the full keyboard, without caps or autocorrect (Android `KeyboardType.Ascii`, web
  `inputMode="text"`). Gboard's ?123 layer has the digits, '-', ':' and space together.
- **Debug builds** get `applicationIdSuffix ".debug"` (the FileProvider authority follows), so a test build
  installs beside the real app and never touches its data.

## Alternatives considered

- **Kotlin waits for the pictures, then saves** — the coroutine dies with the screen, and leaving right after
  Save would lose the note.
- **Phone keypad** — no ':'. **Auto-inserting the separators on the number pad** — fiddly with deleting and
  moving the cursor.

## Consequences

- The sync's CPU still holds up anything else the engine does meanwhile (views refreshing after you come back).
  Making sync cheaper (no full download when unchanged, merging off the main thread) is left for later.
- The barcode library declares CAMERA. If that permission was revoked, the Camera button can't open the camera
  (seen on the emulator). Not changed here.

## Verification

Web: headless Chromium, an 8 MB photo picked and Save clicked 5 ms later: the note was saved with the 0.7 MB
shrunk picture. An unreadable file: an alert, and the note saved without it. Android (the debug install): with the
engine blocked for 10 s, the picked picture showed "…" and Save was enabled. Save closed the editor, and the note was
saved with its picture and the time of the tap. The Body measurements time field: typed "2026-11-23 21:30" on Gboard,
accepted.
