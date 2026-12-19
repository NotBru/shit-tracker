// Which screen shows a route (the web app's routes, main.jsx App), the first that matches. Routes not here say
// they're not in the TUI yet.
import { Home } from './screens/home.js'
import { Backup } from './screens/backup.js'
import { ConsumptionInfo, Consumptions } from './screens/consumptions.js'
import { Body } from './screens/body.js'
import { Notes } from './screens/notes.js'
import { Users } from './screens/users.js'
import { Sessions, Sets } from './screens/exercise.js'
import { Config, Targets } from './screens/settings.js'
import { Bucket, EntrySheet, MoveSheet, PasswordSheet } from './screens/money.js'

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
  // The TUI's own: what the apps open as sheets over the homescreen or a bucket.
  [is('money', 'entry'), EntrySheet],
  [is('money', 'move'), MoveSheet],
  [is('money', 'password'), PasswordSheet],
]
