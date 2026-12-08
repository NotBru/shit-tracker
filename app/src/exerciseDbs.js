// The exercise reference databases (design.md, Exercises screen; Config: exercise database): gym, calisthenics and
// cardio, read-only exercises listed with the user's own, each database its own switch. Hand-picked, as researched in
// docs/execution/2026-12-05-exercise-databases.md (which ones, the field templates, the push-ups' shares of
// bodyweight, the Spanish), built in docs/execution/2026-12-08-exercise-databases-built.md.
//
// An entry's id ("gym:bench-press-barbell-flat") is what sets and targets point to: never change one. Its names,
// attributes and fields' names are made in the app's language; its fields' keys (what a set's values are stored by)
// and formulas (stored with keys: {@w}) don't depend on it.
// No imports, so Node can check it (scripts/exercise-dbs-check.mjs).

/** [config key, id prefix, English name, Spanish name, on by default, about (English: t() translates it)]. */
export const EXERCISE_DBS = [
  ['exGym', 'gym', 'Gym', 'Gimnasio', true, 'Barbell, dumbbell, kettlebell, cable and machine exercises: ~80.'],
  ['exCalisthenics', 'calisthenics', 'Calisthenics', 'Calistenia', true, 'Bodyweight, bar, rings and parallettes, each progression\'s steps their own entries: ~130.'],
  ['exCardio', 'cardio', 'Cardio', 'Cardio', false, 'Distance and time: running, cycling, rowing, swimming…: ~15.'],
]

// --- Fields and formulas ----------------------------------------------------------------------------------------
// [key, English name, Spanish name, unit, default text (a blank value counts as it)].

const F = {
  w: ['w', 'weight', 'peso', 'kg'],
  wd: ['w', 'weight per dumbbell', 'peso por mancuerna', 'kg'],
  wh: ['w', 'weight per hand', 'peso por mano', 'kg'],
  r: ['r', 'reps', 'reps', ''],
  rs: ['r', 'reps per side', 'reps por lado', ''],
  a: ['a', 'added weight', 'peso agregado', 'kg', '0'],
  s: ['s', 'time', 'tiempo', 's'],
  min: ['t', 'time', 'tiempo', 'min'],
  km: ['d', 'distance', 'distancia', 'km'],
  m: ['d', 'distance', 'distancia', 'm'],
  elev: ['e', 'elevation', 'desnivel', 'm'],
  watts: ['p', 'power', 'potencia', 'W'],
  jumps: ['j', 'jumps', 'saltos', ''],
}

const e1rm = (load) => `${load} * (1 + ({@r} + {@effort}) / 30)`
// [key, English name, Spanish name, unit, formula].
const VOLUME = (formula) => ['vol', 'volume', 'volumen', 'kg', formula]
const LOAD = (formula) => ['load', 'load', 'carga', 'kg', formula]

/** A template: fields, effort, formulas. Bodyweight shares (push-ups) are templates of their own: share(0.64). */
const T = {
  // Weighted: one bar, machine or weight.
  W: { fields: [F.w, F.r], effort: 'rir', formulas: [VOLUME('{@w} * {@r}'), ['e1rm', 'e1RM', '1RM estimado', 'kg', e1rm('{@w}')]] },
  // Two dumbbells: the weight of each.
  D: {
    fields: [F.wd, F.r], effort: 'rir',
    formulas: [VOLUME('2 * {@w} * {@r}'), ['e1rm', 'e1RM per dumbbell', '1RM estimado por mancuerna', 'kg', e1rm('{@w}')]],
  },
  // One side at a time: the weight held, the reps of each side.
  S: { fields: [F.w, F.rs], effort: 'rir', formulas: [VOLUME('2 * {@w} * {@r}')] },
  // Bodyweight plus what's added (a belt, a vest): the whole bodyweight moves.
  BA: {
    fields: [F.a, F.r], effort: 'rir',
    formulas: [LOAD('{@bodyweight} + {@a}'), VOLUME('{@load} * {@r}'), ['e1rm', 'e1RM', '1RM estimado', 'kg', e1rm('{@load}')]],
  },
  // Added weight on a movement that lifts only part of the body (back extensions): no share known, so no formulas.
  AO: { fields: [F.a, F.r], effort: 'rir', formulas: [] },
  // Reps only: no share of bodyweight that holds up.
  R: { fields: [F.r], effort: 'rir', formulas: [] },
  H: { fields: [F.s], effort: '', formulas: [] },
  // A carry: the weight in each hand, how far.
  CARRY: { fields: [F.wh, F.m], effort: '', formulas: [] },
  // Cardio: distance and time.
  C: {
    fields: [F.km, F.min], effort: '',
    formulas: [['pace', 'pace', 'ritmo', 'min/km', '{@t} / {@d}'], ['speed', 'speed', 'velocidad', 'km/h', '{@d} / {@t} * 60']],
  },
  HIKE: {
    fields: [F.km, F.min, F.elev], effort: '',
    formulas: [['pace', 'pace', 'ritmo', 'min/km', '{@t} / {@d}'], ['speed', 'speed', 'velocidad', 'km/h', '{@d} / {@t} * 60']],
  },
  BIKE: {
    fields: [F.km, F.min, F.watts], effort: '',
    formulas: [['speed', 'speed', 'velocidad', 'km/h', '{@d} / {@t} * 60']],
  },
  ERG: { fields: [F.m, F.min, F.watts], effort: '', formulas: [['pace', 'pace', 'ritmo', 'min/500 m', '{@t} / {@d} * 500']] },
  SWIM: { fields: [F.m, F.min], effort: '', formulas: [['pace', 'pace', 'ritmo', 'min/100 m', '{@t} / {@d} * 100']] },
  TIME: { fields: [F.min], effort: '', formulas: [] },
  ROPE: { fields: [F.min, F.jumps], effort: '', formulas: [] },
}

