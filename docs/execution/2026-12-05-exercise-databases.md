# Exercise databases: gym, calisthenics, cardio (proposal)

- **Date:** 2026-12-05
- **Status:** accepted; built in [2026-12-08-exercise-databases-built](2026-12-08-exercise-databases-built.md) (the open questions' answers there)
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Exercises screen; Config: food
  database's reference databases); request in chat

## Context

Exercises are only the user's own so far. The request: a researched list of exercises, gym and calisthenics, as
separate databases so either can be switched off.

## Proposal

### Databases

Like the food reference databases (CIQUAL, USDA): a JSON file each in `app/public/`, read-only, and a switch each in
Config ("Exercise database"):

| Database | What | Entries |
|----------|------|---------|
| **Gym** | barbell, dumbbell, kettlebell, cable, machine | ~75 |
| **Calisthenics** | bodyweight, bar, rings, parallettes; each progression's steps as their own entries | ~95 |
| **Cardio** | distance and time: run, bike, row, swim… | ~14 |

Cardio isn't in the request; it's its own database so it can stay off.

### What a reference exercise is

The same shape as the user's own (`exercise.js`): name, attributes, fields with units, effort, formulas. As with
reference foods:
- Sets can use it directly; it can't be deleted (no 🗑).
- ✎ opens a copy to save as your own.
- It's searched with the user's own exercises, its database's switch deciding whether it shows.

**Names:** short, with the variant as attributes, as foods do: "Bench press" + equipment: dumbbell, angle: incline;
not free-exercise-db's "Dumbbell Bench Press - Incline". Each entry has its English and Spanish name (Argentine gym
words: estocadas, vuelos laterales, polea al pecho, sillón de cuádriceps).

### Field templates

Every entry uses one of these. "e1RM" is Epley's estimated one-rep max, counting the reps left in reserve as done
(an RIR-adjusted Epley).

| Template | Fields | Effort | Formulas |
|----------|--------|--------|----------|
| **Weighted** | kg, reps | RIR | volume kg = `{kg} * {reps}`; e1RM kg = `{kg} * (1 + ({reps} + {effort}) / 30)` |
| **Two dumbbells** | kg (each), reps | RIR | volume kg = `2 * {kg} * {reps}`; e1RM kg (each) as Weighted |
| **One side** | kg, reps (each side) | RIR | volume kg = `2 * {kg} * {reps}` |
| **Bodyweight, known share** | reps | RIR | load kg = `{bodyweight} * share`; volume kg = `{load} * {reps}` |
| **Bodyweight + added** | added kg, reps | RIR | load kg = `{bodyweight} + {added kg}`; volume kg; e1RM kg = `{load} * (1 + ({reps} + {effort}) / 30)` |
| **Bodyweight, reps only** | reps | RIR | none (no researched share) |
| **Hold** | s | none | none |
| **Weighted hold / carry** | kg, s (or m) | none | none |
| **Cardio** | km, min | none | pace min/km = `{min} / {km}`; speed km/h = `{km} / {min} * 60` |

**Shares of bodyweight**, push-ups only: the peak force on the hands as a fraction of body mass, measured by Wurm,
Ebben et al. ("Kinetic analysis of several variations of push-ups"; 23 recreationally fit adults):

| Push-up | Share |
|---------|-------|
| knees | 0.49 |
| hands on a 30 cm box | 0.55 |
| hands on a 61 cm box | 0.41 |
| regular | 0.64 |
| feet on a 30 cm box | 0.70 |
| feet on a 61 cm box | 0.74 |

Pull-ups, chin-ups, dips and muscle-ups count the whole bodyweight, plus anything added (the usual convention: it
overstates the load by the hanging forearms, a few %). Squats, lunges, rows and pistols: no share found that holds
up, so they log reps only, rather than invent one.

### Gym (~75)

Attributes in brackets; each bracket value is its own entry. Template: Weighted unless noted.

**Chest**
- Bench press / Press de banca [barbell; dumbbell: Two dumbbells] [flat; incline; decline (barbell)]
- Chest press / Press de pecho en máquina [machine]
- Fly / Aperturas [dumbbell: Two dumbbells; cable (crossover / cruce de poleas); machine (pec deck)]

