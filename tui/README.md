# Shit Tracker (terminal)

The app in a terminal. Like the Android app, it has no logic of its own: the web app's modules (`../app/src`: its
views in `native/core.js`, the data in `db.js`, the maths, the sync in `backup.js`) are bundled for Node and run as
they are; the TUI only draws what the views return, as text. It's one more device on the backup: it syncs with the
web and Android apps, and Claude's log-shit skill, the same way they do.

Design: `../docs/instructions/design.md` (Stack) · Decisions: `../docs/execution/2026-12-19-tui.md`

```sh
./run.sh            # builds when this or the web app's code changed since the last build, then runs
./run.sh /body      # straight into a screen (the web app's routes)
```

Needs Node 22 and `npm install` in `../app` (`run.sh` does both installs the first time).

- **Data**: `~/.local/share/shit-tracker/` (`$SHIT_TRACKER_HOME`): the databases (`indexeddb.v8`), what the web app
  keeps in localStorage (`local-storage.json`, with the backup secret: mode 600), and the app's warnings (`tui.log`).
  One TUI at a time per folder (a lock).
- **Server**: production (`$SHIT_TRACKER_SERVER`, e.g. `http://localhost:8787` for a backup server run beside it:
  `PORT=8787 DATA_DIR=… node ../backup/server.mjs`).
- **First run**: `●` (top left) → Backup → paste the secret or its link → Restore. From then on it syncs: on opening,
  a few seconds after a change, every 15 minutes, within 5 s of another device's upload, and before it quits.

## Keys

Every button and box is reached as Vimium reaches links: **Esc** (or `f`) puts a label of a letter or two over each
one in sight; typing it presses the button, or puts the cursor in the box.