/** Push-ups: the peak force on the hands as a share of body mass (Wurm, Ebben et al.). */
const share = (x) => ({ fields: [F.r], effort: 'rir', formulas: [LOAD(`{@bodyweight} * ${x}`), VOLUME('{@load} * {@r}')] })

// --- Attributes -----------------------------------------------------------------------------------------------------
// Keys, then values: English -> Spanish. A value may be translated per key ("key=value") where it differs.

const KEYS = {
  equipment: 'equipo', angle: 'ángulo', grip: 'agarre', stance: 'postura', position: 'posición', side: 'lado',
  variant: 'variante', step: 'progresión',
}
const VALUES = {
  barbell: 'barra', dumbbell: 'mancuerna', kettlebell: 'pesa rusa', cable: 'polea', machine: 'máquina', 'EZ bar': 'barra W',
  'Smith machine': 'Smith', 'T-bar': 'barra T', 'trap bar': 'barra hexagonal', plate: 'disco', rope: 'soga', bar: 'barra',
  'pec deck': 'peck deck', 'reverse pec deck': 'peck deck invertido', '45° bench': 'banco a 45°', 'leg press': 'prensa',
  bench: 'banco', rings: 'argollas', 'parallel bars': 'paralelas', parallettes: 'paralelas bajas', floor: 'piso', wall: 'pared',
  flat: 'plano', incline: 'inclinado', decline: 'declinado', '45°': '45°',
  wide: 'ancho', close: 'cerrado', neutral: 'neutro',
  conventional: 'convencional', sumo: 'sumo',
  standing: 'de pie', seated: 'sentado', lying: 'acostado', 'bent over': 'inclinado', 'chest-supported': 'con apoyo de pecho',
  'one arm': 'a un brazo', 'one leg': 'a una pierna', 'both legs': 'a dos piernas',
  back: 'trasera', front: 'frontal', goblet: 'goblet', walking: 'caminando', 'in place': 'en el lugar', forward: 'adelante',
  reverse: 'atrás', Bulgarian: 'búlgara', deficit: 'con déficit',
  negative: 'negativa', assisted: 'asistida', 'band-assisted': 'con banda', jumping: 'con salto', full: 'completa',
  regular: 'común',
  tuck: 'agrupada', 'advanced tuck': 'agrupada avanzada', straddle: 'piernas abiertas',
  beginner: 'principiante', intermediate: 'intermedia', advanced: 'avanzada', 'to box': 'a cajón',
  'short lever': 'palanca corta', 'long lever': 'palanca larga', 'foot supported': 'pies apoyados',
  knees: 'de rodillas', 'hands on 30 cm box': 'manos en cajón de 30 cm', 'hands on 61 cm box': 'manos en cajón de 61 cm',
  'feet on 30 cm box': 'pies en cajón de 30 cm', 'feet on 61 cm box': 'pies en cajón de 61 cm',
  diamond: 'diamante', archer: 'arquero', 'pseudo planche': 'pseudo plancha', 'one-arm': 'a un brazo',
  'support hold': 'sostén', Russian: 'rusos', Korean: 'coreanos', 'feet elevated': 'pies elevados', freestanding: 'libre',
  dead: 'pasivo', active: 'activo', 'L-sit': 'en L', typewriter: 'máquina de escribir',
  australian: 'australiano', 'tuck front lever': 'en front lever agrupado', jump: 'con salto',
  side: 'lateral', 'chest to wall': 'pecho a la pared', 'back to wall': 'espalda a la pared',
  outdoor: 'al aire libre', treadmill: 'cinta', stationary: 'fija',
  freestyle: 'crol', breaststroke: 'pecho', backstroke: 'espalda', butterfly: 'mariposa',
  'variant=wide': 'abiertas', 'variant=side': 'lateral', 'step=incline': 'inclinado', 'step=standing': 'de pie',
  'variant=back': 'trasera', 'variant=front': 'frontal', 'step=wall': 'en la pared',
}