**Back**
- Deadlift / Peso muerto [barbell] [conventional; sumo]; Trap-bar deadlift / Peso muerto con barra hexagonal
- Romanian deadlift / Peso muerto rumano [barbell; dumbbell: Two dumbbells]
- Row / Remo [barbell (bent over); dumbbell, one arm: One side; seated cable / en polea baja; T-bar; chest-supported machine]
- Lat pulldown / Polea al pecho [wide; close / neutral grip]
- Pullover [dumbbell; cable]
- Face pull [cable]
- Shrug / Encogimientos [barbell; dumbbell: Two dumbbells]
- Back extension / Hiperextensiones [45° bench; added kg optional: Bodyweight + added]

**Shoulders**
- Overhead press / Press militar [barbell, standing; dumbbell, seated: Two dumbbells; machine]
- Lateral raise / Vuelos laterales [dumbbell: Two dumbbells; cable: One side; machine]
- Rear delt fly / Vuelos posteriores [dumbbell: Two dumbbells; machine (reverse pec deck)]
- Front raise / Vuelos frontales [dumbbell: Two dumbbells; plate]
- Upright row / Remo al mentón [barbell; cable]

**Arms**
- Biceps curl / Curl de bíceps [barbell; EZ bar; dumbbell: Two dumbbells; cable]
- Hammer curl / Curl martillo [dumbbell: Two dumbbells]
- Preacher curl / Curl predicador [EZ bar; machine]
- Triceps pushdown / Extensión de tríceps en polea [rope; bar]
- Overhead triceps extension / Extensión de tríceps tras nuca [dumbbell; cable]
- Skull crusher / Press francés [EZ bar]
- Close-grip bench press / Press de banca agarre cerrado [barbell]

**Legs**
- Squat / Sentadilla [barbell back; barbell front; goblet (dumbbell or kettlebell); Smith machine]
- Hack squat / Sentadilla hack [machine]
- Leg press / Prensa [45°]
- Bulgarian split squat / Sentadilla búlgara [dumbbells: One side, kg = both dumbbells]
- Lunge / Estocadas [dumbbells, walking or in place: One side]
- Step-up / Subida al cajón [dumbbells: One side]
- Leg extension / Sillón de cuádriceps [machine]
- Leg curl / Camilla de isquiotibiales [lying; seated]
- Hip thrust [barbell; machine]
- Hip abduction / adduction / Abductores / aductores [machine]
- Calf raise / Gemelos [standing machine; seated; leg press]

**Core**
- Cable crunch / Crunch en polea
- Pallof press [cable: One side]

**Kettlebell and Olympic**
- Kettlebell swing / Swing con pesa rusa
- Turkish get-up / Levantamiento turco [One side]
- Power clean / Cargada de potencia; Clean and jerk / Envión; Snatch / Arranque [barbell]

**Carries**
- Farmer's walk / Paseo del granjero [Weighted hold / carry: kg each hand, m]

### Calisthenics (~95)

Each step is its own entry, its step as an attribute (as free-exercise-db doesn't have them: no planche, front lever,
L-sit, hollow body or Nordic curl there). The ladders follow r/bodyweightfitness's Recommended Routine, with the
usual skill progressions added.

**Push**
- Push-up / Flexiones [wall; hands on 61 cm box; hands on 30 cm box; knees; regular; feet on 30 cm box; feet on 61 cm box: Bodyweight, known share, the rest reps only] [diamond; wide; archer; pseudo planche; ring; one-arm (assisted / full)]
- Dip / Fondos [support hold (bar; rings): Hold] [negative; parallel bars; rings; Russian; Korean: Bodyweight + added] [bench dip: reps only]
- Pike push-up / Flexiones en pica [floor; feet elevated]
- Handstand push-up / Flexiones en vertical [wall, negative; wall; freestanding; deficit]

**Pull**
- Hang / Colgarse [dead hang; active hang; one arm: Hold]
- Scapular pull / Retracción escapular
- Pull-up / Dominadas [negative; band-assisted; jumping; regular; wide; L-sit; archer; typewriter: Bodyweight + added (band-assisted: reps only)]
- Chin-up / Dominadas supinas [negative; regular; one-arm (assisted / full): Bodyweight + added]
- Row / Remo invertido [vertical (incline); inverted / australian; wide; archer; ring; tuck front lever row]
- Muscle-up [negative; bar; rings: Bodyweight + added]
- Skin the cat [tuck; full]

