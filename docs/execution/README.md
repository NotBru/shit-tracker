# Execution log

Written by Claude (and other agents) while doing the work. Records *how* the
instructions in `docs/instructions/` were carried out and *why* choices were made.
Humans read and may comment, but direction belongs in `docs/instructions/`.

## What goes here

- Design decisions and the alternatives considered
- Assumptions made where instructions were silent or ambiguous
- Open questions for humans
- Notable deviations from instructions, with justification

## Conventions

- One file per decision or work session: `YYYY-MM-DD-short-slug.md`
  (e.g. `2026-10-15-database-choice.md`). Copy `_template.md` to start.
- Entries are append-only in spirit: if a decision is reversed, write a new entry and
  set the old one's status to `superseded by <file>` rather than rewriting history.
- Always link the instruction file(s) the entry serves.
- Add each entry to the index below, newest first.

## Index

| Date | Entry | Status |
|------|-------|--------|
| 2026-12-20 | [The TUI: what the apps had that it hadn't](2026-12-20-tui-parity.md) | accepted |
| 2026-12-19 | [The TUI: every screen](2026-12-19-tui-every-screen.md) | accepted |
| 2026-12-19 | [A TUI: the web app's logic in Node, labels after Esc](2026-12-19-tui.md) | accepted |
| 2026-12-16 | [Android 0.2.27: Money kept under its password, exercise compared by week or month, food first](2026-12-16-android-0.2.27.md) | accepted |
| 2026-12-16 | [Exercise dashboard: compared by session, week or month](2026-12-16-exercise-compare-by.md) | accepted |
| 2026-12-16 | [Money's password asked again keeps what was being typed](2026-12-16-money-lock-keeps-forms.md) | accepted |
| 2026-12-14 | [Money out: a food found before its category](2026-12-14-money-food-first.md) | accepted |
| 2026-12-14 | [README and app descriptions: every tracker, not only food](2026-12-14-readme-all-trackers.md) | accepted |
| 2026-12-14 | [Android 0.2.26: Foods made, paid back, spending eye, best sets](2026-12-14-android-0.2.26.md) | accepted |
| 2026-12-14 | [Foods made by the user: "Food (luxuroid)"](2026-12-14-food-categories-made.md) | accepted |
| 2026-12-14 | [Money in that pays back a category; a category's entries of one what merged](2026-12-14-money-paid-back.md) | accepted |
| 2026-12-14 | [Money: the spending card's eye, its entries by amount, concoctions last in the money picker](2026-12-14-spending-eye.md) | accepted |
| 2026-12-13 | [Exercise dashboard: best sets by vector, average and std](2026-12-13-exercise-best-sets.md) | accepted |
| 2026-12-13 | [Android 0.2.25: spend categories, pre-filled consumptions, spending details](2026-12-13-android-0.2.25.md) | accepted |
| 2026-12-13 | [Food (outside) / Food (homemade), consumptions pre-filled, a "what", spending details](2026-12-13-food-spend-categories.md) | accepted |
| 2026-12-13 | [A note's new picture deleted by a sync's clean-up](2026-12-13-note-picture-lost.md) | accepted |
| 2026-12-12 | [Food searches faster (typing in the food box)](2026-12-12-food-search-speed.md) | accepted |
| 2026-12-12 | [Android 0.2.24: spending by category, runway, opening balances, editable entries](2026-12-12-android-0.2.24.md) | accepted |
| 2026-12-12 | [Money: spending by category, runway, opening balances, editable entries](2026-12-12-money-runway.md) | accepted |
| 2026-12-11 | [Android 0.2.23: money categories, exchanges, eyes, budgets; the food picked shows](2026-12-11-android-0.2.23.md) | accepted |
| 2026-12-11 | [Money: budgets ("default alive"), amounts behind eyes, buckets by weekly use](2026-12-11-money-budgets.md) | accepted |
| 2026-12-11 | [The logging skill logs anything: log-shit (money, sets, sessions)](2026-12-11-log-shit.md) | accepted |
| 2026-12-10 | [Moves within one bucket: exchanges](2026-12-10-same-bucket-exchange.md) | accepted |
| 2026-12-10 | [Money out: a category and an item, Food built in](2026-12-10-money-categories.md) | accepted |
| 2026-12-09 | [Android 0.2.22: session effort and load](2026-12-09-android-0.2.22.md) | accepted |
| 2026-12-09 | [Session effort and load](2026-12-09-session-effort.md) | accepted |
| 2026-12-09 | [Android 0.2.21: CIQUAL's below-limit EPA and DHA](2026-12-09-android-0.2.21.md) | accepted |
| 2026-12-09 | [CIQUAL: EPA and DHA below the limit filled in from measured values](2026-12-09-epa-dha-below-limit.md) | accepted |
| 2026-12-09 | [Android 0.2.20: omega-3 in mg, EPA + DHA, small amounts' decimals](2026-12-09-android-0.2.20.md) | accepted |
| 2026-12-09 | [Omega-3 in mg, EPA + DHA apart, CIQUAL's omega-3 rebuilt](2026-12-09-omega3-mg-epa-dha.md) | accepted |
| 2026-12-09 | [Small amounts keep their decimals (graphs, dashboard bars, target labels)](2026-12-09-small-amounts-decimals.md) | accepted |
| 2026-12-09 | [Money's password over Export and Import; Android 0.2.19 (password, in / out, green)](2026-12-09-money-password-0.2.19.md) | accepted |
| 2026-12-09 | [Money: in and out apart, green balances, a password before Money shows](2026-12-09-money-todos.md) | accepted |
| 2026-12-09 | [Android 0.2.18: the exercise dashboard, Money (buckets, sheets, shared buckets, people)](2026-12-09-android-port-0.2.18.md) | accepted |
| 2026-12-08 | [Shared buckets: people's keys, a secret from everyone's shares, who owes whom](2026-12-08-shared-buckets.md) | accepted |
| 2026-12-08 | [Money: buckets, their history, shared buckets](2026-12-08-money.md) | accepted; shared buckets superseded by [shared-buckets](2026-12-08-shared-buckets.md) |
| 2026-12-08 | [Exercise dashboard: last two sessions compared, trend folded](2026-12-08-exercise-dashboard.md) | accepted |
| 2026-12-08 | [Queued TODOs: explore on a phone, fat and carbs' colours, sets' timeline (Android 0.2.16, 0.2.17)](2026-12-08-queued-todos.md) | accepted |
| 2026-12-08 | [Sessions: a form with start and end, a screen under + and ✎ (Android 0.2.15)](2026-12-08-sessions-screen.md) | accepted |
| 2026-12-08 | [Exercise sessions; the Sets screen grouped by session, exercise and values (Android 0.2.14)](2026-12-08-exercise-sessions.md) | accepted; the button superseded by [sessions-screen](2026-12-08-sessions-screen.md) |
| 2026-12-08 | [Sheets on a phone: over what's visible, buttons always in sight; `npm run check:layout`](2026-12-08-sheets-keyboard.md) | accepted |
| 2026-12-08 | [Exercise databases built: gym, calisthenics, cardio; Android 0.2.13](2026-12-08-exercise-databases-built.md) | accepted |
| 2026-12-08 | [log-food skill: no close match means looking it up, not a stand-in at ε 20 %](2026-12-08-log-food-look-up-no-default-eps.md) | accepted |
| 2026-12-05 | [Sets: an effort at failure (RIR 0, RPE 10) is exact](2026-12-05-effort-at-failure-exact.md) | accepted |
| 2026-12-05 | [Temp notes: a saved note is in the list at once ("saving…")](2026-12-05-notes-in-list-at-once.md) | accepted |
| 2026-12-05 | [Android: the Camera button asks for the back camera](2026-12-05-android-back-camera.md) | accepted |
| 2026-12-05 | [Android: "+ add unit", "+ measurement", "+ add component" put the cursor in the new row](2026-12-05-android-add-row-cursor.md) | accepted |
| 2026-12-05 | [Exercise databases: gym, calisthenics, cardio](2026-12-05-exercise-databases.md) | accepted; built in [exercise-databases-built](2026-12-08-exercise-databases-built.md) |
| 2026-12-05 | [Android 0.2.12: trackers, action buttons, 🗑 on lists, the exercise tracker, the secret's QR, nutrients' ±](2026-12-05-android-port-0.2.12.md) | accepted |
| 2026-12-04 | [Exercise tracker: exercises, sets, targets with formulas](2026-12-04-exercise-tracker.md) | accepted |
| 2026-12-04 | [A trash button on every list entry](2026-12-04-list-trash.md) | accepted |
| 2026-12-04 | [Homescreen: add, modify and analysis buttons; body measurements their own tracker](2026-12-04-action-buttons.md) | accepted |
| 2026-12-04 | [Trackers: a dropdown on the homescreen, everything so far is food's](2026-12-04-tracker-dropdown.md) | accepted |
| 2026-12-03 | [Seaweed: its own error class, iodine at CV 0.6 (kombu's spread between products)](2026-12-03-seaweed-iodine-cv.md) | accepted |
| 2026-12-03 | [Renamed to shit-tracker: the browser's stored names too (Android 0.2.11)](2026-12-03-rename-stored-names.md) | accepted |
| 2026-12-03 | [Renamed to shit-tracker; Android `app.shittracker` (0.2.10); stored identifiers keep the old name](2026-12-03-rename-shit-tracker.md) | accepted; stored names superseded by [rename-stored-names](2026-12-03-rename-stored-names.md) |
| 2026-12-01 | [log-food skill: a known product's label is searched on the web first](2026-12-01-log-food-search-label-first.md) | accepted |
| 2026-11-25 | [Own foods: the filled-in nutrients removed, labels re-entered as printed](2026-11-25-own-foods-fills-removed.md) | accepted |
| 2026-11-25 | [The log-food tool in the repo; nutrients with their digits' Δ, never filled in](2026-11-25-log-food-tool.md) | accepted |
| 2026-11-23 | [Temp notes: Save doesn't wait for a picture being read; date fields take space and ':' (Android 0.2.10)](2026-11-23-note-pictures-save.md) | accepted |
| 2026-11-23 | [A typed 0 is exact: no rounding error (Android 0.2.9)](2026-11-23-typed-zero-exact.md) | accepted |
| 2026-11-16 | [Backup inbox removed (Android 0.2.8)](2026-11-16-inbox-removed.md) | accepted |
| 2026-11-15 | [Android port: the native screens in Spanish, the homescreen's EN \| ES button (Android 0.2.7)](2026-11-15-android-spanish.md) | accepted |
| 2026-11-15 | [Merge conflicts: the list shows temp notes and one-sided fields; devices send the server a copy (Android 0.2.6)](2026-11-15-conflict-list-copies.md) | accepted |
| 2026-11-15 | [Per-nutrient ± typed on a food (proposal)](2026-11-15-manual-uncertainties.md) | proposed |
| 2026-11-14 | [Argentine foods database (draft, outside the app): cuts across five countries' tables, dishes with legal fortification](2026-11-14-argentine-foods-database.md) | proposed |
| 2026-11-14 | [Own foods: missing nutrients filled from reference proxies, Argentine fortification, creatine and caffeine](2026-11-14-own-foods-missing-nutrients.md) | superseded by [own-foods-fills-removed](2026-11-25-own-foods-fills-removed.md) |
| 2026-11-13 | [Open Food Facts: impossible values left out before import](2026-11-13-off-implausible-values.md) | accepted |
| 2026-11-12 | [Caffeine: the user's moka from its dose, café doubles per shot, targets rescaled](2026-11-12-caffeine-moka-espresso.md) | accepted |
| 2026-11-12 | [log-food skill: no "Claude estimate" tag on foods filled from a label](2026-11-12-log-food-label-no-estimate-tag.md) | accepted |
| 2026-11-12 | [The app in Spanish (EN \| ES), and CIQUAL's and USDA's foods with Spanish names](2026-11-12-spanish.md) | accepted |
| 2026-11-11 | [Energy pie: the targets' dashed edges from the centre to the top, over everything; the error bars curved](2026-11-11-pie-dashes-up-curved-errors.md) | accepted |
| 2026-11-11 | [CIQUAL: vitamin E as alpha-tocopherol; folate and vitamin D from their parts when there's no total](2026-11-11-ciqual-vitamin-e-folate-d.md) | accepted |
| 2026-11-11 | [Food searches with kcal per 100 g; "+ register food"; notes saved behind; Android synced before it sleeps](2026-11-11-search-kcal-register-food-notes-sync.md) | accepted |
| 2026-11-10 | [Energy pie: the eaten ring dimmer within the calorie target, brighter outside it](2026-11-10-pie-ring-brightness.md) | accepted |
| 2026-11-10 | [Energy pie: the eaten ring as wide as the calories' interval, nearly the background outside the target](2026-11-10-pie-interval-band.md) | accepted; brightness superseded by [pie-ring-brightness](2026-11-10-pie-ring-brightness.md) |
| 2026-11-08 | [CIQUAL without its caffeinated drinks (it has no caffeine)](2026-11-08-ciqual-no-caffeinated-drinks.md) | accepted |
| 2026-11-07 | [Dashboard: a "last 30 days" window](2026-11-07-last-30-days.md) | accepted |
| 2026-11-07 | [Energy pie: the min and max bars shaded green, lined below the min's and above the max's](2026-11-07-pie-bars-green.md) | accepted |
| 2026-11-07 | [Energy pie: the min and max bars brighter, outlined in green](2026-11-07-pie-bars-outline.md) | accepted; outline and colour superseded by [pie-bars-green](2026-11-07-pie-bars-green.md) |
| 2026-11-06 | [Barcode scanner for OFF, live graphs slider, emulator script](2026-11-06-scanner-live-graphs.md) | accepted |
| 2026-11-06 | [Android port: energy pie, Config blocks, slider stops, text boxes, nutrition label](2026-11-06-android-port-pie.md) | accepted |
| 2026-11-06 | [Food Info: a printer button makes a nutrition label image](2026-11-06-nutrition-label.md) | accepted |
| 2026-11-06 | [Every unit but a measure defaults to an exact count](2026-11-06-count-units.md) | accepted |
| 2026-11-06 | [Energy pie: under the history, bars at the calorie min and max; the targets' curves between; error bars on the eaten split](2026-11-06-pie-past-min.md) | accepted |
| 2026-11-06 | [log-food skill: the "Claude estimate" tag a suggestion, not added by the tool](2026-11-06-log-food-estimate-tag.md) | accepted |
| 2026-11-06 | [Energy pie: no green; where no macro target applies, blue](2026-11-06-pie-blue-free.md) | accepted |
| 2026-11-06 | [Energy pie: the guide to the min straight (shares linear in kcal)](2026-11-06-pie-guide-straight.md) | accepted |
| 2026-11-06 | [Energy pie: dashed lines at the targets; the room fans out from the eaten ring to the min](2026-11-06-pie-guide.md) | accepted; "linear" superseded by [pie-guide-straight](2026-11-06-pie-guide-straight.md) |
| 2026-11-06 | [Energy pie: dashed lines to the target, the path solid; a square shape](2026-11-06-pie-square.md) | accepted; lines superseded by [pie-guide](2026-11-06-pie-guide.md) |
| 2026-11-06 | [Config in blocks: General, Dashboard, Food database](2026-11-06-config-blocks.md) | accepted |
| 2026-11-06 | [Energy pie: the day's eating inside the eaten ring; the path to the calorie min](2026-11-06-pie-history-path.md) | accepted; lines superseded by [pie-square](2026-11-06-pie-square.md) |
| 2026-11-05 | [Energy pie: the tiles beside it fill its height](2026-11-05-pie-fit.md) | accepted |
| 2026-11-05 | [Energy pie: a switch, a square tile among the others](2026-11-05-pie-switch.md) | accepted; layout superseded by [pie-fit](2026-11-05-pie-fit.md) |
| 2026-11-05 | [Energy pie: below the calorie min, the min's split (radial lines)](2026-11-05-pie-under-radial.md) | accepted |
| 2026-11-05 | [Energy pie: outside the calorie target, the macros' split faded](2026-11-05-pie-faded.md) | accepted; below the min superseded by [pie-under-radial](2026-11-05-pie-under-radial.md) |
| 2026-11-05 | [Energy pie: disallowed rings deep blue, not striped red](2026-11-05-pie-blue.md) | accepted; calorie zones superseded by [pie-faded](2026-11-05-pie-faded.md) |
| 2026-11-05 | [Dashboard style "energy pie": calories as the radius, the macros' shares as angles](2026-11-05-energy-pie.md) | accepted; three macros open; red zones superseded by [pie-blue](2026-11-05-pie-blue.md); style and layout by [pie-switch](2026-11-05-pie-switch.md) |
| 2026-11-03 | [Time graphs: the days slider in months, weeks and days](2026-11-03-graph-slider-stops.md) | accepted |
| 2026-11-03 | [Time graphs: only the estimate's interval coloured](2026-11-03-graph-columns-interval.md) | accepted |
| 2026-11-03 | [Food searches: foods already eaten first](2026-11-03-search-used-first.md) | accepted |
| 2026-11-03 | [Dashboard bar notes: measured as drawn, one line per lane](2026-11-03-bar-notes-measured.md) | accepted |
| 2026-11-03 | [Android app: an F-Droid repo on the VPS](2026-11-03-fdroid-repo.md) | accepted |
| 2026-11-03 | [Android app: its own release key; versions bumped at each port](2026-11-03-android-release-key.md) | accepted |
| 2026-11-03 | [Android app: dashboard bar notes and the "only nutrients with a target" switch, ported](2026-11-03-android-bar-notes.md) | accepted |
| 2026-11-03 | [Config: dashboard shows only nutrients with a target](2026-11-03-only-targets.md) | accepted |
| 2026-11-03 | [Dashboard bars: every number a note on the bar; the budget a segment](2026-11-03-bar-notes.md) | accepted; measuring superseded by [bar-notes-measured](2026-11-03-bar-notes-measured.md) |
| 2026-11-03 | [log-food skill: recognise a photo before asking; few questions for a simple one](2026-11-03-log-food-photo-questions.md) | accepted |
| 2026-11-03 | [Android app: the other screens, native](2026-11-03-native-screens.md) | accepted |
| 2026-11-03 | [Food searches ranked by whole words](2026-11-03-food-search-ranking.md) | accepted |
| 2026-11-03 | [Temp notes: a "done" mark; no keyboard on a phone](2026-11-03-note-done.md) | accepted |
| 2026-11-03 | [Open Food Facts: our own copy on the server](2026-11-03-off-copy.md) | accepted |
| 2026-11-03 | [Android app: the web app as the engine, native screens over it; the homescreen first](2026-11-03-android-engine.md) | accepted |
| 2026-11-03 | [Android app: native UI over the web app's own logic](2026-11-03-native-ui.md) | accepted |
| 2026-11-02 | [Faster start: reference foods made when needed; opens from the cache](2026-11-02-fast-start.md) | accepted |
| 2026-11-02 | [Temp notes: arrow keys and swipes go through a note's pictures](2026-11-02-note-picture-viewer.md) | accepted |
| 2026-11-02 | [Temp notes: pictures keep their filenames](2026-11-02-note-picture-names.md) | accepted |
| 2026-11-02 | [Temp notes: text and pictures, a week long, synced; read by the log-food skill](2026-11-02-temp-notes.md) | accepted |
| 2026-11-02 | [Homescreen: Logs and Database buttons that expand](2026-11-02-home-groups.md) | accepted |
| 2026-10-31 | [log-food skill: one question per item, each with a default](2026-10-31-log-food-one-question.md) | accepted |
| 2026-10-29 | [Sync icon: yellow until the first check answers; yellow when out of reach](2026-10-29-sync-reach.md) | accepted |
| 2026-10-29 | [Sync: a check by the backup's hash every 5 s while the app is shown](2026-10-29-sync-check.md) | accepted |
| 2026-10-29 | [Sync icon: yellow while syncing; a sync as the app opens](2026-10-29-sync-yellow.md) | accepted |
| 2026-10-29 | [Body measurements: muscle as a %, beside muscle mass](2026-10-29-muscle-percent.md) | accepted |
| 2026-10-29 | [log-food skill: body measurements in batches](2026-10-29-log-food-body.md) | accepted |
| 2026-10-29 | [log-food skill syncs like a device: changes, deletions, recipes; search by words](2026-10-29-log-food-sync.md) | accepted |
| 2026-10-29 | [log-food skill: photos grouped into meals, ingredients confirmed, a closing reconstruction](2026-10-29-log-food-photos.md) | accepted |
| 2026-10-28 | [Deploy: the backup server in compose, beside the web app](2026-10-28-deploy-compose.md) | accepted |
| 2026-10-28 | [App version: build date on the homescreen, behind a Config switch](2026-10-28-app-version.md) | accepted |
| 2026-10-28 | [Backup sync: three-way merge against the last synced copy; random ids; sync icon](2026-10-28-sync.md) | accepted; icon while syncing superseded by [sync-yellow](2026-10-29-sync-yellow.md) |
| 2026-10-27 | [log-food skill: Claude logs meals into the app through the backup's inbox](2026-10-27-log-food.md) | accepted; inbox push superseded by [log-food-sync](2026-10-29-log-food-sync.md); inbox removed in [inbox-removed](2026-11-16-inbox-removed.md) |
| 2026-10-27 | [Import: merge into the current data, or replace it](2026-10-27-import-merge.md) | accepted |
| 2026-10-27 | [Backup: change the secret, signed by the old key; deploy and update steps](2026-10-27-backup-rotate.md) | accepted |
| 2026-10-27 | [Encrypted backup: invite codes, one blob per public key, secret by QR link](2026-10-27-backup.md) | accepted |
| 2026-10-26 | [Server rate-limits its Open Food Facts searches](2026-10-26-off-rate-limit.md) | superseded by [off-copy](2026-11-03-off-copy.md) |
| 2026-10-26 | [Backup server: encrypted only; account mode discarded](2026-10-26-backup-direction.md) | accepted (direction); built in [backup](2026-10-27-backup.md) |
| 2026-10-26 | [Production image of the web app](2026-10-26-web-image.md) | accepted |
| 2026-10-26 | [Android port removed: web app only](2026-10-26-android-removed.md) | accepted |
| 2026-10-26 | [Instructions brought up to date; no longer read-only](2026-10-26-instructions-sync.md) | accepted |
| 2026-10-25 | [Config: "Reference databases", one switch per database](2026-10-25-reference-databases.md) | accepted |
| 2026-10-25 | [USDA FoodData Central foods in the food database](2026-10-25-usda-foods.md) | accepted |
| 2026-10-24 | [Forms: Enter saves where it doesn't jump to a field](2026-10-24-enter-saves.md) | accepted |
| 2026-10-24 | [Argentine food composition databases: what exists, terms, can they be bundled](2026-10-24-argentine-databases.md) | open question |
| 2026-10-24 | [Body measurements: other measurements named per entry, like attributes, with a name lookup](2026-10-24-body-extra.md) | accepted |
| 2026-10-24 | [Body measurements: muscle mass, user-defined fields, and a ± Δ on every value](2026-10-24-body-errors.md) | accepted; user fields superseded by [body-extra](2026-10-24-body-extra.md) |
| 2026-10-24 | [Body measurements: weight, body fat, waist (and lean mass from them)](2026-10-24-body-measurements.md) | accepted; data format superseded by [body-errors](2026-10-24-body-errors.md) |
| 2026-10-24 | [Weight: weigh-ins, a weight time graph, and maintenance calories from them](2026-10-24-weight.md) | accepted; name and menu place superseded by [body-measurements](2026-10-24-body-measurements.md) |
| 2026-10-24 | [Dashboard bars: hovering shows the amount under the cursor](2026-10-24-bar-hover.md) | accepted |
| 2026-10-23 | ["Below min" in the same red as "above max"](2026-10-23-under-colour.md) | accepted |
| 2026-10-23 | [Time graphs: each dashboard nutrient per day](2026-10-23-time-graphs.md) | accepted |
| 2026-10-23 | [Bars and gauges: 80% is the higher of the max and the value's top](2026-10-23-bar-scale-top.md) | accepted |
| 2026-10-23 | [Consumption of a concoction: no "Edit the concoction" checkbox](2026-10-23-concoction-edit-removed.md) | accepted |
| 2026-10-23 | [Consumption of a concoction: "Edit the concoction" starts unticked](2026-10-23-concoction-edit-off.md) | superseded by [concoction-edit-removed](2026-10-23-concoction-edit-removed.md) |
| 2026-10-23 | [CIQUAL liquids: a "100 ml = X g" unit from their composition](2026-10-23-ciqual-ml.md) | accepted |
| 2026-10-23 | [A component's entry error starts from the food's last concoction](2026-10-23-component-entry-error.md) | accepted |
| 2026-10-23 | [Ghost: one grey band on the real bar's scale; "7-day adj." line removed](2026-10-23-ghost-band.md) | accepted |
| 2026-10-23 | [Ghost bar: the uncapped correction, not the uncorrected target](2026-10-23-uncapped-ghost.md) | accepted; drawing superseded by [ghost-band](2026-10-23-ghost-band.md) |
| 2026-10-23 | [7-day calorie correction: caps in Config; a ghost of the uncorrected bar](2026-10-23-correction-caps-ghost.md) | accepted; ghost superseded by [uncapped-ghost](2026-10-23-uncapped-ghost.md) |
| 2026-10-23 | [Food editor components: concoctions offered as in the consumption form; "+ add component" scrolls up](2026-10-23-food-editor-components-criterion.md) | accepted |
| 2026-10-22 | [Breakdown: "Total" or "per 100 kcal"](2026-10-22-breakdown-per-kcal.md) | accepted |
| 2026-10-22 | [Breakdown from "last 7 days": a Days view first](2026-10-22-last7-days-view.md) | accepted |
| 2026-10-22 | [Dropdowns: a search box on a computer, native on a phone](2026-10-22-computer-dropdowns.md) | accepted |
| 2026-10-22 | [Entry error set per consumption](2026-10-22-entry-error-per-log.md) | accepted; components' default superseded by [component-entry-error](2026-10-23-component-entry-error.md) |
| 2026-10-22 | [Explore a nutrient across the databases; "provenance" renamed "database"](2026-10-22-explore.md) | accepted |
| 2026-10-22 | [Entry error per log](2026-10-22-entry-error.md) | superseded |
| 2026-10-22 | [Every entry of a food shares its error; a bakery class](2026-10-22-same-food-shared.md) | accepted |
| 2026-10-22 | [Sampling CVs from FoodData Central Foundation Foods](2026-10-22-foundation-foods-cvs.md) | accepted |
| 2026-10-22 | [Caffeine: its own wide CV](2026-10-22-caffeine-cv.md) | accepted |
| 2026-10-22 | [Supplements: protein powder CVs from label-accuracy studies; import popup removed](2026-10-22-supplements-evidence.md) | accepted |
| 2026-10-22 | [A supplements category with estimated, tight CVs](2026-10-22-supplements-class.md) | CVs superseded by [supplements-evidence](2026-10-22-supplements-evidence.md) |
| 2026-10-22 | [Sampling CVs scaled by √3 for blended samples](2026-10-22-cv-blend.md) | superseded by [foundation-foods-cvs](2026-10-22-foundation-foods-cvs.md) |
| 2026-10-22 | [Sampling CVs fitted to USDA SR28](2026-10-22-cv-fit.md) | accepted |
| 2026-10-22 | [Error model: distributions, food categories, CIQUAL in the food database](2026-10-22-error-model.md) | accepted; CVs superseded by [cv-fit](2026-10-22-cv-fit.md) |
| 2026-10-22 | [Nutrient variability: plant-food gaps researched and merged](2026-10-22-plant-macros-gaps.md) | accepted |
| 2026-10-22 | [Nutrient variability: one report, "in depth" dropped from the name](2026-10-22-nutrient-report-rename.md) | accepted |
| 2026-10-22 | [Nutrient content variability: full deep research, fact-checked](2026-10-22-nutrient-variability-deep-research.md) | accepted |
| 2026-10-22 | [deep-research-lite skill installed; nutrient-variability research](2026-10-22-deep-research-lite.md) | superseded by [nutrient-report-rename](2026-10-22-nutrient-report-rename.md) |
| 2026-10-22 | [Consumption editor: eaten-up and expired concoctions hidden; "Max" button](2026-10-22-concoction-left-expiry.md) | accepted; food editor's components superseded by [food-editor-components-criterion](2026-10-23-food-editor-components-criterion.md) |
| 2026-10-21 | [md2html.sh: compile markdown notes to self-contained HTML](2026-10-21-md2html.md) | accepted |
| 2026-10-21 | [Dashboard: the error range on its own line, in its own colour](2026-10-21-error-range-line.md) | accepted |
| 2026-10-20 | [Recipes whose amount is their components' sum: the error isn't counted twice](2026-10-20-recipe-sum-error.md) | superseded by [error-model](2026-10-22-error-model.md) |
| 2026-10-20 | [Consumptions list: delete button on each entry](2026-10-20-consumption-trash.md) | accepted |
| 2026-10-20 | [Foods list: concoctions last](2026-10-20-foods-concoctions-last.md) | accepted |
| 2026-10-20 | [Consumption info screen, with an energy donut](2026-10-20-consumption-info.md) | accepted |
| 2026-10-20 | [Dashboard: a "last 7 days" window](2026-10-20-last-7-days.md) | accepted |
| 2026-10-20 | [Daily dashboard: tomorrow](2026-10-20-tomorrow.md) | accepted |
| 2026-10-19 | [Consumption editor: old concoctions listed last](2026-10-19-old-concoctions-last.md) | accepted |
| 2026-10-19 | [Food Info tab: components ranked by the breakdown's nutrient](2026-10-19-info-components-by-nutrient.md) | accepted |
| 2026-10-19 | [Food Info tab: energy and macros first](2026-10-19-info-macros-first.md) | accepted |
| 2026-10-18 | [Breakdown: group consumptions so they count as one (named)](2026-10-18-breakdown-groups.md) | accepted |
| 2026-10-18 | [Consumption editor: edit a concoction's components from its consumption](2026-10-18-edit-concoction-consumption.md) | superseded by [concoction-edit-removed](2026-10-23-concoction-edit-removed.md) |
| 2026-10-18 | [Weekly calorie correction: each bound solves the 7-day average](2026-10-18-correction-per-bound.md) | superseded by [error-model](2026-10-22-error-model.md) |
| 2026-10-18 | [Food editor: energy and macros per component](2026-10-18-component-macros.md) | accepted |
| 2026-10-18 | [Concoctions: made-at time as a tag, not part of the label](2026-10-18-made-tag.md) | accepted |
| 2026-10-18 | [Consumption editor: add a new concoction and eat it in one go](2026-10-18-consumption-concoction.md) | accepted |
| 2026-10-17 | [Repeated foods ignored; same ID with different values flagged](2026-10-17-duplicate-foods.md) | accepted |
| 2026-10-17 | [Food editor: unit dropdown for components; "Auto" per amount](2026-10-17-component-units-auto-amount.md) | accepted |
| 2026-10-17 | [Nutrients: Omega-3 and Creatine](2026-10-17-omega3-creatine.md) | accepted; omega-3's unit and CIQUAL sum superseded by [omega3-mg-epa-dha](2026-12-09-omega3-mg-epa-dha.md) |
| 2026-10-17 | [Homescreen: mustard screen buttons; Config moved to the top](2026-10-17-home-mustard-config-top.md) | accepted |
| 2026-10-17 | [Food editor: make a new food from a component](2026-10-17-component-new-food.md) | accepted |
| 2026-10-17 | [Homescreen: + buttons beside Consumptions, Foods and Targets](2026-10-17-home-add-buttons.md) | accepted |
| 2026-10-17 | [Weekly/monthly dashboards: per-day averages](2026-10-17-per-day-averages.md) | accepted |
| 2026-10-17 | [Weekly calorie correction](2026-10-17-weekly-calorie-correction.md) | superseded in part by correction-per-bound |
| 2026-10-17 | [Open Food Facts: text search via search-a-licious](2026-10-17-off-search.md) | superseded by [off-copy](2026-11-03-off-copy.md) |
| 2026-10-16 | [Serve script: reach the app from outside the container](2026-10-16-serve-script.md) | accepted |
| 2026-10-16 | [Error maths audit](2026-10-16-error-math-audit.md) | accepted |
| 2026-10-16 | [Food screen: Edit and Info tabs](2026-10-16-food-info.md) | accepted |
| 2026-10-16 | [Amounts in "u" default to an exact count](2026-10-16-count-unit-exact.md) | accepted; "only `u`" superseded by [count-units](2026-11-06-count-units.md) |
| 2026-10-16 | [Nutrient breakdown, error ranges on the dashboard, view in the URL](2026-10-16-breakdown.md) | accepted |
| 2026-10-16 | [Daily dashboard: day arrows; centred chevrons](2026-10-16-day-arrows.md) | accepted |
| 2026-10-16 | [Daily dashboard: day slider](2026-10-16-day-slider.md) | superseded by day-arrows |
| 2026-10-16 | [Dates shown as YYYY-MM-DD everywhere](2026-10-16-iso-dates.md) | accepted |
| 2026-10-16 | [New food: a second Save at the top](2026-10-16-food-save-top.md) | accepted |
| 2026-10-16 | ["Today" rolls over without a reload](2026-10-16-day-rollover.md) | accepted |
| 2026-10-15 | [Native Android port](2026-10-15-android-port.md) | superseded by [android-removed](2026-10-26-android-removed.md) |
| 2026-10-15 | [Consumption editor: nutrient details drop-down](2026-10-15-consumption-details.md) | accepted |
| 2026-10-15 | [Calorie budget](2026-10-15-calorie-budget.md) | accepted |
| 2026-10-15 | [Users](2026-10-15-users.md) | accepted |
| 2026-10-15 | [Phone-shaped layout, up to 2.5× wide; fixed homescreen buttons](2026-10-15-phone-layout.md) | accepted |
| 2026-10-15 | [Newest first; consumption unit as text with autocomplete](2026-10-15-newest-first-unit-text.md) | accepted |
| 2026-10-15 | [Errors on every amount, worst-case targets, error bars](2026-10-15-error-bars.md) | superseded by [error-model](2026-10-22-error-model.md) |
| 2026-10-15 | [External food databases: CIQUAL and Open Food Facts](2026-10-15-external-databases.md) | accepted |
| 2026-10-15 | [Targets screen](2026-10-15-targets.md) | accepted |
| 2026-10-15 | [Rename: Logs → Consumptions](2026-10-15-consumptions-rename.md) | accepted |
| 2026-10-15 | [Foods: one list, units per food](2026-10-15-foods.md) | accepted |
| 2026-10-15 | [UI feedback round 1](2026-10-15-ui-feedback-round-1.md) | accepted |
| 2026-10-15 | [Unified items](2026-10-15-unified-items.md) | accepted |
| 2026-10-15 | [MVP scaffold: food tracker PWA](2026-10-15-mvp-scaffold.md) | accepted (data model superseded by unified-items) |