// --- The entries -------------------------------------------------------------------------------------------------
// [id (after the database's prefix), English name, Spanish name, template, attributes "key=value; key=value"].

const GYM = [
  // Chest
  ['bench-press-barbell-flat', 'Bench press', 'Press de banca', 'W', 'equipment=barbell; angle=flat'],
  ['bench-press-barbell-incline', 'Bench press', 'Press de banca', 'W', 'equipment=barbell; angle=incline'],
  ['bench-press-barbell-decline', 'Bench press', 'Press de banca', 'W', 'equipment=barbell; angle=decline'],
  ['bench-press-barbell-close-grip', 'Bench press', 'Press de banca', 'W', 'equipment=barbell; grip=close'],
  ['bench-press-dumbbell-flat', 'Bench press', 'Press de banca', 'D', 'equipment=dumbbell; angle=flat'],
  ['bench-press-dumbbell-incline', 'Bench press', 'Press de banca', 'D', 'equipment=dumbbell; angle=incline'],
  ['chest-press-machine', 'Chest press', 'Press de pecho', 'W', 'equipment=machine'],
  ['fly-dumbbell', 'Fly', 'Aperturas', 'D', 'equipment=dumbbell'],
  ['fly-cable', 'Fly', 'Aperturas', 'W', 'equipment=cable'],
  ['fly-pec-deck', 'Fly', 'Aperturas', 'W', 'equipment=pec deck'],
  // Back
  ['deadlift-conventional', 'Deadlift', 'Peso muerto', 'W', 'equipment=barbell; stance=conventional'],
  ['deadlift-sumo', 'Deadlift', 'Peso muerto', 'W', 'equipment=barbell; stance=sumo'],
  ['deadlift-trap-bar', 'Deadlift', 'Peso muerto', 'W', 'equipment=trap bar'],
  ['romanian-deadlift-barbell', 'Romanian deadlift', 'Peso muerto rumano', 'W', 'equipment=barbell'],
  ['romanian-deadlift-dumbbell', 'Romanian deadlift', 'Peso muerto rumano', 'D', 'equipment=dumbbell'],
  ['row-barbell', 'Row', 'Remo', 'W', 'equipment=barbell; position=bent over'],
  ['row-dumbbell-one-arm', 'Row', 'Remo', 'S', 'equipment=dumbbell; side=one arm'],
  ['row-cable-seated', 'Row', 'Remo', 'W', 'equipment=cable; position=seated'],
  ['row-t-bar', 'Row', 'Remo', 'W', 'equipment=T-bar'],
  ['row-machine', 'Row', 'Remo', 'W', 'equipment=machine; position=chest-supported'],
  ['lat-pulldown-wide', 'Lat pulldown', 'Polea al pecho', 'W', 'grip=wide'],
  ['lat-pulldown-close', 'Lat pulldown', 'Polea al pecho', 'W', 'grip=close'],
  ['pullover-dumbbell', 'Pullover', 'Pullover', 'W', 'equipment=dumbbell'],
  ['pullover-cable', 'Pullover', 'Pullover', 'W', 'equipment=cable'],
  ['face-pull', 'Face pull', 'Face pull', 'W', 'equipment=cable'],
  ['shrug-barbell', 'Shrug', 'Encogimientos', 'W', 'equipment=barbell'],
  ['shrug-dumbbell', 'Shrug', 'Encogimientos', 'D', 'equipment=dumbbell'],
  ['back-extension', 'Back extension', 'Hiperextensiones', 'AO', 'equipment=45° bench'],
  // Shoulders
  ['overhead-press-barbell', 'Overhead press', 'Press militar', 'W', 'equipment=barbell; position=standing'],
  ['overhead-press-dumbbell', 'Overhead press', 'Press militar', 'D', 'equipment=dumbbell; position=seated'],
  ['overhead-press-machine', 'Overhead press', 'Press militar', 'W', 'equipment=machine'],
  ['lateral-raise-dumbbell', 'Lateral raise', 'Vuelos laterales', 'D', 'equipment=dumbbell'],
  ['lateral-raise-cable', 'Lateral raise', 'Vuelos laterales', 'S', 'equipment=cable; side=one arm'],
  ['lateral-raise-machine', 'Lateral raise', 'Vuelos laterales', 'W', 'equipment=machine'],
  ['rear-delt-fly-dumbbell', 'Rear delt fly', 'Vuelos posteriores', 'D', 'equipment=dumbbell'],
  ['rear-delt-fly-machine', 'Rear delt fly', 'Vuelos posteriores', 'W', 'equipment=reverse pec deck'],
  ['front-raise-dumbbell', 'Front raise', 'Vuelos frontales', 'D', 'equipment=dumbbell'],
  ['front-raise-plate', 'Front raise', 'Vuelos frontales', 'W', 'equipment=plate'],
  ['upright-row-barbell', 'Upright row', 'Remo al mentón', 'W', 'equipment=barbell'],
  ['upright-row-cable', 'Upright row', 'Remo al mentón', 'W', 'equipment=cable'],
  // Arms
  ['biceps-curl-barbell', 'Biceps curl', 'Curl de bíceps', 'W', 'equipment=barbell'],
  ['biceps-curl-ez-bar', 'Biceps curl', 'Curl de bíceps', 'W', 'equipment=EZ bar'],
  ['biceps-curl-dumbbell', 'Biceps curl', 'Curl de bíceps', 'D', 'equipment=dumbbell'],
  ['biceps-curl-cable', 'Biceps curl', 'Curl de bíceps', 'W', 'equipment=cable'],
  ['hammer-curl', 'Hammer curl', 'Curl martillo', 'D', 'equipment=dumbbell'],
  ['preacher-curl-ez-bar', 'Preacher curl', 'Curl predicador', 'W', 'equipment=EZ bar'],
  ['preacher-curl-machine', 'Preacher curl', 'Curl predicador', 'W', 'equipment=machine'],
  ['triceps-pushdown-rope', 'Triceps pushdown', 'Extensión de tríceps en polea', 'W', 'equipment=rope'],
  ['triceps-pushdown-bar', 'Triceps pushdown', 'Extensión de tríceps en polea', 'W', 'equipment=bar'],
  ['overhead-triceps-extension-dumbbell', 'Overhead triceps extension', 'Extensión de tríceps tras nuca', 'W', 'equipment=dumbbell'],
  ['overhead-triceps-extension-cable', 'Overhead triceps extension', 'Extensión de tríceps tras nuca', 'W', 'equipment=cable'],
  ['skull-crusher', 'Skull crusher', 'Press francés', 'W', 'equipment=EZ bar'],
  // Legs
  ['squat-barbell-back', 'Squat', 'Sentadilla', 'W', 'equipment=barbell; variant=back'],
  ['squat-barbell-front', 'Squat', 'Sentadilla', 'W', 'equipment=barbell; variant=front'],
  ['squat-goblet', 'Squat', 'Sentadilla', 'W', 'variant=goblet'],
  ['squat-smith', 'Squat', 'Sentadilla', 'W', 'equipment=Smith machine'],
  ['hack-squat', 'Hack squat', 'Sentadilla hack', 'W', 'equipment=machine'],
  ['leg-press', 'Leg press', 'Prensa', 'W', 'angle=45°'],
  ['split-squat-bulgarian-dumbbell', 'Split squat', 'Sentadilla dividida', 'S', 'equipment=dumbbell; variant=Bulgarian'],
  ['lunge-dumbbell-walking', 'Lunge', 'Estocadas', 'S', 'equipment=dumbbell; variant=walking'],
  ['lunge-dumbbell-in-place', 'Lunge', 'Estocadas', 'S', 'equipment=dumbbell; variant=in place'],
  ['step-up-dumbbell', 'Step-up', 'Subida al cajón', 'S', 'equipment=dumbbell'],
  ['leg-extension', 'Leg extension', 'Sillón de cuádriceps', 'W', 'equipment=machine'],
  ['leg-curl-lying', 'Leg curl', 'Camilla de isquiotibiales', 'W', 'position=lying'],
  ['leg-curl-seated', 'Leg curl', 'Camilla de isquiotibiales', 'W', 'position=seated'],
  ['hip-thrust-barbell', 'Hip thrust', 'Hip thrust', 'W', 'equipment=barbell'],
  ['hip-thrust-machine', 'Hip thrust', 'Hip thrust', 'W', 'equipment=machine'],
  ['hip-abduction', 'Hip abduction', 'Abductores', 'W', 'equipment=machine'],
  ['hip-adduction', 'Hip adduction', 'Aductores', 'W', 'equipment=machine'],
  ['calf-raise-standing', 'Calf raise', 'Gemelos', 'W', 'equipment=machine; position=standing'],
  ['calf-raise-seated', 'Calf raise', 'Gemelos', 'W', 'equipment=machine; position=seated'],
  ['calf-raise-leg-press', 'Calf raise', 'Gemelos', 'W', 'equipment=leg press'],
  // Core
  ['cable-crunch', 'Cable crunch', 'Crunch en polea', 'W', ''],
  ['pallof-press', 'Pallof press', 'Pallof press', 'S', 'equipment=cable'],
  // Kettlebell and Olympic
  ['kettlebell-swing', 'Kettlebell swing', 'Swing con pesa rusa', 'W', ''],
  ['turkish-get-up', 'Turkish get-up', 'Levantamiento turco', 'S', 'equipment=kettlebell'],
  ['power-clean', 'Power clean', 'Cargada de potencia', 'W', 'equipment=barbell'],
  ['clean-and-jerk', 'Clean and jerk', 'Envión', 'W', 'equipment=barbell'],
  ['snatch', 'Snatch', 'Arranque', 'W', 'equipment=barbell'],
  // Carries
  ['farmers-walk', 'Farmer\'s walk', 'Paseo del granjero', 'CARRY', ''],
]