**Legs**
- Squat / Sentadilla [assisted; bodyweight; jump]
- Split squat / Sentadilla dividida [regular; Bulgarian; deficit]
- Lunge / Estocadas [forward; reverse; walking]
- Step-up / Subida al cajón
- Shrimp squat / Sentadilla camarón [beginner; intermediate; advanced]
- Pistol squat / Sentadilla pistol [assisted; to box; full]
- Sissy squat
- Nordic curl / Curl nórdico [negative; band-assisted; full]
- Glute bridge / Puente de glúteos [both legs; one leg]
- Calf raise / Gemelos [both legs; one leg]

**Core**
- Plank / Plancha abdominal [front; side] [Hold]
- Hollow body hold / Hollow [tuck; full] [Hold]; Arch hold / Superman [Hold]
- Dead bug / Bicho muerto
- Hanging knee raise / Elevación de rodillas colgado; Hanging leg raise / Elevación de piernas colgado; Toes to bar
- Ab wheel / Rueda abdominal [knees; standing]
- Dragon flag [tuck; one leg; full]
- Copenhagen plank / Plancha Copenhague [short lever; long lever] [Hold]
- L-sit [foot supported; tuck; one leg; full] [floor; parallettes; rings] [Hold]; V-sit [Hold]

**Skills (holds)**
- Handstand / Vertical [chest to wall; back to wall; freestanding]
- Crow pose / Cuervo; Frog stand / Rana
- Planche / Plancha [tuck; advanced tuck; straddle; full]
- Front lever [tuck; advanced tuck; one leg; straddle; full]
- Back lever [tuck; advanced tuck; one leg; straddle; full]
- Human flag / Bandera humana [tuck; straddle; full]

### Cardio (~14)

Template: Cardio unless noted.
- Run / Correr [outdoor; treadmill]
- Walk / Caminar
- Hike / Caminata (+ elevation m)
- Cycling / Ciclismo [outdoor; stationary] (+ watts on stationary)
- Rowing machine / Remo ergómetro (m, min; pace min/500 m = `{min} / {m} * 500`; + watts)
- Ski erg (as rowing)
- Elliptical / Elíptico; Stair climber / Escaladora (min only)
- Swimming / Natación (m, min; pace min/100 m) [freestyle; breaststroke; backstroke; butterfly]
- Jump rope / Saltar la soga (min, jumps)

### Spanish

The names above carry their Spanish after the slash. These Argentine gyms say in English, and they stay so in Spanish:
Pullover, Face pull, Hip thrust, Pallof press, Sissy squat, Muscle-up, Skin the cat, Dragon flag, L-sit, V-sit, Front
lever, Back lever, Toes to bar. Ski erg is "Ski erg (esquí)".

**Databases, Config:** Gym / Gimnasio, Calisthenics / Calistenia, Cardio / Cardio. "Exercise database" / "Base de
datos de ejercicios".

**Fields and formulas:** reps / reps, added kg / kg agregados, volume / volumen, e1RM / 1RM estimado, load / carga,
pace / ritmo, speed / velocidad, elevation / desnivel, watts / watts, jumps / saltos, each / por lado (dumbbells: por
mancuerna). Units stay as they are (kg, s, m, km, min).

**Attributes** (key / clave: value / valor):

