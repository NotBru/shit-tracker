# Merge conflicts: the list shows temp notes and one-sided fields; devices send the server a copy

- **Date:** 2026-11-15
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Backup)

## Context

The phone (Android 0.2.4) showed "Merge conflict", but Backup listed no entries, so the conflict couldn't be picked
and syncing stopped. The conflicting row was a temp note: the log-food tool marked it done (`done: true`) while the
user added lines to it on the phone. A note that isn't done has no `done` field (notes.js `saveNote`).

Two bugs, both in the helpers the web and native lists share (screens/Backup.jsx):
- `TABLE_NAMES` had no `notes`: the entry's title was undefined, so native's `BackupConflict.title` (a required
  String) failed to decode.
- `shownValue(undefined)`: `JSON.stringify(undefined)` is undefined, and `.length` threw on a field one side lacks.

Native's `Conflicts` swallowed the failure (`runCatching … getOrDefault`) and showed an empty list. The web list would
have crashed instead.

The user also asked for a copy of the conflicting data to reach the server, at most 2 at a time, for debugging.

## Decision

- Notes are "Temp note" (es: "Nota temporal"), labelled by time and text; config rows by key. A field a side lacks
  shows "—".
- core.js `backupConflicts` builds each entry on its own: one that throws comes back as "Couldn't show this entry
  (…); its buttons still work" (the buttons go by position). Native shows "Couldn't list them: …" if the whole list
  fails, rather than nothing.
- **Conflict copies.** When a merge conflicts, backup.js `mergeIn` returns the merge's three sides (the base, this
  device's data before the merge's writes, the backup it got, with versions, the conflicts, `navigator.userAgent`).
  `sendConflictCopy` encrypts it like the backup and PUTs it to `/backup/<key>/conflicts/<id>`. This is best effort:
  a failed upload is only logged, and the conflict is shown either way. Web and native share backup.js. The
  log-food tool sends one on its own conflicts too.
- Server: `PUT`/`GET /backup/<key>/conflicts/<id>`, `GET /backup/<key>/conflicts` lists them (newest first). After
  each PUT, only the newest 2 by upload time are kept. A key change or `remove` drops them; `list` counts them.
- Tool: `food.mjs copies [<id>]` saves them to `.secrets/conflict-copies/` and prints each conflict's table, key and
  differing fields.
- Android 0.2.6.

## Alternatives considered

- **The existing files endpoint** (two fixed ids): no server change, but picking which slot to overwrite needs
  reading both. Its 10-day expiry also applies, and the cap is the client's to keep, not the server's.
- **Only this device's data**: debugging a three-way merge needs the base, and the backup moves on afterwards. All
  three gzip to about 200 KB with today's data (the upload limit is 4 MB).

## Consequences

- Checked with a local backup server: a real conflict in the web app (offline edit of a note while the tool marked
  it done) listed as the phone's did, now shown. The copy was uploaded and read back by `food.mjs copies`, and a third
  copy dropped the oldest. Native was checked on the emulator through a throwaway build with a demo list (view only),
  including an entry that throws.
- The production server gets the endpoints on the next push (deploy hook). Until then, uploads 404 and are skipped.
- The user's stuck note: the phone needs 0.2.6 to show it.