const CALISTHENICS = [
  // Push
  ['push-up-wall', 'Push-up', 'Flexiones', 'R', 'step=wall'],
  ['push-up-box-61', 'Push-up', 'Flexiones', 0.41, 'step=hands on 61 cm box'],
  ['push-up-knees', 'Push-up', 'Flexiones', 0.49, 'step=knees'],
  ['push-up-box-30', 'Push-up', 'Flexiones', 0.55, 'step=hands on 30 cm box'],
  ['push-up', 'Push-up', 'Flexiones', 0.64, 'step=regular'],
  ['push-up-feet-30', 'Push-up', 'Flexiones', 0.70, 'step=feet on 30 cm box'],
  ['push-up-feet-61', 'Push-up', 'Flexiones', 0.74, 'step=feet on 61 cm box'],
  ['push-up-diamond', 'Push-up', 'Flexiones', 'R', 'variant=diamond'],
  ['push-up-wide', 'Push-up', 'Flexiones', 'R', 'variant=wide'],
  ['push-up-archer', 'Push-up', 'Flexiones', 'R', 'variant=archer'],
  ['push-up-pseudo-planche', 'Push-up', 'Flexiones', 'R', 'variant=pseudo planche'],
  ['push-up-rings', 'Push-up', 'Flexiones', 'R', 'equipment=rings'],
  ['push-up-one-arm-assisted', 'Push-up', 'Flexiones', 'R', 'variant=one-arm; step=assisted'],
  ['push-up-one-arm', 'Push-up', 'Flexiones', 'R', 'variant=one-arm; step=full'],
  ['dip-support-hold-bars', 'Dip', 'Fondos', 'H', 'step=support hold; equipment=parallel bars'],
  ['dip-support-hold-rings', 'Dip', 'Fondos', 'H', 'step=support hold; equipment=rings'],
  ['dip-negative', 'Dip', 'Fondos', 'BA', 'step=negative'],
  ['dip-bars', 'Dip', 'Fondos', 'BA', 'equipment=parallel bars'],
  ['dip-rings', 'Dip', 'Fondos', 'BA', 'equipment=rings'],
  ['dip-russian', 'Dip', 'Fondos', 'BA', 'variant=Russian'],
  ['dip-korean', 'Dip', 'Fondos', 'BA', 'variant=Korean'],
  ['dip-bench', 'Dip', 'Fondos', 'R', 'equipment=bench'],
  ['pike-push-up', 'Pike push-up', 'Flexiones en pica', 'R', 'equipment=floor'],
  ['pike-push-up-feet-elevated', 'Pike push-up', 'Flexiones en pica', 'R', 'variant=feet elevated'],
  ['handstand-push-up-wall-negative', 'Handstand push-up', 'Flexiones en vertical', 'R', 'equipment=wall; step=negative'],
  ['handstand-push-up-wall', 'Handstand push-up', 'Flexiones en vertical', 'R', 'equipment=wall'],
  ['handstand-push-up-freestanding', 'Handstand push-up', 'Flexiones en vertical', 'R', 'variant=freestanding'],
  ['handstand-push-up-deficit', 'Handstand push-up', 'Flexiones en vertical', 'R', 'variant=deficit'],
  // Pull
  ['hang-dead', 'Hang', 'Colgarse', 'H', 'variant=dead'],
  ['hang-active', 'Hang', 'Colgarse', 'H', 'variant=active'],
  ['hang-one-arm', 'Hang', 'Colgarse', 'H', 'side=one arm'],
  ['scapular-pull', 'Scapular pull', 'Retracción escapular', 'R', ''],
  ['pull-up-negative', 'Pull-up', 'Dominadas', 'BA', 'step=negative'],
  ['pull-up-band-assisted', 'Pull-up', 'Dominadas', 'R', 'step=band-assisted'],
  ['pull-up-jumping', 'Pull-up', 'Dominadas', 'BA', 'step=jumping'],
  ['pull-up', 'Pull-up', 'Dominadas', 'BA', 'step=regular'],
  ['pull-up-wide', 'Pull-up', 'Dominadas', 'BA', 'grip=wide'],
  ['pull-up-l-sit', 'Pull-up', 'Dominadas', 'BA', 'variant=L-sit'],
  ['pull-up-archer', 'Pull-up', 'Dominadas', 'BA', 'variant=archer'],
  ['pull-up-typewriter', 'Pull-up', 'Dominadas', 'BA', 'variant=typewriter'],
  ['chin-up-negative', 'Chin-up', 'Dominadas supinas', 'BA', 'step=negative'],
  ['chin-up', 'Chin-up', 'Dominadas supinas', 'BA', 'step=regular'],
  ['chin-up-one-arm-assisted', 'Chin-up', 'Dominadas supinas', 'R', 'variant=one-arm; step=assisted'],
  ['chin-up-one-arm', 'Chin-up', 'Dominadas supinas', 'BA', 'variant=one-arm; step=full'],
  ['inverted-row-incline', 'Inverted row', 'Remo invertido', 'R', 'step=incline'],
  ['inverted-row', 'Inverted row', 'Remo invertido', 'R', 'step=australian'],
  ['inverted-row-wide', 'Inverted row', 'Remo invertido', 'R', 'grip=wide'],
  ['inverted-row-archer', 'Inverted row', 'Remo invertido', 'R', 'variant=archer'],
  ['inverted-row-rings', 'Inverted row', 'Remo invertido', 'R', 'equipment=rings'],
  ['inverted-row-tuck-front-lever', 'Inverted row', 'Remo invertido', 'R', 'variant=tuck front lever'],
  ['muscle-up-negative', 'Muscle-up', 'Muscle-up', 'BA', 'step=negative'],
  ['muscle-up-bar', 'Muscle-up', 'Muscle-up', 'BA', 'equipment=bar'],
  ['muscle-up-rings', 'Muscle-up', 'Muscle-up', 'BA', 'equipment=rings'],
  ['skin-the-cat-tuck', 'Skin the cat', 'Skin the cat', 'R', 'step=tuck'],
  ['skin-the-cat', 'Skin the cat', 'Skin the cat', 'R', 'step=full'],
  // Legs
  ['squat-assisted', 'Squat', 'Sentadilla', 'R', 'step=assisted'],
  ['squat', 'Squat', 'Sentadilla', 'R', 'step=regular'],
  ['squat-jump', 'Squat', 'Sentadilla', 'R', 'variant=jump'],
  ['split-squat', 'Split squat', 'Sentadilla dividida', 'R', ''],
  ['split-squat-bulgarian', 'Split squat', 'Sentadilla dividida', 'R', 'variant=Bulgarian'],
  ['split-squat-deficit', 'Split squat', 'Sentadilla dividida', 'R', 'variant=deficit'],
  ['lunge-forward', 'Lunge', 'Estocadas', 'R', 'variant=forward'],
  ['lunge-reverse', 'Lunge', 'Estocadas', 'R', 'variant=reverse'],
  ['lunge-walking', 'Lunge', 'Estocadas', 'R', 'variant=walking'],
  ['step-up', 'Step-up', 'Subida al cajón', 'R', ''],
  ['shrimp-squat-beginner', 'Shrimp squat', 'Sentadilla camarón', 'R', 'step=beginner'],
  ['shrimp-squat-intermediate', 'Shrimp squat', 'Sentadilla camarón', 'R', 'step=intermediate'],
  ['shrimp-squat-advanced', 'Shrimp squat', 'Sentadilla camarón', 'R', 'step=advanced'],
  ['pistol-squat-assisted', 'Pistol squat', 'Sentadilla pistol', 'R', 'step=assisted'],
  ['pistol-squat-to-box', 'Pistol squat', 'Sentadilla pistol', 'R', 'step=to box'],
  ['pistol-squat', 'Pistol squat', 'Sentadilla pistol', 'R', 'step=full'],
  ['sissy-squat', 'Sissy squat', 'Sissy squat', 'R', ''],
  ['nordic-curl-negative', 'Nordic curl', 'Curl nórdico', 'R', 'step=negative'],
  ['nordic-curl-band-assisted', 'Nordic curl', 'Curl nórdico', 'R', 'step=band-assisted'],
  ['nordic-curl', 'Nordic curl', 'Curl nórdico', 'R', 'step=full'],
  ['glute-bridge', 'Glute bridge', 'Puente de glúteos', 'R', 'side=both legs'],
  ['glute-bridge-one-leg', 'Glute bridge', 'Puente de glúteos', 'R', 'side=one leg'],
  ['calf-raise', 'Calf raise', 'Gemelos', 'R', 'side=both legs'],
  ['calf-raise-one-leg', 'Calf raise', 'Gemelos', 'R', 'side=one leg'],
  // Core
  ['plank', 'Plank', 'Plancha abdominal', 'H', 'variant=front'],
  ['plank-side', 'Plank', 'Plancha abdominal', 'H', 'variant=side'],
  ['hollow-body-hold-tuck', 'Hollow body hold', 'Hollow', 'H', 'step=tuck'],
  ['hollow-body-hold', 'Hollow body hold', 'Hollow', 'H', 'step=full'],
  ['arch-hold', 'Arch hold', 'Superman', 'H', ''],
  ['dead-bug', 'Dead bug', 'Bicho muerto', 'R', ''],
  ['hanging-knee-raise', 'Hanging knee raise', 'Elevación de rodillas colgado', 'R', ''],
  ['hanging-leg-raise', 'Hanging leg raise', 'Elevación de piernas colgado', 'R', ''],
  ['toes-to-bar', 'Toes to bar', 'Toes to bar', 'R', ''],
  ['ab-wheel-knees', 'Ab wheel', 'Rueda abdominal', 'R', 'step=knees'],
  ['ab-wheel-standing', 'Ab wheel', 'Rueda abdominal', 'R', 'step=standing'],
  ['dragon-flag-tuck', 'Dragon flag', 'Dragon flag', 'R', 'step=tuck'],
  ['dragon-flag-one-leg', 'Dragon flag', 'Dragon flag', 'R', 'step=one leg'],
  ['dragon-flag', 'Dragon flag', 'Dragon flag', 'R', 'step=full'],
  ['copenhagen-plank-short', 'Copenhagen plank', 'Plancha Copenhague', 'H', 'step=short lever'],
  ['copenhagen-plank-long', 'Copenhagen plank', 'Plancha Copenhague', 'H', 'step=long lever'],
  ...['foot supported', 'tuck', 'one leg', 'full'].flatMap((step) => [['floor', 'floor'], ['parallettes', 'parallettes'], ['rings', 'rings']]
    .map(([slug, equipment]) => [`l-sit-${step.replace(/ /g, '-')}-${slug}`, 'L-sit', 'L-sit', 'H', `step=${step}; equipment=${equipment}`])),
  ['v-sit', 'V-sit', 'V-sit', 'H', ''],
  // Skills (holds)
  ['handstand-chest-to-wall', 'Handstand', 'Vertical', 'H', 'variant=chest to wall'],
  ['handstand-back-to-wall', 'Handstand', 'Vertical', 'H', 'variant=back to wall'],
  ['handstand', 'Handstand', 'Vertical', 'H', 'variant=freestanding'],
  ['crow-pose', 'Crow pose', 'Cuervo', 'H', ''],
  ['frog-stand', 'Frog stand', 'Rana', 'H', ''],
  ...['tuck', 'advanced tuck', 'straddle', 'full'].map((step) => [`planche-${step.replace(/ /g, '-')}`, 'Planche', 'Plancha', 'H', `step=${step}`]),
  ...['tuck', 'advanced tuck', 'one leg', 'straddle', 'full'].flatMap((step) => [
    [`front-lever-${step.replace(/ /g, '-')}`, 'Front lever', 'Front lever', 'H', `step=${step}`],
    [`back-lever-${step.replace(/ /g, '-')}`, 'Back lever', 'Back lever', 'H', `step=${step}`],
  ]),
  ...['tuck', 'straddle', 'full'].map((step) => [`human-flag-${step}`, 'Human flag', 'Bandera humana', 'H', `step=${step}`]),
]

