# Design

## Stack

Use Vite + React. Store data in an IndexedDB.
Opens fast, offline too: from its cache, without waiting for the network; a new version shows from the launch after
it was fetched.

Android app: native UI over the web app's own logic (data, calculations, sync), which runs inside it; re-ported from
the web app about weekly. Screens not ported yet are the web app's own. Updates through an F-Droid repo on the server.
Left, it stays up until it's synced (a minute at most).

TUI (terminal): the web app's own logic (views, data, sync) bundled for Node, drawn as text; one more device on the
backup, syncing before it quits. Every button and box reached Vimium-like: Esc shows a label on each, typing it
presses it or puts the cursor in it. Every screen of the web app; files (exports, labels, pictures) where it was started.

Production: a Docker image serving the build, at https://track-shit.notbru.xyz (final: data is tied to the origin).
A backup server beside it, holding only ciphertext. A copy of Open Food Facts beside it too, updated daily.

## UI

Everything dated is listed newest first. Dates are YYYY-MM-DD.
Every list of entries (consumptions, foods, targets, body measurements, temp notes, users): a 🗑 at each one's right
deletes it (once confirmed) without opening it; none on what can't be deleted (a reference database's food or exercise, the last user).

Sheets (editors over a screen) sit over what's visible, above an on-screen keyboard; their buttons always in sight at
the bottom (`npm run check:layout`).

Macro colours: protein red, fat mustard, carbs white-ish, calories green.

Trackers: exercise, body, food, money.

### Homescreen

- Buttons on top: sync status -> backup screen; tracker (a dropdown shaped like the Logs and Database buttons, in the sync icon's grey; right of the sync status and app
  version: what the homescreen shows; this device's own, not synced). Right, in order: data (on every tab, in the
  same place; a sign, "Data", drops below it: import, merging into the current data or replacing it; export, filename
  with date and time, to the second; both of everything, every tracker's; with a user's Money locked, its password
  first); analysis (on every tab; for now ->
  time graphs screen); language (EN | ES, this device's own, not synced; a tap switches);
  config -> config screen (only its icon on a phone); current user -> users screen. Sync status is an icon with hover text: grey off, green
  synced, yellow checking or syncing (from opening until the backup answers), waiting, or out of reach (two checks in a row), red failing, violet merge conflict (labelled, unless
  turned off). Too narrow for all (a phone with the version shown): the right ones wrap to a row of their own.
- Below them, the selected tracker. Each tracker's bottom right:
  add (+) above modify (✎), small round buttons floating over what scrolls (a scrolling dashboard ends in room to
  clear them), each opening its list to their left (one per row) or doing its one thing.
- Body: 7-day averages and maintenance calories; + -> new measurements; ✎ -> body screen.
- Exercise: every exercise done in the last 30 days, most recently done first: its last two sessions (or weeks, from
  Monday, or months, as picked on top: this device's own) that have it compared, each
  attribute's (fields, effort, formulas) average and std, no errors (one session: against itself); then the best set
  by each field and formula: the max of the vector (it, the other fields by how much they move, std / mean, effort
  last; a higher RIR, a lower RPE), ↑ ↓ = between the two; its trend, folded
  at first: an attribute's average and max per session, the span on a slider. A session: one of the user's, or a day's
  sets outside any. First, a Sessions card: rated sessions (with or without sets), effort, duration and load, one value each (by week or month, their average and std). +: sets, targets, temp notes, exercises, sessions (each -> its screen's new one); ✎: the same (-> their screens).
- Money: every amount hidden at first, behind an eye: one for all of them (top right), one per bucket (on its card
  and its screen), one for spending; hidden again when Money is left. Spending first: per category (no category apart), the most
  first, a bar each with its share (tapped: its entries, those of one what merged, the most first, each its what, else its note), over this month, the last 30 days, this year or all time. Then the runway: until
  when everything in the user's buckets lasts at their spending pace of the last 30 days. Both in one currency (ARS
  by default), every other at a rate: the one set, else the last exchange or move between them (USDC, USDT = USD);
  one without a rate is left out, and named. Then budgets: a limit on money out (spending, not moves) in one
  currency between two days, each with what's left of it, whether the pace so far keeps within it ("default alive";
  else when it runs out), per day so far and left, and its chart: spent over time, the limit, the even pace, the
  pace's projection; + add budget; past ones, folded. Then the buckets, folded (open or shut as left, until Money is
  left): the most entries in the last 7 days
  first, those with none the last used first (the sheets' pickers too), each its balance per currency (above zero
  green, below red); + add bucket; archived ones, folded. People you share with; set or change the password. With a password, Money and its screens
  ask for it before showing, every time (after another tracker, the app in the background or reloaded), and so do
  Export and Import; only the screens are blocked, the data is as without it; a sheet left open stays as it was
  (after the background) once it's given. Bottom right: +/− (money in or
  out of a bucket, or an opening balance: what it held before, neither income nor spending; in (one person's bucket), maybe the category it pays back, counted off its spending; out, maybe a category and what in it with how much of it: Food (outside) and Food (homemade) built in, and any made named "Food (…)" (Food (luxuroid)), their
  what a food (concoctions listed last; out, searchable before a category, a food picked bringing its spend category, changeable); others made by the user, their what free text, the unit optional, "1 month" of gym; then a note) above ⇄ (moving money between buckets, or within one to exchange currencies, maybe changing
  currency: both amounts, or one and a price, "1 USD = 1200 ARS", either way round).
