# Backup inbox removed (Android 0.2.8)

- **Date:** 2026-11-16
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Backup)
- **Builds on:** [log-food](2026-10-27-log-food.md), [log-food-sync](2026-10-29-log-food-sync.md)

## Context

The inbox (`/backup/<key>/inbox`) was how the first log-food tool pushed entries, before devices merged each other's
changes. Since [log-food-sync](2026-10-29-log-food-sync.md) the tool syncs as a device, and the inbox stayed only for
batches an older tool might have left there. The user: "Remove the inbox. It's no longer needed and I'm basically the
only user". The production inbox was empty (`food.mjs inbox`) before removing it.

## Decision

- Removed everywhere:
  - The server: the inbox's endpoint, file and meta fields, and its note in `list`.
  - The app: backup.js `pullInbox` and its call before each sync, and the Backup screen's "Took in N consumptions"
    line, on the web and native, with their es.js texts.
  - The log-food tool: the `inbox` command and the sync's inbox notice.
  - The docs: README and design.md.
- A request for an unknown path under a key (`/backup/<key>/<x>`, not POST) is now 404 "Not found." instead of 405.
  Apps from before 0.2.8 still ask for `/inbox` before every sync and read a 404 as an empty inbox, so they keep
  syncing until updated.
- Android 0.2.8.

## Consequences

- Checked against a local server: `/inbox` answers 404 to GET, PUT and DELETE; register, upload, download and
  conflict copies still work. The tool syncs with production. The web build and the Android release build compile.
- Not looked at on the emulator (it wasn't running). The Backup screen just loses one muted line.
- A device's saved backup state may still hold an old `inbox` field; nothing reads it.