const CARDIO = [
  ['run-outdoor', 'Run', 'Correr', 'C', 'variant=outdoor'],
  ['run-treadmill', 'Run', 'Correr', 'C', 'equipment=treadmill'],
  ['walk', 'Walk', 'Caminar', 'C', ''],
  ['hike', 'Hike', 'Caminata', 'HIKE', ''],
  ['cycling-outdoor', 'Cycling', 'Ciclismo', 'C', 'variant=outdoor'],
  ['cycling-stationary', 'Cycling', 'Ciclismo', 'BIKE', 'variant=stationary'],
  ['rowing-machine', 'Rowing machine', 'Remo ergómetro', 'ERG', ''],
  ['ski-erg', 'Ski erg', 'Ski erg (esquí)', 'ERG', ''],
  ['elliptical', 'Elliptical', 'Elíptico', 'TIME', ''],
  ['stair-climber', 'Stair climber', 'Escaladora', 'TIME', ''],
  ...['freestyle', 'breaststroke', 'backstroke', 'butterfly'].map((stroke) => [`swimming-${stroke}`, 'Swimming', 'Natación', 'SWIM', `variant=${stroke}`]),
  ['jump-rope', 'Jump rope', 'Saltar la soga', 'ROPE', ''],
]

const ENTRIES = { gym: GYM, calisthenics: CALISTHENICS, cardio: CARDIO }

