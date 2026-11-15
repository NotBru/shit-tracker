# Android port: the native screens in Spanish, with the homescreen's EN | ES button

- **Date:** 2026-11-15
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (homescreen buttons: language; Android app)

## Context

Asked: after the merge-conflict fix ([conflict-list-copies](2026-11-15-conflict-list-copies.md)), check every gap
between the web app and the Android one and port what's missing.

How it was checked:
- What changed in the web screens since the last port (Android 0.2.5, e05e54b):
  - Spanish and the language button (9d859c5, 25f6594): not ported.
  - The pie's dashed edges (4b54771): ported at the time.
  - Open Food Facts' impossible values (b139005): in external.js, which native already gets through core.js.
- Every text the web screens pass to `t()` that appears nowhere in Kotlin or core.js. Besides Spanish, these were all
  tooltips and aria labels (no native equivalent) or texts that core.js formats itself. No feature was missing.

[spanish](2026-11-12-spanish.md) left the native screens in English: Kotlin's texts were literals, and core.js
formatted its own in English.

## Decision

- **core.js:** every text it formats goes through i18n.js `t()` / `plural()` with the web screen's own English key, so
  es.js translates web and native alike. bridge.js sets the language from the config before every view it runs.
  Reading the config inside the live query means each view re-runs when the language changes.
- **Kotlin:** `tr(text, vars…)` and `trPlural` (`ui/I18n.kt`) look the text up in a dictionary held as Compose
  state, so a switch redraws everything. App.kt watches core.js `language` ({lang, label, strings}: es.js, or
  nothing in English) and stores it; the snapshot draws the last one at once on start. About 400 Kotlin texts were
  wrapped. Composed ones became the web's templates (`tr("Remove {name}", "name" to …)`; the OFF credit and
  "From {source}" are split around their link). Where native's wording had drifted from the web's, the web's key
  was taken (e.g. "an invite code", “Merge conflict”).
- **The language button** sits left of Config, compact, and shows EN or ES; a tap calls core.js `nextLanguage`,
  which saves the device's `language` config row. That row isn't synced, so the switch stays on this device.
- New es.js texts for what only native says: errors (couldn't save, open, search, read the file; export), "Use
  “{name}”" (the body-name prompt), Starting…, Search…, Note, Continue, Change, Forget, Backup secret.
- Small gaps found on the way:
  - Native capitalised only the window name's first word; the web capitalises each.
  - Import/Export databases now wrap onto two lines (PillButton `maxLines`), as "Importar bases de datos" doesn't
    fit on one.
  - Explore's "user" database is labelled "propios".
  - A target's "vigente"/"próximo" tag comes as `tagText`.
- **Web fixes found on the way:** Users' "N consumptions" and notes' "N days left" / "goes today" (notes.js
  `leftText`) weren't translated on the web either.
- Android 0.2.7.

## Alternatives considered

- **Android string resources (strings.xml, values-es):** they follow the phone's locale, not the app's own switch
  (which is per device and shared with the web screens in the WebView), and would be a second copy of es.js.
- **Ids instead of English keys:** rejected for the web already ([spanish](2026-11-12-spanish.md)); the same keys
  let one dictionary serve both.

## Consequences

- Checked:
  - Every core.js view run in Spanish in headless Chromium (no errors, nothing left in English but data).
  - i18n-check: 401 texts, 0 missing.
  - A scan of Kotlin's `tr()` keys against es.js: 0 missing.
  - On the emulator in Spanish: home and its menus, consumptions, consumption info and the delete question,
    targets, body, notes, foods, a food's editor, a new food, Config, users, backup, breakdown, graphs, explore, Open
    Food Facts. The switch works live both ways; the emulator was left in English, and nothing was saved there but
    the device's language.
- Not translated: data (food names typed or from OFF, attributes, units), the backup's conflict field names (the
  data's keys), log texts.
- A new native text needs `tr()` and, if the web doesn't have it, its es.js line (android/README, Re-porting).