| English | Español |
|---------|---------|
| equipment | equipo |
| barbell; dumbbell; kettlebell; cable; machine | barra; mancuerna; pesa rusa; polea; máquina |
| EZ bar; Smith machine; T-bar; trap bar; plate; rope; band | barra W; Smith; barra T; barra hexagonal; disco; soga; banda |
| pec deck; reverse pec deck; 45° bench; box; bench | peck deck; peck deck invertido; banco a 45°; cajón; banco |
| bar; rings; parallel bars; parallettes; floor; wall | barra; argollas; paralelas; paralelas bajas; piso; pared |
| angle: flat; incline; decline | ángulo: plano; inclinado; declinado |
| grip: wide; close; neutral | agarre: ancho; cerrado; neutro |
| stance: conventional; sumo | postura: convencional; sumo |
| position: standing; seated; lying; bent over; chest-supported | posición: de pie; sentado; acostado; inclinado; con apoyo de pecho |
| side: one arm; one leg; both legs | lado: a un brazo; a una pierna; a dos piernas |
| squat: back; front; goblet | sentadilla: trasera; frontal; goblet |
| lunge: forward; reverse; walking; in place | estocada: adelante; atrás; caminando; en el lugar |
| step (a progression's) | progresión |
| negative; assisted; band-assisted; jumping; full | negativa; asistida; con banda; con salto; completa |
| tuck; advanced tuck; one leg; straddle | agrupada; agrupada avanzada; a una pierna; piernas abiertas |
| beginner; intermediate; advanced | principiante; intermedia; avanzada |
| short lever; long lever; foot supported | palanca corta; palanca larga; pies apoyados |
| push-up: wall; knees; regular; hands on 30 / 61 cm box; feet on 30 / 61 cm box | flexiones: en la pared; de rodillas; comunes; manos en cajón de 30 / 61 cm; pies en cajón de 30 / 61 cm |
| diamond; wide; archer; pseudo planche; ring; one-arm | diamante; abiertas; arquero; pseudo plancha; en argollas; a un brazo |
| dip: support hold; parallel bars; Russian; Korean; bench dip | fondos: sostén; en paralelas; rusos; coreanos; en banco |
| pike: feet elevated; handstand push-up: freestanding; deficit | pica: pies elevados; vertical: libre; con déficit |
| hang: dead; active | colgarse: pasivo; activo |
| pull-up: L-sit; typewriter; row: vertical (incline); inverted / australian; tuck front lever row | dominadas: en L; máquina de escribir; remo: vertical (inclinado); australiano; en front lever agrupado |
| squat: bodyweight; jump; split squat: Bulgarian; deficit; pistol: to box | sentadilla: libre; con salto; dividida: búlgara; con déficit; pistol: a cajón |
| plank: front; side; ab wheel: standing | plancha: frontal; lateral; rueda: de pie |
| handstand: chest to wall; back to wall; freestanding | vertical: pecho a la pared; espalda a la pared; libre |
| run: outdoor; treadmill; cycling: stationary | correr: al aire libre; en cinta; ciclismo: fija |
| swimming: freestyle; breaststroke; backstroke; butterfly | natación: crol; pecho; espalda; mariposa |

## Alternatives considered

- **Import free-exercise-db** (876 exercises, Unlicense: free to copy). Its names are messy ("Dumbbell Bench Press -
  Incline", "3/4 Sit-Up"), it's in English only, a seventh of it is stretches, and it lacks calisthenics skills and
  progressions. It's still the best place to pick extra gym entries from, without attribution.
- **Import wger's exercises:** each under its own CC-BY-SA licence, so every entry would have to show its author and
  licence.
- **One database with categories:** the request is to switch them off separately; the food side already works by
  database.

## Open questions

1. **A blank field in a formula** (added kg on pull-ups) makes the formula show nothing. Count a blank as 0 for
   formulas? Or should "Bodyweight + added" exercises just ask for 0?
2. **Effort:** RIR for every strength entry (RPE isn't offered by these entries, but a copy can switch it)? Holds and
   cardio without effort?
3. **Cardio:** include it as the third database, or leave it out for now?
4. **Gym's size:** ~75 hand-picked entries, or more taken from free-exercise-db (e.g. every machine variant)?
5. **Progressions as attributes** (one name, a step attribute) rather than names like "Tuck planche": search finds
   both; the list reads better grouped. OK?

## Sources

- [free-exercise-db](https://github.com/yuhonas/free-exercise-db): 876 exercises, Unlicense (images' licence not
  stated: [issue 12](https://github.com/yuhonas/free-exercise-db/issues/12)).
- [wger](https://cdn.jsdelivr.net/gh/wger-project/wger@master/README.md): exercise data under per-entry Creative
  Commons licences.
- r/bodyweightfitness Recommended Routine: progressions for pull-up, squat, dip, hinge, row and push-up, and core
  ([copy of the wiki page](https://reddit.rtrace.io/r/bodyweightfitness/wiki/kb/recommended_routine)).
- [Wurm, Ebben et al., Kinetic analysis of several variations of push-ups](https://ojs.ub.uni-konstanz.de/cpa/article/view/4457):
  push-up shares of body mass. The 0.41 (hands on a 61 cm box) is from a
  [summary](https://breakingmuscle.com/learn/kinetic-analysis-of-the-push-up-which-version-is-hardest); the paper's
  full table wasn't read.
