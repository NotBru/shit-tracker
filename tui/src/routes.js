// Which screen shows a route (the web app's routes, main.jsx App), the first that matches.
import { Home } from './screens/home.js'
import { Backup } from './screens/backup.js'
import { ConsumptionInfo, Consumptions } from './screens/consumptions.js'
import { Body } from './screens/body.js'
import { Notes } from './screens/notes.js'
import { Users } from './screens/users.js'
import { ExerciseTargets, Exercises, Sessions, Sets } from './screens/exercise.js'
import { Config, Targets } from './screens/settings.js'
import { Bucket, EntrySheet, MoveSheet, PasswordSheet, People, Person } from './screens/money.js'
import { External, FoodScreen, Foods } from './screens/foods.js'
import { Breakdown, Explore, Graphs } from './screens/analysis.js'
import { Data } from './screens/data.js'

const is = (...want) => (parts) => want.length === parts.length && want.every((w, i) => w === '*' || w === parts[i])

export const ROUTES = [
  [is(), Home],
  [is('backup'), Backup],
  [is('consumptions'), Consumptions],
  [is('consumptions', '*'), ConsumptionInfo],
  [is('body'), Body],
  [is('notes'), Notes],
  [is('users'), Users],
  [is('sets'), Sets],
  [is('sessions'), Sessions],
  [is('targets'), Targets],
  [is('config'), Config],
  [is('bucket', '*'), Bucket],
  [is('people'), People],
  [is('person'), Person],
  [is('foods'), Foods],
  [is('foods', 'external'), External],
  [is('foods', '*'), FoodScreen],
  [is('explore', '*'), Explore],
  [is('breakdown', '*'), Breakdown],
  [is('graphs'), Graphs],
  [is('exercises'), Exercises],
  [is('exercise-targets'), ExerciseTargets],
  // The TUI's own: what the apps open as sheets over the homescreen or a bucket.
  [is('money', 'entry'), EntrySheet],
  [is('money', 'move'), MoveSheet],
  [is('money', 'password'), PasswordSheet],
  [is('data'), Data],
]
