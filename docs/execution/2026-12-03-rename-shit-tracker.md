# Renamed to shit-tracker

- **Date:** 2026-12-03
- **Status:** accepted; stored names superseded by [rename-stored-names](2026-12-03-rename-stored-names.md)
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md)

## Context

Bru: rename the app to shit-tracker everywhere (git repo, GitHub repo, web app, Android app).

## Decision

- Shown name "Shit Tracker" (page title, web manifest, Android label, F-Droid repo and listing, READMEs); package
  and container names `shit-tracker` (package.json, `serve.sh`'s Docker container, the emulator's AVD, exports'
  filenames, the Open Food Facts `app_name`); the log-food tool's env vars `SHIT_TRACKER_URL`/`_SECRET`.
- Android: `applicationId`, namespace and Kotlin package `app.shittracker` (Bru's choice over keeping the ID). Android
  sees a new app: it's installed next to the old one, gets the backup secret, syncs, then the old one is uninstalled.
  The F-Droid repo now lists only `app.shittracker` (0.2.10, versionCode 12); the old `app.foodtracker` APKs were
  moved out of `android/fdroid/{repo,archive}` to `dont-commit/fdroid-app.foodtracker/`.
- Kept under the old name, with a comment each, because renaming loses or splits data: the IndexedDB
  (`food-tracker`: every browser would start empty), the backup protocol prefix `food-tracker-backup/1` (it keys
  every backup), the export/backup format's `app: 'food-tracker'` and the conflict copies' `food-tracker-conflict`,
  the service worker's cache (`food-tracker-v1`: a new name starts with nothing cached, so offline would fail once),
  and the release key's alias in `.secrets/` (inside the keystore, not seen by anyone).
- The server keeps `track-shit` (domain, `/srv/track-shit`, images, backup volume): Bru's choice.
- Past execution log entries keep the old name.

## Alternatives considered

- **Keep `app.foodtracker` as the Android ID** — updates in place, but the ID would keep the old name.
- **Rename the stored identifiers with a migration** (copy the IndexedDB, accept both export tags, a v2 backup
  prefix) — a lot of code and risk for names no one sees.

## Consequences

- The GitHub repo is renamed by hand (Settings → Repository name), then `origin` set to `NotBru/shit-tracker` on
  the laptop (the container can't write `.git/config`); GitHub redirects the old URL meanwhile.
- On the host: `docker rm -f food-tracker` once (the old dev-server container holds port 5173), and the AVD renamed
  to `shit-tracker`.
