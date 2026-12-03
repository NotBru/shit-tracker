# Renamed to shit-tracker: the browser's stored names too (Android 0.2.11)

- **Date:** 2026-12-03
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md)

## Context

[rename-shit-tracker](2026-12-03-rename-shit-tracker.md) kept the stored names under `food-tracker`. Bru: have the
browser rename them, so an update finishes the rename.

## Decision

- **IndexedDB** `shit-tracker`. On launch, before anything reads it (Dexie's `ready`), a `food-tracker` database is
  opened with the same schema (so an old one is upgraded first: the versions are recorded and applied to both),
  copied table by table in one transaction, marked done in localStorage, and deleted. The mark keeps a deletion still
  pending (another tab holding the old one; Dexie closes it there) from copying it over newer data later.
- **Service worker cache** `shit-tracker-v1`: on activation, before it takes requests, the `food-tracker-v1` entries
  the new cache lacks are copied in and the old cache deleted, so the first launch after works offline.
- **Exports and the backup's data** say `app: 'shit-tracker'`; imports take either. Sync at format 9 never reads the
  tag, so older apps keep syncing.
- **Conflict copies** say `shit-tracker-conflict` (nothing reads it).
- Tested in headless Chromium: data (including a note's picture) seeded by the previous commit's code moves over, the
  old database is gone, a reload doesn't copy again; an old database at v17 is upgraded to v18 on the way; the cache
  moves and the app opens offline right after.
- Android: 0.2.11 (13) published; its WebView has nothing under the old name (a new app ID).

## Still under the old name

- The backup protocol's `food-tracker-backup/1`: the keys derive from it (the backup's name on the server, its
  signatures, the encryption), so renaming it is a new backup, moved by every client with its files and conflict
  copies, and the server taking both. Left as is unless Bru asks.
- The release key's alias in `.secrets/`.

## Consequences

The move code can go once every browser has opened a version with it.
