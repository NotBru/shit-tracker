// Checks the exercise reference databases (src/exerciseDbs.js): ids unique, no two entries the same exercise (name and
// attributes) in either language, every formula parses for its exercise, every attribute translated to Spanish.
// node scripts/exercise-dbs-check.mjs
import { EXERCISE_DBS, referenceExercises } from '../src/exerciseDbs.js'
import { parse } from '../src/formula.js'

let problems = 0
const fail = (msg) => { problems++; console.log(msg) }
// Kept as they are in Spanish (the words Argentine gyms use, or the same word).
const SAME = new Set(['sumo', 'goblet', '45°', 'Smith', 'database', 'Cardio'])

const [en, es] = [referenceExercises('en'), referenceExercises('es')]
const ids = new Set()
for (const x of en) {
  if (ids.has(x.id)) fail(`id twice: ${x.id}`)
  ids.add(x.id)
}
for (const [lang, list] of [['en', en], ['es', es]]) {
  const seen = new Map()
  for (const x of list) {
    const key = `${x.name.toLowerCase()}|${x.attributes.map(([k, v]) => `${k}:${v}`).sort().join(',')}`
    if (seen.has(key)) fail(`${lang}: ${x.id} is the same exercise as ${seen.get(key)}: ${key}`)
    seen.set(key, x.id)
    const keys = new Set(x.fields.map((f) => f.key))
    x.formulas.forEach((f, i) => {
      const before = new Set([...keys, ...x.formulas.slice(0, i).map((g) => g.key)])
      try {
        parse(f.formula, {
          resolve: (n) => {
            const k = n.slice(1)
            return n.startsWith('@') && (k === 'bodyweight' || (k === 'effort' && x.effort) || before.has(k)) ? k : null
          },
        })
      } catch (e) {
        fail(`${x.id}: ${f.name}: ${e.message}`)
      }
    })
  }
}
en.forEach((x, i) => {
  const y = es[i]
  x.attributes.forEach(([k, v], j) => {
    const [ke, ve] = y.attributes[j]
    if (k === ke && !SAME.has(k)) fail(`${x.id}: key “${k}” not translated`)
    if (v === ve && !SAME.has(v) && k !== 'database') fail(`${x.id}: “${k}: ${v}” not translated`)
  })
})
for (const [, prefix] of EXERCISE_DBS) console.log(`${prefix}: ${en.filter((x) => x.db === prefix).length}`)
console.log(problems ? `${problems} problems` : 'ok')
process.exit(problems ? 1 : 0)