// --- Made in a language -----------------------------------------------------------------------------------------

const attrs = (text) => text.split(';').map((s) => s.trim()).filter(Boolean).map((s) => s.split('=').map((x) => x.trim()))

function attributeIn(lang, [k, v]) {
  if (lang !== 'es') return [k, v]
  return [KEYS[k] ?? k, VALUES[`${k}=${v}`] ?? VALUES[v] ?? v]
}

function exerciseIn(lang, prefix, dbName, [id, en, es, tpl, attributes]) {
  const tp = typeof tpl === 'number' ? share(tpl) : T[tpl]
  const name = (x) => (lang === 'es' ? x[2] : x[1])
  return {
    id: `${prefix}:${id}`,
    name: lang === 'es' ? es : en,
    attributes: [...attrs(attributes).map((a) => attributeIn(lang, a)), ['database', dbName]],
    fields: tp.fields.map((f) => ({ key: f[0], name: name(f), unit: f[3], ...(f[4] != null && { default: f[4] }) })),
    effort: tp.effort,
    formulas: tp.formulas.map((f) => ({ key: f[0], name: name(f), unit: f[3], formula: f[4] })),
    readOnly: true,
    db: prefix,
  }
}

const cache = new Map()
/** Every reference exercise, made in `lang` ('en' | 'es'): [{id, name, attributes, fields, effort, formulas, readOnly, db}]. */
export function referenceExercises(lang) {
  if (!cache.has(lang)) {
    cache.set(lang, EXERCISE_DBS.flatMap(([, prefix, en, es]) => ENTRIES[prefix].map((e) => exerciseIn(lang, prefix, lang === 'es' ? es : en, e))))
  }
  return cache.get(lang)
}

/** The database (its EXERCISE_DBS row) of a reference exercise's id, or null for the user's own. */
export const exerciseDbOf = (id) => EXERCISE_DBS.find(([, prefix]) => String(id ?? '').startsWith(`${prefix}:`)) ?? null
