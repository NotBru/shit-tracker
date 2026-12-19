# Shit Tracker

A personal tracker for food and nutrients, body measurements, exercise and money, that runs entirely on your device:
no account, and the server only ever holds encrypted backups (which also sync your devices) if you ask for one.
Food, body and exercise numbers each carry an error (± Δ), so you know how sure each one is; nutrient totals are
worked out worst case.

A web app (PWA) in [`app/`](app/README.md): Vite + React; data in the browser's IndexedDB.
An Android app in [`android/`](android/README.md): native screens over the web app's own logic, which runs inside it.
A terminal app in [`tui/`](tui/README.md): the web app's own logic in Node, drawn as text (`tui/run.sh`); Esc puts a
label on every button and box, Vimium-like.

## What it does

The homescreen shows one tracker at a time, picked from a dropdown on top: food, body, exercise or money.

- **Food**
  - **Foods**: ingredients, recipes (made of other foods) and concoctions (a recipe made at a given time,
    e.g. Tuesday's soup) are all just foods, picked from one search. Each has its own units (1 slice = 30 ± 5 g),
    and recipes get their nutrients from their components. An Info tab shows every value with its error, and its
    energy by macro.
  - **Consumptions**: what you ate, when, and how much, per day. Tapping one opens its info: a pie of its calories
    from fat, protein and carbs (each split into its kinds: saturated, sugars, …) and every nutrient, for exactly
    that amount.
  - **Dashboard**: daily, last 7 days and last 30 days totals against your targets, as gauges or bars, with the
    error range drawn as a hatched band. The daily calorie range is corrected for the week so far. Tap a nutrient
    to see which consumptions it came from; time graphs show each one day by day.
  - **Targets**: min and/or max per nutrient, valid from a date until the next target.
  - **External databases**: generic foods from [CIQUAL](https://ciqual.anses.fr/) and [USDA FoodData Central](https://fdc.nal.usda.gov/)
    (bundled, in the food search), and prefill a new food from
    [Open Food Facts](https://world.openfoodfacts.org/) (packaged products, by name or barcode).
- **Body**: weight, body fat, waist, muscle and any other measurement, each with its error; 7-day averages, and
  maintenance calories from the weight trend and what was eaten.
- **Exercise**: exercises with any fields (reps, kg, s…), an effort (RIR or RPE) and formulas over them (volume,
  e1RM); your own, plus bundled gym, calisthenics and cardio ones. Sets, grouped into sessions (effort, duration,
  load); targets checked over a day or the last 7 days. Its dashboard: every exercise of the last 30 days, its last
  two sessions compared, its best sets and its trend.
- **Money**: buckets in any currencies; money in and out (by category, food spending naming the food), moves and
  exchanges between them. Spending by category, a runway (how long everything lasts at your pace) and budgets.
  Amounts hide behind eyes, and a password can lock it. Buckets can be shared with other people (each with their
  own copy of the app), with who owes whom.
- **Temp notes**: quick text and pictures, deleted after a week; mostly for logging them later with Claude (below).
- **Users**: several people on one device; foods, exercises and config are shared, everything else is per user
  (a bucket is its owners').

## Quick start (web)

```sh
cd app
npm install
npm run dev        # http://localhost:5173, hot reload
npm run build      # static files in app/dist/
```

To have it served all the time from Docker on the host, run `./serve.sh` there: it sets up a `shit-tracker`
container on `localhost:5173` that comes back at every boot (`--lan` to reach it from a phone, `--stop` to remove
it). The comments at the top of the script explain the details.

Open Food Facts comes from our own copy on the server, under `/off/`: the Vite server relays it to production's
(`OFF_COPY` to use another, see `app/vite.config.js`). A plain static host doesn't have it, so product names won't
search there (OFF's own search is mostly down); barcodes, CIQUAL and USDA still work.

## Deploy

Production: **https://track-shit.notbru.xyz**, from `master`. The address is final: IndexedDB data is tied to the
origin. Images are built from a clone of this repo; each serves plain HTTP (TLS is the host's reverse proxy).

| Image | Dockerfile | Build context | Port |
|-------|------------|---------------|------|
| web app | `deploy/web/Dockerfile` | repo root | 80 |
| backup server | `deploy/backup/Dockerfile` | repo root | 8080 |
| Open Food Facts copy | `deploy/off/Dockerfile` | repo root | 8080 |

```sh
docker build -f deploy/web/Dockerfile -t track-shit-web .
docker build -f deploy/backup/Dockerfile -t track-shit-backup .
docker build -f deploy/off/Dockerfile -t track-shit-off .
```

- **web app**: the built `app/dist/` served by Caddy. `/assets/*` is cached `immutable`; everything else is
  `no-cache`. `/backup/*` is relayed to `$BACKUP_UPSTREAM` (default `backup:8080`, the backup service on the
  compose project's network), `/off/*` to `$OFF_UPSTREAM` (default `off:8080`). No volume, no state. Routing is in
  the hash, so no `index.html` fallback.
- **backup server** (`backup/server.mjs`): encrypted blobs, one per public key, at most 4 MB each
  (`MAX_BYTES`). Keep
  `/data` on a volume. Invite codes are made by hand: `node server.mjs invite <name>` in the container prints a
  single-use code; `list` and `remove <key>` too.
- **Open Food Facts copy** (`off/server.mjs`): a SQLite file on `/data` (~1.5 GB, twice that during a full import)
  that it builds itself from OFF's full export (streamed, ~13 GB download, ~3 M products, under an hour), then updates every 6 h from
  OFF's daily deltas, with a full import again every 30 days (`FULL_DAYS`). Until the first one is done it answers
  503 and the app asks OFF directly. `GET /off/status` shows the product count, dates, import progress and the last
  error.

### On the server

`/srv/track-shit` holds a clone of this repo in `src/`, plus copies of `deploy/server/compose.yaml` and
`deploy/server/deploy.sh` (`git -C src pull --ff-only`, then `docker compose up -d --build`, under a lock), which the
push hook runs over SSH. All containers come from the compose file, so each deploy rebuilds them. The web one is on
the host's reverse-proxy network (`proxy`); the others only on the project's default network, where the web app
reaches them as `backup:8080` and `off:8080`. The backup's data is on the `track-shit-backup` volume; the Open Food
Facts copy's on `off-data`, made by compose (losing it only means a new import).

First time:

```sh
cd /srv/track-shit && git clone <this repo> src
cp src/deploy/server/compose.yaml src/deploy/server/deploy.sh .
docker volume create track-shit-backup
./deploy.sh
```

After a change to `deploy/server/`, copy the files again (`cp src/deploy/server/{compose.yaml,deploy.sh} .`).
The Android app's F-Droid repo is in `fdroid/repo/` there, uploaded by the push hook (`deploy/hooks/reference-transaction`,
copied into `.git/hooks/` of the clone you push from) and served at `/fdroid/repo/`; see `android/README.md`.
Invite codes: `docker compose exec backup node server.mjs invite <name>` (from `/srv/track-shit`).

### Updating

`./deploy.sh` (the push hook runs it): pulls, rebuilds the images, recreates the containers whose image changed.

- **web app**: no state. Each browser gets the new version on its next load (the service worker fetches network
  first). Data on the devices is untouched.
- **backup server**: everything is on the `/data` volume (codes, keys, backups), so it survives. While it's down,
  the app's icon turns yellow ("Can't reach the backup server") and it retries every 5 s while shown; restores say the server can't be reached.
- **Open Food Facts copy**: keeps its file on `off-data`. A restart during a full import starts that import over;
  meanwhile the old copy keeps answering.
- Changing the address loses every device's data and backup secret (both are tied to the origin).
- The backup protocol (`food-tracker-backup/1`) and file format (`FTB1`) are versioned: a change to either must
  keep accepting the old ones, as open tabs and stored backups still use them. Backups hold a normal export, so an
  old one restores into a newer app through the import migrations.

## Your data

- Everything stays on the device, in the browser's IndexedDB. The app asks the browser not to
  evict it, but **clearing the browser's site data deletes it**, and so does changing the address the app is
  served from.
- **Export databases** on the homescreen saves everything to a JSON file. **Import databases** merges one into
  the current data (same-named users are one; entries already here are skipped) or replaces it. That's how you move your data to a new device or address.
- **Backup** (Config → Backup) keeps an encrypted copy on the server, with a invite code. The secret stays on your
  devices; show it as a QR to restore on another one, and from then on they sync (the cloud icon on the homescreen
  says how that's going). Lose every copy of it and the backup is lost.
- **Logging with Claude**: paste what you ate, bought or trained to Claude Code in this repo; the `log-shit` skill
  (`.claude/skills/log-shit/`, its tool `scripts/shit.mjs`) asks what it needs, estimates with wide error margins, and syncs the entries (and
  recipes, body measurements, money, exercise sets and sessions, and corrections) with the backup like another device; the app gets them
  at its next sync. It needs your backup secret once.

## Repository layout

```
app/                  web app
  src/                screens/, calc.js (nutrient and error maths), db.js (IndexedDB schema, import/export),
                      external.js (CIQUAL, USDA, Open Food Facts), nutrients.js, body.js, exercise.js,
                      exerciseDbs.js (the bundled exercises), money.js, notes.js, sync.js, backup.js, time.js
  public/ciqual.json  CIQUAL table, generated by app/scripts/ciqual.py
  public/fdc.json     USDA table (Foundation Foods, SR Legacy), generated by app/scripts/fdc.py
android/              Android app (see its README)
tui/                  terminal app (see its README)
.claude/skills/       log-shit, Claude's logging skill
docs/instructions/    what to build: requirements, kept terse (design.md)
docs/execution/       how it was built: one entry per decision, indexed in its README
backup/server.mjs     backup server (Node, no dependencies)
off/server.mjs        our copy of Open Food Facts (Node, no dependencies)
deploy/web/           production image of the web app (Dockerfile, Caddyfile)
deploy/backup/        production image of the backup server
deploy/off/           production image of the Open Food Facts copy
deploy/server/        the VPS's compose.yaml and deploy.sh (copied to /srv/track-shit)
serve.sh              runs the dev server in its own Docker container
```

## How this project is worked on

Requirements live in [`docs/instructions/`](docs/instructions/): kept terse and in sync with the app, for easy human review.
Agents (Claude) log every non-trivial decision in [`docs/execution/`](docs/execution/README.md): the context,
what was decided, the alternatives, and how it was checked. See [`CLAUDE.md`](CLAUDE.md).

## Data sources and licences

- **CIQUAL**: ANSES, French food composition table, [Licence Ouverte / Etalab 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
  Credit "ANSES-CIQUAL".
- **USDA FoodData Central**: Foundation Foods and SR Legacy, U.S. Department of Agriculture, public domain
  ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). Credit "USDA FoodData Central".
- **Spanish names** of CIQUAL's and USDA's foods: machine-translated (Claude), `app/scripts/es/`.
- **Open Food Facts**: community-made, [ODbL](https://opendatacommons.org/licenses/odbl/). Queried live; values
  are as printed on the labels, so check them against the pack.
