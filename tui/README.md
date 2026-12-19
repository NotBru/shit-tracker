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

Ctrl-C quits from anywhere (syncing first; a second one quits at once).

## Screens

| Route | Screen (`src/screens/`) | Ports | Views (core.js) |
|-------|-------------------------|-------|-----------------|
| `/` | `home.js` | `Home.jsx`: the tracker on top; food's dashboard (bars as text), body's averages, the exercise dashboard (no trend chart), Money (spending, runway, budgets, buckets) | `home`, `setTracker`, `setExerciseCompare`, `nextLanguage`, `money*` |
| `/backup` | `backup.js` | `Backup.jsx` (the secret's QR in half blocks) | `backup*` |
| `/consumptions`, `/consumptions/:id` | `consumptions.js` | `Consumptions.jsx`, its editor (concoctions too), `ConsumptionInfo.jsx` | `consumptions`, `consumptionEditor`, `saveConsumption`, `consumptionInfo`, `foodSearch` |
| `/body` | `body.js` | `Body.jsx` | `body`, `bodyEditor`, `saveBody`, `deltaPlaceholders` |
| `/notes` | `notes.js` | `Notes.jsx` (text; pictures listed by name) | `notes`, `saveNote`, `deleteNote` |
| `/users` | `users.js` | `Users.jsx` | `users`, `useUser`, `saveUser`, `deleteUser` |
| `/sets`, `/sessions` | `exercise.js` | `Sets.jsx`, `Sessions.jsx` | `sets`, `setEditor`, `saveSet`, `exerciseSearch`, `sessions`, `sessionEditor`, `saveSession` |
| `/bucket/:id`, `/money/entry`, `/money/move`, `/money/password` | `money.js` | `Money.jsx`: Bucket, BucketEditor, EntrySheet, TransferSheet, PasswordSheet, BudgetEditor, ViewEditor, MoneyGate | `bucketScreen`, `bucketEditor`, `moneySheets`, `saveMoneyEntry`, `saveMove`, `budgetEditor`, `moneyViewEditor`, … |
| `/targets`, `/config` | `settings.js` | `Targets.jsx`, `Config.jsx` | `targets`, `targetEditor`, `saveTarget`, `config`, `saveConfig` |

Not in the TUI yet (a link to one says so): foods (list, editor, info, Open Food Facts), breakdown, explore, time
graphs, exercises, exercise targets, people, import and export, the nutrition label; on the homescreen, the energy
pie and the exercise trend charts.

## How it's put together

- `src/browser.js`: what the app's modules expect of a browser. IndexedDB is `fake-indexeddb`, saved whole to a
  file a moment after every write transaction and on the way out (Blobs, notes' pictures, as their bytes);
  localStorage a JSON file; `location` the server's origin; relative fetches (`/ciqual.json`) from `../app/public`.
- `src/engine.js`: loads the saved databases, then the app's modules (`src/app.js`), and starts syncing as
  `main.jsx` does.
- `src/host.js`: screens and routes; a screen watches views (re-run on every change they read, as `bridge.js`
  watch). `src/term.js`: the frame, scrolling, the labels and the boxes. `src/draw.js`, `src/widgets.js`: bits.
- `vite.config.js`: the bundle (the web app's own Vite and React plugin); `dist/` is built, not committed.
- To port another screen: a class in `src/screens/` that draws its core.js view (texts come formatted, links as
  routes), and its route in `src/routes.js`. A screen without a view yet gets one in core.js, as for Android.
