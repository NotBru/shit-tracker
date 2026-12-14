---
name: log-shit
description: Log anything the user tracks into their app through the encrypted backup — food (a dump of what they ate, in free text, any language, any number of meals or days, turned into consumptions with honest, wide error margins, asking as many questions as needed), recipes, body measurements (weight, body fat, muscle, waist), money (what they bought and paid, from which bucket; money in; moves and exchanges between buckets), exercise sets and sessions — and change, cancel or delete entries. Use when the user pastes or dictates food logs, purchases, prices or receipts, workouts, "log this", "I ate…", "I paid…", "add these meals", "log my notes", invokes it with nothing else (it then logs their temp notes: text and photos written in the app), asks to put meals, a recipe, money, sets or weigh-ins (a scale's export) into the app, or to fix, change or delete entries in it.
---

# Log anything into the tracker

The user's data lives in the app on their phone, synced through their encrypted backup. The tool syncs with it like
one more of their devices: it keeps a copy, merges in what changed in the backup, and uploads what it changed (the
app's three-way merge, compare-and-swap uploads). So you can add, change and delete consumptions, foods, recipes, body measurements, exercise sets and sessions,
and add, change (or cancel) money entries;
the phone gets them at its next sync (as it's opened, or within 5 s while it's on screen). Everything goes
through one tool:

```sh
node .claude/skills/log-shit/scripts/shit.mjs <command>     # from the repo root
```

| Command | What it does |
|---|---|
| `secret <secret or link>` | Saves the backup secret to `.secrets/backup` (git-ignored). |
| `sync` (or `pull`) | Merges in the backup's changes, uploads this copy's; the copy is `.secrets/backup.json`. Prints users, day start, counts. |
| `find <words…>` | Searches own foods (with how often each was eaten), CIQUAL and USDA, best matches first. |
| `show <id>` | One row in full: `own:<id>` (a recipe with its components' kcal), `log:<id>`, `ciqual:<code>`, `fdc:<id>`. |
| `day <YYYY-MM-DD> [±HH:MM]` | A day's consumptions (from the day start, at that UTC offset) with their `log:` ids and kcal, its body measurements (`body:` ids), sessions (`session:`), sets (`set:`) and money (`money:`). |
| `notes [--all] [±HH:MM]` | Syncs, then lists the food tracker's temp notes not done yet (newest first, times at that offset) and saves their pictures to `.secrets/notes/<id>.jpg` (each listed with its original filename, when known). Done ones follow, one line each; `--all` lists them in full too. |
| `money [<days>] [±HH:MM]` | The buckets (`bucket:` ids, balances, currencies), the money categories, budgets (`budget:`), and the last days' entries (default 7) with their `money:` ids. |
| `exercises <words…>` | Exercises, the user's own (`ex:<id>`) and the reference databases' (`gym:…`, `calisthenics:…`, `cardio:…`), with their fields; most used first. |
| `push <batch.json> [--dry-run]` | Syncs, checks a batch, prints each change with nominal kcal, applies it and syncs. |
| `conflicts` / `resolve <n> here\|backup` | Rows changed differently here and on a device; keep this copy's or the backup's. |
| `copies [<id>]` | The conflict copies devices sent the server when they hit a merge conflict (the newest 2): each one's base, data and backup, saved to `.secrets/conflict-copies/`, with what conflicted. For debugging a conflict a device can't show. |

If there's no secret, ask the user for it: on the phone, Config → Backup → Show secret → Copy (the secret or the link
both work). It gives full read and write access to their backup: keep it in `.secrets/` only, never in the repo,
the chat summary, memory or anywhere else.

For anything the tool doesn't cover, the app's code is the reference: data format in `app/src/db.js`, nutrient and
error maths in `app/src/calc.js`, money in `app/src/money.js`, exercise in `app/src/exercise.js`, categories and their sampling CVs in `app/src/errors.js`, the model in
`docs/execution/2026-10-22-error-model.md`. Read them rather than guessing.

## Workflow

**Invoked with no dump** (a bare `/log-shit`, or "log my notes"): the dump is the user's **temp notes**. In step 1,
run `sync` then `notes`, and go on with the notes as the dump. If there are none, say so and ask what they ate.
**Every call fetches anew**: each `/log-shit`, even the second in a conversation, runs `notes` again and reads its
whole output, never an earlier run's. A note just written can take a while to reach the backup (longer with
pictures): when the user says there is one, run `notes` again.

1. **Sync** first, every time (the phone may have new foods). Read the summary: the user names, the day start.
   Look at `.secrets/backup.json` with `jq` for what helps (only look: changes go through `push`): the user's own foods, their usual portions of a food
   (past consumptions' `amount`/`unit`), their usual meal times, the entry errors they use.
2. **Parse the dump** into a list of (when, what, how much, how prepared). Keep the user's own words next to each.
   With photos or videos, see [Photos](#photos) first. With temp notes, read each note's text and open every picture
   it lists (Read the `.jpg`); their photos follow [Photos](#photos) too. A note's time is when it was written,
   usually just after eating: **take it as the meal's time** and don't ask, unless something says otherwise (the text,
   e.g. "last night", or a picture's filename, metadata or content). Notes marked done are taken care of: skip them,
   unless the user points at one.
3. **Ask** (below) until every entry that matters has an estimate you'd defend. Several rounds are fine.
4. **Pick foods** (below) with `find`/`show`. For corrections, find the rows with `day`.
5. **Write the batch** to the session scratchpad and run `push --dry-run`. Fix every error it reports. Read the
   printout: are the kcal plausible for what was described? A main meal at 80 kcal or a coffee at 600 means a wrong
   food or unit. The ids it prints for new rows are thrown away: the real push makes new ones. To change a new row
   later, take its id from the push's printout or from `find`/`day`, never from the dry run.
6. **Push** without asking for confirmation (the user wants it automatic). Then show the user a compact table: time,
   food, amount ± Δ, ~kcal, and anything you assumed. Say they'll appear at the app's next sync. Corrections are a
   new batch changing (`id`) or deleting those rows, never the same entries pushed again.
   - A batch from temp notes marks them done (`notes`): the ones it logged, and the ones with nothing to log (a
     reminder), so the next run skips them. A **dev note** (about the app itself) goes to `TODOs.md` "Queued" as
     written and is worked on in the same session: ask before marking it done if it isn't clear it's for that.
   - If the upload failed after the batch was applied, `sync` uploads it; don't push the batch again.
   - A **merge conflict** (the same row changed on the phone meanwhile) stops syncing: `conflicts` shows both sides.
     Keep the phone's (`backup`) unless the user says otherwise; ask when it's unclear which is right.
7. **Remember** stable facts with the memory tool: their timezone, which user is them, standing habits ("coffee =
   200 ml with 30 ml whole milk, no sugar", "cooks with olive oil"). Never the secret.

## Money

Notes and dumps carry prices too ("24k ARS for the burger", a receipt's photo, "3800 ARS efectivo"). Each purchase is a
`money` entry, out (−) of a bucket (`money` lists them), with a category and an item:

- **Food bought**: category `food:out` (eaten or made outside: a restaurant, café, bakery, a meal out) or `food:home`
  (groceries, for cooking or eating at home), its item the food (`own:`, `ciqual:`, `fdc:` or a new food's `ref`) with the quantity
  bought (`1 u`, `500 g`). Something bought and not eaten (a 500 g bag of dry beans) is only money, not a consumption.
  A meal out is its food (a restaurant dish: the recipe made for it), 1 u; what came with it goes in the `note`
  ("con papas").
  The user's own Foods (`money` lists them: `food:luxuroid`, "Food (luxuroid)") work the same, in `spendCategory` too.
- **Anything else**: a category the user made (`money` lists them) or a new name, its item free text: **what** was
  bought ("Retacería", "Hilo, soga, velcro"), which Spending's details show; the `note` is only for anything more.
- **Paid back** (someone's share of a meal, a refund): a + with the category (and item) of what it paid back, so
  spending counts it off.
- **Ask for every purchase without a price**, and for the bucket when nothing says it ("efectivo" = the cash bucket,
  "Pagado con MercadoPago" = MercadoPago; a receipt says how it was paid). Its time is the note's or the receipt's.
- One receipt is one entry per line item, each with its own price.
- A + or − of the user's own buckets is changed in place (`"id": "money:…"`, as the app's edit). A move is cancelled
  (`cancel` adds an entry reversing it, the app's Cancel) and made again. Shared buckets (more than one person) are
  the app's only: the tool refuses them.
- **Opening balances**: what a bucket held before it was tracked (the user's "Genesis", "Origin" notes) is
  `"opening": true`: it counts in balances, never as spending or income (Money's spending, runway and budgets).

## Exercise

Sets are of an exercise (`exercises <words>` finds it with its fields): the user's own first, else the reference
databases'. Values by field name or key, as typed in the app's set editor: a measure's ± from its digits (`"24"` kg
→ ± 1), counts (reps) exact, effort (RIR or RPE, as the exercise says) from its digits and exact at failure (RIR 0, RPE
10). A session is a name, a start and an end (no end: running), and an optional effort (session RPE 0–10); sets
belong to the session whose times hold them. Sessions can't overlap.

## Asking

The user wants the best estimate and is happy to answer questions. Ask in **batches of at most 10 questions** per
message, numbered, in time order; send the next batch after the answers, and iterate until everything is asked
(answers may raise new questions; they go in a later batch). **One question per item**: each numbered item asks one
thing, about one food or one meal, with a reasonable default stated ("5. Toast: 2 slices of your Afán bread?
(default: 2 ± 0.5)"). **A number left out of the reply takes its default**: the user answers only the items they
correct, so say that once above the list and never ask for a "yes". When an answer changes what a later default
assumed (it wasn't a protein shake, so "how much whey?" no longer applies), that default doesn't hold: ask again in
the next batch. Never bundle several things into one item ("how much, how was it cooked, and with what oil?" is three
items). Ask only the numbered items: don't preview questions for later batches. More items and more rounds are fine. Up to 4
short ones with concrete options (typical portions, preparations) can go through AskUserQuestion instead. Ask about
anything that could move an entry by more than ~50 kcal or a macro by more than a few grams, and that history or
memory doesn't already answer:

- **Who**, if the backup has several users and it isn't clear. **When**: the date (and time, roughly) of each meal
  (not for a temp note's meal, which has its note's time unless something contradicts it), and their timezone if not
  in memory. A late-night snack before the day start counts for the day before; keep the
  real time.
- **How much**: offer portion options in grams or in things they can picture (a fist of rice ≈ 150 g cooked, a
  palm of meat ≈ 100–120 g). Ask if they weighed it.
- **How it was made**: fried or grilled, with oil or butter and roughly how much, breaded, sauce, dressing, added
  sugar, milk in coffee, whole vs skimmed, raw or cooked weight.
- **What exactly**: variety or brand when the difference is large (regular vs zero soda, full-fat vs light yogurt).
  For meat, the animal and the cut whenever the name fits more than one (vacío, costilla, matambre: beef or pork?),
  even when an own food or a past entry suggests one: a past match is a guess to confirm, not the answer.
- **Leftovers and shared dishes**: how much of the dish did they eat.

Don't ask what doesn't matter (salt, a splash of lemon, black coffee or tea, water) or what the history answers.
Do ask what you're only fairly sure of, when getting it wrong would matter: a question costs the user less than a
wrong entry. Notation you can't read for certain (`300g-162g`: plate minus leftovers? bones?) is asked, not guessed.

### Photos

Photos and videos come with the dump, or are the dump. Look at every one (for a video, frames every second or so);
its time is in the file name or metadata. Then:

- **Recognise before asking.** Match each photo against memory and history: the same plates, cups or place as a
  past entry means that place, and their usual order there is what they had (an Edison cup and medialuna = Capu
  Kinder + medialuna). Name local foods by their local name (medialuna, not "glazed croissant"). Log what you
  recognise as it, without asking; what the photo doesn't show (a side cookie) wasn't there.
- **Keep it proportionate.** A single photo of a simple, recognisable meal gets 0–2 questions, only for what could
  move it by more than ~50 kcal and that neither the photo nor history settles; otherwise log it with honest margins
  and state the assumptions in the summary table, where the user corrects them. The rest below is for
  many photos, mixed dishes or unfamiliar food.
- **Group them into eating occasions** by time and content, and say which photos you put together. Ask, for each
  group you aren't certain of:
  - several photos of one dish: **one serving, or several** (seconds, one each for different people)?
  - one dish across meals (leftovers, a burrito half at lunch, half at dinner): **how much at each**?
  - a photo with no note, or a note with no photo: same meal as another, or one on its own?
- **Name what you see**, ingredient by ingredient, and ask the user to confirm or correct it. Say how sure you are
  ("white cheese, maybe queso cremoso or mozzarella?"). Read labels, scale displays and packaging in the photos.
- **Ask about what a photo can't show**: fillings of wrapped or stacked food (burritos, sandwiches, empanadas), spreads,
  oil and butter in the pan, sauces and dressings, what was in the drink, and whether everything pictured was eaten
  (shared, left over, thrown away).
- **Close with the reconstruction** (several photos or meals only): one last question with the whole list, meal by
  meal, each with its photos and note lines, asking what's wrong or missing. This is a question round, not a
  confirmation to push.

## Picking foods

In order of preference:

1. **Their own food** (`own:<id>`), if it's what they ate: their labels and recipes. The batch carries an exact copy,
   which the app recognises as the same food.
2. **A reference food** (`ciqual:<code>`, `fdc:<id>`) for generic foods. CIQUAL has more prepared dishes and French and
   English names; USDA has household measures (`1 large = 50 g`). Match the state: cooked vs raw weight, drained, with
   or without skin.
3. **A mixed dish** without a close reference: its ingredients, each a consumption with the same `group` (the app
   counts a group as one entry in its breakdown). Include the hidden ones: oil, butter, sugar, sauce.
   - A dish they'll eat again (their usual salad, a house recipe): a **recipe**, a new food with `components`.
   - A pot or tray eaten over several meals (a stew, leftovers, a burrito split between lunch and dinner): a
     **concoction**, a recipe with `madeAt`, its `per` the whole batch's weight (cooked, if they know it), and each
     meal a consumption of it in grams.
4. **A new food** (in `foods`) only when nothing above fits, e.g. a local product or a restaurant dish. Give it your
   best per-100 g values and a category (the CIQUAL subgroup code, which sets its sampling error; leave it out if
   unsure: unknown is the widest), and a wider entry error.

**No close match: look it up, don't settle.** A local cut, dish or pastry that has no close reference is a reason to
search, not to take the nearest one at ε 0.2. Never stand in a reference from another cuisine or cut because its name
sounds alike (tapa de asado is not a US rib-cap steak), and never a sibling recipe with another filling (pastafrola de
dulce de leche is not the membrillo one).
- **Cuts and local foods**: the Argentine table Argenfoods (`http://www.unlu.edu.ar/~argenfoods/Tablas/Grupo/<Grupo>.pdf`,
  e.g. `Carnes.pdf`), then INTA/IPCVA, INAC (Uruguay), labels, and nutrition databases as a last resort. A cut that
  isn't listed: take its raw composition from what you find and apply the cooking change of a listed cut (Argenfoods
  has vacío raw and a la parrilla).
- **Dishes and pastries**: find two or three published recipes (Argentine sites for Argentine food), build a recipe from
  their middle quantities, each component's `delta` covering the spread you found, and `per` the baked/cooked weight.
- The ε then comes from what you found: how far the sources disagree, and how sure you are it's the same thing. Say
  what you used in the summary.

**Tagging estimates**: a new food or recipe you estimated may carry `"attributes": [["database", "Claude estimate"]]`
so the app shows where it came from. A suggestion, not a rule: the tool doesn't add it, and it's left out when the
user says so. Never on a food filled from a label (a photo of it, or its values typed in): those aren't estimates.

**Searching**: words in any order, any case, accents and plurals ignored; English works best (CIQUAL's French names
are searched too). Name the food, then its state: `spinach raw`, `chicken breast roasted`. A brand that names a generic
drink is searched as it (`coca cola` finds the colas); otherwise search the generic name. "With some of the words"
lists near misses when few foods have them all: drop or reword a word.

**A known product: search the web for its label first**, before asking or estimating. A packaged product with no own
food, whose brand or name you know (a note, a photo's packaging, the user's answer): WebSearch it, e.g. `<brand>
<product> EAN` or `información nutricional`. Supermarket pages give the barcode; then fetch
`https://world.openfoodfacts.org/api/v2/product/<barcode>.json` (OFF's search is often down; its barcode API works).
Add it as a new food from that label, with `"attributes": [["database", "OFF"]]` when it came from Open Food Facts (as
the app tags its Open Food Facts foods), and log it at ε 0 when it's that product.
- The product's varieties (regular vs sugar-free) are found the same way: ask which one only after finding them.
- The brand unknown ("patitas"): find which brands sell it, take the leading or original one's label, and an ε wide
  enough to cover the others' values that you found.
- Nothing found: ask for a photo of the label, or estimate it as below.

## Error margins: wide enough to stay correct

The app shows every total as a range and treats a target as met only if the whole range is inside it, so a range that
misses the truth is worse than a wide one. Two knobs per consumption:

- **`delta`**: ± on the amount, read as a **hard bound** (uniform). Pick the amount as the middle of the range the
  true amount surely lies in, and `delta` as its half-width. 100–250 g → `amount: 175, delta: 75`.
  - Weighed: the scale's resolution (1 g), never more: if it's on a scale, don't make up more error. A share of a
    weighed mix (a plate of a weighed salad) is a concoction of the weighed ingredients, eaten by its weight.
  - Counted items of a standard size (an egg, a slice of packaged bread): ±15–25% of their grams.
  - Eyeballed portions ("a plate", "a bowl", "a piece"): ±40–60%.
  - Vague ("some", "a bit", "a handful"): ±75–100% (`delta` may equal `amount`).
- **`entryError`** (relative SD, 0.1 = 10%): the difference between the food logged (its label or reference values)
  and what was eaten: another brand, recipe, cut or preparation, a reference standing in for the real thing, an
  estimate. Not the food's own uncertainty (its fat varies between pieces, a lean or fatty cut, a label's tolerance):
  the app adds that from the food's category, so never raise ε for it, and never ask the user about it.
  - **0 when it's the product on the label**: an own food filled from its label, eaten as that product, as the
    app's form says.
  - 0.05: weighed raw, its reference that exact food (raw chicken breast → CIQUAL raw chicken breast).
  - 0.1 (the app's default): an identified food with a close reference (spit-roasted chicken → CIQUAL roasted).
  - More than 0.1 only for what's still uncertain **after looking it up** ([No close match](#picking-foods)): the
    spread between the sources you found, or a variety the user couldn't say. Not a default for "I didn't look": an ε
    of 0.2 on a stand-in food is a wrong food with a wide bar. A new food you estimated: give it a category, and an ε
    just wide enough that its range covers the references you found.

Rules:
- **Don't leave things out.** Something eaten but not logged biases every total low, and no error bar covers that.
  If there's a real chance of oil, butter, sugar or a sauce, log it with an amount whose range reaches 0, e.g.
  `amount: 8, delta: 8` g of oil.
- Don't shrink a margin because the user wants a target to look met, or to make a total look neat.
- When torn between two portions, take the range that covers both, not one of them.

## Batch format

```json
{
  "user": "Default",
  "foods": [
    { "ref": "empanada-carne", "name": "Empanada de carne, baked", "brand": "", "per": 100, "unit": "g",
      "category": "0103",
      "nutrients": { "energy": 290, "proteins": 11, "fat": 15, "carbohydrates": 28, "fibers": 1.5, "sodium": 450 },
      "units": [{ "amount": 1, "unit": "u", "grams": 90, "delta": 20 }] },
    { "ref": "guiso", "name": "Guiso de lentejas", "madeAt": "2026-10-27T12:00:00-03:00", "per": 1800, "perDelta": 200,
      "components": [
        { "food": "ciqual:20587", "amount": 250, "delta": 10, "unit": "g", "entryError": 0.1 },
        { "food": "own:00000002e7ujdjrw3", "amount": 30, "delta": 15, "unit": "g", "entryError": 0.1 } ] },
    { "id": "own:00000000925sx1ikd", "brand": "Cocinero" }
  ],
  "consumptions": [
    { "at": "2026-10-27T13:30:00-03:00", "food": "empanada-carne", "amount": 2, "delta": 0, "unit": "u",
      "entryError": 0.3, "group": "Lunch: empanadas" },
    { "at": "2026-10-27T21:00:00-03:00", "food": "guiso", "amount": 400, "delta": 100, "unit": "g", "entryError": 0.1 },
    { "id": "log:0mvtigw4uv8vhyyn8", "amount": 150, "delta": 30, "unit": "g" }
  ],
  "body": [
    { "at": "2026-10-28T09:23:00-03:00", "values": { "kg": "75.9", "bodyFat": { "value": "19.9", "delta": 5 }, "muscle": "41.8" } },
    { "id": "body:0mvtlwvdxqvpq45qh", "values": { "waist": null } }
  ],
  "notes": [{ "id": "note:0mvzkhhsu7322dkul", "done": true }],
  "delete": ["log:0mvsg1t9dy9f87v03"]
}
```

- `user`: the exact name of a user in the data (each consumption may name its own `user`).
- `at`, `madeAt`: date, time and UTC offset, always.
- `food`: `own:<id>`, `ciqual:<code>`, `fdc:<id>`, or the `ref` of a new food in the batch (in any order).
- **Numbers as the app's forms take them**: every amount (`amount`, `per`, a unit's two sides, a body value) and
  nutrient is a number or, better, its text keeping its digits (`"170.0"`, `"3,5"`). A `delta` (`perDelta`,
  `fromDelta`) is the ± typed in the form; `null` (or left out, where allowed) is the form's blank: from the digits
  (`"2.3"` → ± 0.1, `"70"` → ± 1), 0 for a counted unit (`u`, `potesito`). An `entryError` of `null` is the form's
  default (10 %).
- `unit`: grams by default. Reference foods take mass units (`g`, `kg`, `oz`), CIQUAL drinks `ml` too, USDA foods
  their household units as listed (`can or bottle (12 fl oz)`: the unit without the leading amount); own foods their
  own unit and units. Convert anything else to grams yourself (and widen `delta` for it).
- `spendCategory`: on a consumption, `"food:out"` (eaten outside) or `"food:home"` (homemade), `null` none; left out on a
  new one, its own food's default, else the last consumption of it's, else a CIQUAL/USDA food's
  (homemade, but none for dishes, sandwiches, pizzas, savoury and bakery pastries, cakes, ice cream; the app's form). On a food, its default (`null` off).
- `group`: optional, the dish's name; the consumptions with the same group are one dish (a group of that name the
  user has within 12 h is joined). `"group": null` on a change takes it out of its group.
- New foods: `nutrients` keys are the app's (`energy` in kcal, `proteins`, `fat`, `carbohydrates`, `saturatedFat`,
  `sugars`, `fibers`, `sodium` in mg, …; `push` lists them if one is wrong). Energy, proteins, fat and carbohydrates
  are required. Give only what the source states: a nutrient it doesn't give stays out (unknown), never filled in.
  Type a label's values as text, as printed (`"3.0"`, not `3`: a number loses its zeros and gets ± 1); a nutrient's
  error is its category's spread plus its digits' ±. `{ "value": "12", "delta": 3 }` types a ± instead of the digits'
  (the form's ± box): only for a value you know is that uncertain (an estimate of yours, a proxy's), never on a
  label's. `per` and `unit` (100 g by default) are what the nutrients are for, `perDelta` the ± of `per`. `units`: `{ "amount", "unit", "grams" }` (`1 u = 170 g`) or
  `{ "amount", "unit", "to", "toUnit" }` (`100 ml = 104 g`), each side's ± `fromDelta` and `delta`.
- **Recipes**: a new food with `components` (each `food`, `amount`, `delta`, `unit`, `entryError`, as consumptions);
  its nutrients come from them. `per` is the amount the components make, by default their sum (the food editor's
  Auto); `"per": null` counts it in portions (the components make 1 `portion`). With `madeAt` it's a concoction.
- **Changes**: an entry with `id` (`own:…` in `foods`, `log:…` in `consumptions`) changes only the fields it gives;
  the rest stays. `nutrients` change per key (`null` clears one), `units` and `components` are replaced whole. A
  consumption's amount changes with `amount`, `delta` and `unit` together. A recipe's `per` stays when its components
  change; `"per": "auto"` makes it their sum again. Reference foods can't be changed: make a new food.
- **Body measurements** (`body`, the app's Body screen): `at` and `values`, fields `kg`, `bodyFat` (%), `muscle` (kg),
  `waist` (cm). A value as text (`"20.0"`, keeping its digits) gets its ± from the digits as the app's form does; as
  `{ "value", "delta" }` a typed ±. Mirror what the user already records (`jq '.tables.weights'`): the same fields and
  the same ± per field, and ask when their past entries differ. A measurement repeating one already there is skipped.
  `id: "body:…"` changes the values it gives (`null` removes one).
  Other measurements: `"extra": [{ "label": "Neck", "unit": "cm", "value": "38.5" }]` (replaces the entry's list).
- `money`: entries added to a bucket: `{ "at", "bucket": "<name or bucket:id>", "amount": -24000, "currency": "ARS",
  "note", "category": "food:out" | "food:home" | "<name>", "item": { "food": "own:…", "amount": 1, "unit": "u" } | { "label", "amount", "unit" } }`.
  `amount` is signed (− out, + in); − takes a category and item (Food's quantity defaults to grams), + one when it pays
  back what went out on it (a friend's share of the pizza: counted off that category's spending). The bucket
  must hold the currency. An entry repeating one already there is skipped. `"opening": true`: an opening balance (no
  category). `{ "id": "money:…", … }` changes a + or − of an unshared bucket: the fields given (`at`, `bucket`,
  `amount`, `currency`, `note`, `opening`, `category` and `item`; `"category": null` takes both off).
- `moves`: `{ "at", "from", "to", "out": { "amount", "currency" }, "in": { "amount", "currency" }, "note" }` (`in`
  defaults to `out`): out of one bucket into another, or the same one in another currency (an exchange).
- `cancel`: `money:` ids, each reversed by a new entry (a move: both sides). Money is never deleted.
- `budgets`: `{ "currency", "limit", "from", "to" }` (days, both included): a limit on money out (Money's budget
  cards); `{ "id": "budget:…", … }` changes it, `delete` takes `budget:` ids. Only when the user asks.
- `sets`: `{ "at", "exercise": "ex:<id>" | "gym:…" | "<name>", "values": { "weight": "24", "reps": 8, "effort": "2" } }`
  (a value may be `{ "value", "delta" }`; a field left out takes its default, e.g. a reference exercise's added
  weight 0). `{ "id": "set:…", … }` changes the fields given (`values` per field, `null` removes one).
- `sessions`: `{ "name", "start", "end" (null: running), "effort": "7" }`; `{ "id": "session:…", … }` changes it.
- `notes`: temp notes (`note:` ids from `notes`) marked done (taken care of) or, with `false`, not done; `text`
  changes what they say.
- `targets`: changes to target rows (`jq '.tables.targets'`): `{ "id": "target:<id>", "values": { "caffeine": { "max": 260 } } }`;
  each nutrient given replaces its bounds (`null` removes it); a new target: `{ "from": "<date, time, offset>",
  "values": … }`, valid from then until the next one. Only when the user asks.
- `users`: `{ "name" }` adds one, `{ "id": "user:<id>", "name" }` renames. `config`: the Config screen's settings
  (`jq '.tables.config'`), as text, e.g. `{ "dayStart": "05:00" }`. Only when the user asks.
- `delete`: `log:`, `own:`, `body:`, `target:`, `note:`, `set:`, `session:` and `budget:` ids (a session's sets stay, in none). A food still used by a consumption or a recipe
  (after the batch) isn't deleted. A note's pictures stay on the server until it deletes them (10 days).
- Change or delete what the user logged themselves only when they asked or agreed to it; your own entries can be fixed
  without asking.

The tool makes the rest: the app's format, random ids. New
rows repeating one already there exactly are skipped, so a batch pushed twice adds nothing.