- Food:
- Dashboard first, showing in colorful plain text how much has been eaten in the selected time window. Time windows are changed by swiping left/right on a header for the dashboard, which shows the selected time window. Options: daily, last 7 days, last 30 days. Daily has day arrows and a "Today" button, up to tomorrow. Longer windows show per-day averages. If set up, show whether the target is being reached: a gauge or progress bar per nutrient, tinted below min, within range and above max. The error range is a hatched band, and a target only counts as reached if the whole range is within it. Hovering a bar shows the amount under the cursor. Bars: slim rows; every number is a note at its place on the bar: the value and its range's ends above, the target's min and max below, each lane on one line, the notes a minimum distance apart (never overlapping); without a target, a grey bar on the same scale.
- Energy pie (switch): the dashboard's first tile, only the pie, square, as wide as a bar (or a whole number of
  gauges); the tiles beside it fill its height, all tiles one height, never shrunk; one column: the pie on top. Radius = kcal; each ring split by the share of its energy (4/9/4 kcal/g) the protein, fat and
  carbs targets allow: deep blue (#000421) where the macros can't fit; where no macro target applies, a lighter blue (#1e3a78)
  within the calorie target, deep blue outside it; a macro's
  min in its colour, centred (first restricted macro on top, second at the bottom), brighter flanks out to its max,
  half each side; overlapping flanks grey; a third restricted macro split on the sides (provisional: see the
  execution log). Above the calorie max: the same, faded (to plan by); below the min: the min's split, faded (radial
  lines). What was eaten: a white-edged ring at its kcal, split by the macros eaten, as wide as the interval (at least 9 px), nearly the background outside the calorie target, between that and the target's colours within it;
  inside it, the split as the kcal grew through the window (consumption by consumption); faint dashed radial lines
  at each macro target's min and max share at the calorie min, from the centre to it, then curving with those edges up
  to the top, over everything; from the eaten ring to the
  calorie min, each macro's room from its share eaten to its min and max there, the shares linear in kcal. Where that
  history covers the calorie target: thin bars (half the eaten ring), right below the min (its split) and the max
  (the rings there), showing as the eaten ring goes past them, in the zone's full colours,
  shaded slightly green, a thin solid green line below the min's and above the max's; the history between those
  lines brighter, shaded slightly green too. The eaten split's
  error bars: each macro's range (its interval's low to high end, the same kcal on every ring across the eaten
  ring, so curved like the targets' edges) on it, as the bars' error range: its colour see-through, hatched lighter. Pointing reads a ring (over the pie). Square (switch): the pie's right half unrolled, calories up, the macros' shares across.
