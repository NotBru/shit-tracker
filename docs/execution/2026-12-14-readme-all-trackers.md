# README and app descriptions: every tracker, not only food

- **Date:** 2026-12-14
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (UI: trackers; Users screen)

## Context

Bru: update the README and every text that still describes the app as only a nutrient tracker.

## Decision

- `README.md`: the intro names food and nutrients, body, exercise and money; "no sync" dropped (the backup syncs
  devices). "What it does": the tracker dropdown, food's bullets nested under Food, then Body, Exercise, Money, Temp
  notes and Users (what's shared, what's per user). The dashboard's windows corrected while there (daily, last 7, last
  30: weekly and monthly were removed on 2026-12-04). Repository layout: the other trackers' modules, `android/` and
  `.claude/skills/`.
- Web manifest `short_name`: "Shit Tracker" (was "Food", the name under the installed PWA's icon).
- F-Droid metadata: summary and description name every tracker. The signed repo index (`android/fdroid/repo/index*`)
  still has the old text until the next `publish.sh`, which regenerates it; not re-signed for this alone.
- `design.md` Users screen: what belongs to the user listed in full (sets, exercise targets, sessions, people;
  buckets their owners'; exercises shared), checked against `db.js`.
- Left as they are: code comments saying "the food tracker" (they mean that tab), and the stored `food-tracker`
  names ([rename-shit-tracker](2026-12-03-rename-shit-tracker.md)).
