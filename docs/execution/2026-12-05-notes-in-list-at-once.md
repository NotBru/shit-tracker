# Temp notes: a saved note is in the list at once ("saving…")

- **Date:** 2026-12-05
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Temp notes screen); TODO in `TODOs.md`

## Context

Save closes the editor at once, even with a picture still being read
([note-pictures-save](2026-11-23-note-pictures-save.md)). But the note was only stored once all its pictures were
shrunk, so the list didn't show it until then. On Android that can take a while: the web engine shrinks pictures and
also runs the sync that starts when you come back from the camera.

## Decision

- The database writes stay as they were: a note is stored with its pictures, in one transaction, so it never names a
  picture that isn't stored yet (other devices would get 404s and stop asking for it until the app is reopened, and the
  log-food skill would read a note without its picture).
- The list shows a note being saved from memory, until the stored note replaces it: same time, text and pictures. A
  picture still being read shows "…". "saving…" takes the place of "N days left". There's no tap or 🗑 on it while it
  saves. An edited note being saved shows in place of its stored row.
- A new note gets its id when Save is tapped (`makeId`'s format), so the list can tell when the stored one has arrived.
- **Web** (Notes.jsx): a module-level map. An entry leaves once the save is done and the list has the note (or has
  been read since the save), or 2 s after the save as a fallback. It leaves at once if nothing could be saved.
- **Android** (NotesScreen.kt `SavingNotes`): a process-wide list, and the saves run in its own scope. The list is
  drawn natively, and the engine may be busy, so the pending row can't come from core.js. An entry leaves when the
  view's row for its id differs from the note as it was opened (a new note: when the row is there). It also leaves
  2 s after the reply, or 0.5 s after a failure. Leaving the screen and coming back still shows it.

## Alternatives considered

- **Store the note first, add each picture as it's shrunk.** This shows the note in the list straight from the
  database, but a sync in between would upload a note without its pictures (or with no text and no pictures), and an
  edit in between would race with the additions.
- **Store the note naming pictures that aren't stored yet.** This breaks the invariant above.
- **Pending rows from core.js (Android).** That's the busy engine the fix is waiting on.

## Verification

Web, in headless Chromium with the CPU throttled 20×: a 6000×4500 JPEG picked and Save clicked. After 100 ms the list
showed the note "saving…" with "…" for the picture. After 6 s it showed the stored note with the picture, "7 days
left". An edit that adds a picture behaved the same.

Android, the debug install (its own data, no backup), the web engine blocked for 15 s through WebView devtools: a
camera shot, then Save. The list showed the note at once, "saving…", with the earlier picture and "…" for the new
one. Once the engine was free it became the stored note with both pictures. An edit wasn't checked on Android.