- Daily calories: the target moves by what the 6 days before missed, so the 7 days average to it, within caps (config). Optionally a grey ghost of the uncapped correction. Δ Budget: what's left to eat (bars: a segment from the range's high end to the max).
- Tapping a nutrient -> breakdown screen
- +: consumptions, targets, temp notes, foods (plural, as ✎ has them; each -> its screen's new one)
- ✎: consumptions, targets, temp notes, foods (-> their screens)

### Consumptions screen

A scrollable list of consumptions for a specific day, with a calendar button that pops up a day
selection. Each entry has a delete button.

Clicking on a consumption shows its info (amount, food, energy donut by macro, nutrients); a printer button makes its food's nutrition label (as eaten); ✎ lets you edit its data:
- Date and time (changing a date shouldn't change the screen you return to)
- Food (Name, brand, attributes, optionally preparation time). Eaten-up and expired concoctions are hidden; a new concoction can be made and eaten in one go.
  "+ register food" under the search: a new food (named from what's typed), picked once saved.
- Amount, with Δ ("Max" for a concoction's leftover)
- Unit (text, only editable once the food is set; autocompletes the units available for that food)
- Entry error (%, from the food's last consumption, else 10%)
- Picking a food on a new one fills amount, Δ, unit and entry error from the user's last consumption of it (in italics); tapping a filled box blanks it
- Spend category: none, Food (outside), Food (homemade), the Foods made; an own food's default, else its last consumption's, else
  a CIQUAL/USDA food's (homemade; none for dishes, sandwiches, pizzas, savoury and bakery pastries, cakes, ice cream)

Every consumption should also list the macros and calories: prot., carbs., fat, cals

### Breakdown screen

One nutrient over the dashboard's window: consumptions ranked, or in quintiles; total or per 100 kcal. Last 7 and
30 days start with a days view. Consumptions can be ticked and grouped to count as one (named).

🔍 -> explore screen: foods ranked by the nutrient's share of their energy, filtered by database and "logged only".
The picked food's chart and the filters fold (remembered on the device; the filters folded at first), so a phone has
room for the list (`npm run check:layout`).

### Time graphs screen

One chart per dashboard row, plus weight: a column per day: the target range light green; only the estimate's
interval coloured, hatched, green within the range and red outside it, nothing below it. The 7-day average as a band. The last N days: a slider (12 months, 11, …, 1 month, 3 weeks, 2 weeks, 13 days, …, 1, left to right) and a box; drag sideways to move, tap a day to pick it in every chart.

### Foods screen

Ingredients, recipes, and concoctions are all foods, and they are exchangeable: anywhere a food is
picked, any of them can be picked, from a single search. Searches rank by whole words: "pear" lists "Pears, raw"
first, not "Spearmint" or baby food with pears. Foods already eaten (also concoctions and components) first, the most
recently eaten first. Each with its kcal per 100 g (or ml) (config switch, on by default).

Scrollable, searchable list, last element is “add new food”. Concoctions last. Repeated foods are ignored; the same
ID with different values is flagged.

Fields:
- Name
- Brand
- Attributes
- Amount (the amount that this entry pertains), with Δ
- Unit
- Units
- Components
- Made at (optional)
- Category (for the error model; foods without components)
- Spend category (default): its consumptions' (Food (outside), Food (homemade), the Foods made)
- Nutrients

Clicking on any lets you edit them (Edit | Info tabs). Info: a printer button makes a standard nutrition label image (dark; energy by macro, then the
nutrients) for an amount picked (as eaten, when opened from a consumption; else the Info tab's amount). Attributes are `key, value` pairs with any fields (not capitalized), and they
change the ID of the product.

Clicking on nutrients shows a scrollable list of known `key, value` pairs, where keys can be:
- Energy
- Proteins (preset to default 0)
- Carbohydrates (preset to default 0)
- Fat (preset to default 0)
- Fat kinds: saturated, mono-, polyunsaturated, omega-3 (mg) › EPA + DHA (mg), trans; cholesterol
- Sugars, added sugars, fibers
- Minerals (sodium, salt, potassium, …, iodine)
- Vitamins A, B1–B12, C, D, E, K
- Alcohol, caffeine, creatine, water

Every amount should also have a corresponding error (a “Δ” field). If not filled in,
default to the digits that have been input in the UI; a 0 is exact. A nutrient value's Δ can be typed too (for estimates);
its sampling error comes from the food's category on top. Every entry of a food shares its error.

Fields not written have their values stored as `NaN` for later inference or whatever.

- [x] V2: Some way of automatically fetch products from cool databases: reference databases (CIQUAL, USDA
  FoodData Central) listed with your own foods, read-only, editing makes a copy (CIQUAL without its caffeinated
  drinks: it has no caffeine; names in Spanish too, searched in every language); "search external" on a new food
  over Open Food Facts (products, by name or barcode, typed or scanned with the camera; from our copy on the server, OFF itself as fallback; impossible values left out, a product impossible as a whole without values and out of text searches). Imports get a `database` attribute.

#### Units

A scrollable list of unit conversions for this food, where each entry is `amount, units`, and
`amount, units` again. For instance, 1 slice = 30 g. Standard mass and volume units convert by
themselves. Amounts in any unit but a measure (g, ml, cup…) default to an exact count.

#### Components (recipes)

Scrollable list of foods, where foods can be other recipes or concoctions as well. A food with
components has its nutrients inferred from them. Amount and unit are optional for it. Each component has its
energy and macros, and its own entry error. A component can become a new food.

#### Made at (concoctions)

These are choosable from the consumptions screen. They work as a recipe, except they have a datetime
attatched, describing when it was made. For instance, a specific soup.

### Targets screen

List targets, latest first. A target consists of a min and/or max per field that the user defines, limited to energy and any nutrients. It's timestamped, so that it's only valid from its timestamp until the next target's.

### Body screen

Entries, latest first: weight, body fat, waist, muscle (% and mass) (lean mass from them), and other measurements named per
entry, each with Δ. On top: 7-day averages and maintenance calories from the weight trend and what was eaten.

### Temp notes screen

Notes, latest first: text and pictures (one or many, from the camera (the back one) or the gallery, with their filenames), stamped
with when the note was made. Deleted a week after that, automatically. Synced; Claude's log-shit skill reads them (the main use).
A tapped picture fills the screen; left/right keys or a swipe go through the note's other pictures.
A note can be marked done (taken care of), by hand or by the skill once it has logged it; the skill skips done notes.
Each tracker has its own (food's, exercise's); the skill reads food's.
A new note doesn't open the keyboard on a phone. Save closes it at once, even with a picture still being read: saving and syncing happen behind; the note is in the list at once ("saving…").

### Sets screen (exercise)

A day's sets, day arrows. A set: time, exercise, a value ± Δ per field of the exercise (negatives allowed), effort ± Δ
if the exercise has it. A set is in the session whose start to end holds its time. Grouped by session (name, start–end;
"No session"), then exercise (with its attributes), then the same values ("weight: 16 kg, reps: 6"), each newest
first; a circle per set (tapped: edit it, delete there), and ↻+ (a plus inside a looping arrow): a new set like them,
now, open to edit. Tapping the exercise or any of its values unfolds the exercise's timeline: a row per set, newest
first, its time, the rest since the set before it (any exercise) and its values; tapped: edit it. Editor "New set" / "Edit set": time, exercise (the user's own and the reference databases', searched; + new exercise), values (the
exercise's last set as hints; a reference exercise's added weight starts at 0). Default Δ: counted units (reps: anything but a measure) exact; measures (kg, s, km…)
and effort from the digits, but effort at failure (RIR 0, RPE 10) exact.

### Exercises screen

The user's own exercises, searchable. An exercise: name; attributes (part of its identity, as foods'); fields (any
number, each a name and a unit: reps, kg, s…); effort (none, RIR: reps in reserve, or RPE 0–10); formulas (each a
name, a unit and a formula: + - * /, parentheses, numbers, names in braces: its fields, earlier formulas, effort, and
bodyweight, the user's latest weight at the set's time; `{distance} / {time} * 60`). Renaming a field keeps the
formulas and targets using it. Deleting an exercise deletes its sets.
Reference databases (gym, calisthenics, cardio; English and Spanish) listed after the user's own, read-only (no 🗑),
editing makes a copy; a progression's steps are a `step` attribute. Their weighted exercises: volume, e1RM (Epley,
reps in reserve counted as done); push-ups, a share of bodyweight (measured); pull-ups, dips, muscle-ups:
bodyweight + added weight; holds and cardio without effort.

### Sessions screen (exercise)

The user's sessions, newest first: name, start–end ("TBD" while running), its sets' count, effort and load; 🗑 (its
sets stay). A session: name, start time, end time (blank: running), effort (optional; session RPE 0–10, ± from the
digits). Load: effort × minutes. New ("+ add session", + → Sessions): with none running, start now and end blank (TBD,
grey); else it edits the running one, end now, cursor on effort. Sessions don't overlap; one runs at most.

### Bucket screen (money)

A bucket: name, currencies (free codes: ARS, USD…; no rates), owners (one or more of the app's users). Its balances
(above zero green, below red; its amounts behind its eye, as on its card); + in at the left, − out at the right; its history, newest first, each a delta to the bucket (who, when, note; a move's other bucket; what it went on: category, item,
quantity, price per unit). Tapping a + or − changes it (not in shared buckets: those only grow). ✕ cancels one (a move: both sides): if nobody else can have it yet (not synced), it's gone; else an
entry reversing it is added and both stay, struck through. Amounts: "1.500" and "1,500" are 1500, "18,5" 18.5.
✎: name, currencies, owners, shared with, archive, delete. Shared: with people from the user's list (their keys, added
by their link or QR; the user's own on People you share with), taken in at once by whoever has the sharer on theirs;
anyone in it adds more of theirs, nobody leaves. Its secret is made of a share from each person (from their backup's
secret); it syncs through the backup server, nothing else of anyone's. Deleted once everyone in it has asked.
Several people: what's whose. Money put in is the putter's, unless given to the bucket (then everyone's alike; or
later: Give to the bucket); moved out to one's own bucket, the taker's; spending, everyone's alike, whoever wrote it.
Who owes whom: the payments that even it up, per currency; the payer marks one paid, it counts once the payee confirms.

### Exercise targets screen

Like the targets screen: latest first, each valid from its timestamp until the next one's. A target: exercises, each
with checks: conditions over its sets in a window chosen per check (the day, or the last 7 days). Written with
( ) + - * /, numbers, comparisons (< <= > >=), && ||, and over the window's sets sum, mean, min, max (of a field, or
of an expression per set) and count() (how many): `sum({reps}) >= 100`, `max({kg}) >= 20 || count() >= 5`. min and
max of two or more values: the smaller or bigger. The active target's checks show met or not, now.

### Users screen

Starts with a default user. List of users; tapping one switches to it, and each can be renamed or
deleted (not the last one). Consumptions, targets, body measurements, temp notes, sets, exercise targets, sessions and people
belong to the current user; buckets to their owners; foods, exercises and config are shared.

### Config screen

- In blocks: General, Dashboard, Food database, Exercise database.
- General:
  - Backup (button)
  - Offset for day start. Default, 0500
  - Error intervals hold (% of the probability). Default, 90
  - App version: "v" and its build date, YYYYMMDDHHmm, in its own pill right of the sync status icon on the homescreen (switch, off by default)
- Dashboard:
  - Style (a dropdown): gauges or bars
  - 7-day calorie correction caps: min, max
  - Energy chart (switch); square, else round (switch)
  - Only nutrients with a target (switch; off: calories, protein, fat, carbs always too)
  - Ghost of the uncapped calorie bar (switch)
- Food database: reference databases (a switch each); calories in food searches (switch, on by default)
- Exercise database: reference databases (a switch each: gym and calisthenics on, cardio off)
- Backup: encrypted on the device, one blob per public key on the server; a invite code to start. The secret moves
  to other devices as a QR link (the Android app scans it) or text, and can be changed (signed by the old key).
  Claude's log-shit skill syncs as
  one more device: it adds, changes and deletes consumptions, foods, recipes, body measurements, exercise sets and sessions,
  adds, changes and cancels money entries (not in shared buckets), changes targets, and reads temp notes. A food gets only the values its source states (label, database); the rest stay `NaN`, never filled in. Temp notes' pictures are encrypted files of their own beside the backup, deleted by the server after 10 days.
  Devices on one secret sync (same users, same config but the selected user and language): each keeps the last synced backup and
  merges in what changed there since, then uploads (compare-and-swap; first sync: like an import's Merge). On opening and
  reopening, soon after a change, every 15 minutes, and within 5 s of another device's upload while shown (a check
  by the backup's hash). A row changed differently on two devices is a merge conflict: the
  user picks a side. The device also sends the server a copy of what it merged, for debugging (the newest 2 kept). Restore and import's Replace warn they replace data.