| Mode | Keys |
|------|------|
| normal | Esc / `f` labels · `j` `k` ↓ ↑ scroll · Space / `^d`, `^u` a page · `gg` `G` · `h` ⌫ ← back · `q` back (quits on the homescreen) · Tab the first box · `?` keys |
| labels | type a label · ⌫ un-types · Esc back to normal |
| in a box | Enter saves (or the box's own action: the first match of a search) · Tab, ↓ ↑ the next box (± boxes only by their label) · Esc leaves it and shows the labels · `^a` `^e` `^u` `^k` `^w` · `^j` a new line (notes) |

Ctrl-C quits from anywhere (syncing first; a second one quits at once). Leaving the terminal (another window or tmux
pane, where the terminal reports focus: tmux needs `set -g focus-events on`) is leaving the app: Money asks its
password again. A picture: `n` `p` (or ▸ ◂) for the note's next and previous.

## Screens

| Route | Screen (`src/screens/`) | Ports | Views (core.js) |
|-------|-------------------------|-------|-----------------|
| `/` | `home.js` | `Home.jsx`: the tracker on top, Data and Analysis; food's dashboard (bars as text, the energy pie in 24-bit half blocks, a ring read by its kcal), body's averages, the exercise dashboard (trends as text charts), Money (spending, runway, budgets, buckets) | `home`, `pieScene`, `pieReadout`, `setTracker`, `setExerciseCompare`, `exerciseTrend`, `nextLanguage`, `money*` |
| `/backup` | `backup.js` | `Backup.jsx` (the secret's QR in half blocks) | `backup*` |
| `/consumptions`, `/consumptions/:id` | `consumptions.js` | `Consumptions.jsx`, its editor (concoctions, "+ register food"), `ConsumptionInfo.jsx` | `consumptions`, `consumptionEditor`, `saveConsumption`, `consumptionInfo`, `foodSearch` |
| `/foods`, `/foods/:id`, `/foods/external` | `foods.js` | `Foods.jsx` (list, editor: units, components, nutrients), `FoodInfo.jsx`, `External.jsx`, `LabelSheet.jsx` (the PNG saved to a file) | `foods`, `foodEditor`, `saveFood`, `deleteFood`, `foodInfo`, `offSearch`, `offPick`, `labelSheet`, `labelImage` |
| `/breakdown/:n`, `/explore/:n`, `/graphs` | `analysis.js` | `Breakdown.jsx` (grouping too), `Explore.jsx`, `Graphs.jsx` (a column a day, in characters) | `breakdown*`, `renameGroup`, `ungroup`, `explore*`, `graphs`, `graphsReadout` |
| `/body` | `body.js` | `Body.jsx` (NameCombo: names used before, as typed) | `body`, `bodyEditor`, `bodyNames`, `saveBody`, `deltaPlaceholders` |
| `/notes` | `notes.js` | `Notes.jsx` (pictures added by their file's path, seen in half blocks or saved to a file) | `notes`, `notePick`, `notePicture`, `saveNote`, `deleteNote` |
| `/users` | `users.js` | `Users.jsx` | `users`, `useUser`, `saveUser`, `deleteUser` |
| `/sets`, `/sessions`, `/exercises`, `/exercise-targets` | `exercise.js` | `Sets.jsx`, `Sessions.jsx`, `Exercises.jsx`, `ExerciseTargets.jsx` | `sets`, `setEditor`, `saveSet`, `exerciseSearch`, `sessions`, `sessionEditor`, `saveSession`, `exercises`, `exerciseEditor`, `saveExercise`, `exTargets`, `exTargetEditor`, `saveExTarget` |
| `/bucket/:id`, `/people`, `/person`, `/money/entry`, `/money/move`, `/money/password` | `money.js` | `Money.jsx`: Bucket, BucketEditor, GiftSheet, People, PersonLink, EntrySheet, TransferSheet, PasswordSheet, BudgetEditor, ViewEditor, MoneyGate | `bucketScreen`, `bucketGift`, `bucketEditor`, `moneyPeople`, `addPersonFrom`, `personIntro`, `moneySheets`, `saveMoneyEntry`, `saveMove`, `budgetEditor`, `moneyViewEditor`, … |
| `/targets`, `/config` | `settings.js` | `Targets.jsx`, `Config.jsx` | `targets`, `targetEditor`, `saveTarget`, `config`, `saveConfig` |
| `/data` | `data.js` | `Home.jsx` DataMenu: export, import (merge or replace), Money's passwords first | `dataLocks`, `dataUnlock`, `exportFile`, `importFile`, `backupOn` |

`/money/*` and `/data` are the TUI's own routes: on the web they're sheets and a menu. Files (exports, labels,
imports) are paths typed in a box, relative to where `run.sh` was started.

## How it's put together

- `src/browser.js`: what the app's modules expect of a browser. IndexedDB is `fake-indexeddb`, saved whole to a
  file a moment after every write transaction and on the way out (Blobs, notes' pictures, as their bytes);
  localStorage a JSON file; `location` the server's origin; relative fetches (`/ciqual.json`) from `../app/public`;
  a canvas is `@napi-rs/canvas` (the label; it also decodes pictures, `createImageBitmap`); `FileReader` as a data:
  URL; `getComputedStyle` reads `styles.css`'s colours (the pie). The page is hidden while the terminal hasn't got
  focus (its focus reports), so the app's own `visibilitychange` listeners run: Money locks, the backup syncs.
- `src/engine.js`: loads the saved databases, then the app's modules (`src/app.js`), and starts syncing as
  `main.jsx` does.
- `src/host.js`: screens and routes; a screen watches views (re-run on every change they read, as `bridge.js`
  watch). `src/term.js`: the frame, scrolling, the labels and the boxes. `src/draw.js`, `src/widgets.js`: bits.
- `vite.config.js`: the bundle (the web app's own Vite and React plugin); `dist/` is built, not committed.
- To port another screen: a class in `src/screens/` that draws its core.js view (texts come formatted, links as
  routes), and its route in `src/routes.js`. A screen without a view yet gets one in core.js, as for Android.
