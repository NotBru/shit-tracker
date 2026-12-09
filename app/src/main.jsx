import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRoute } from './components'
import { expireNotes, getConfig } from './db'
import { setCoverage } from './stats'
import { setLang } from './i18n'
import Home from './screens/Home'
import Consumptions from './screens/Consumptions'
import ConsumptionInfo from './screens/ConsumptionInfo'
import { FoodEditor, FoodList } from './screens/Foods'
import Config from './screens/Config'
import Targets from './screens/Targets'
import External from './screens/External'
import Users from './screens/Users'
import Breakdown from './screens/Breakdown'
import Explore from './screens/Explore'
import Graphs from './screens/Graphs'
import Body from './screens/Body'
import Backup from './screens/Backup'
import Notes from './screens/Notes'
import Sets from './screens/Sets'
import Exercises from './screens/Exercises'
import ExerciseTargets from './screens/ExerciseTargets'
import Sessions from './screens/Sessions'
import { Bucket, MoneyGate, People, PersonLink } from './screens/Money'
import { startAutoSync } from './backup'
import { native, nativeRoute, startBridge } from './native/bridge'
import { trackViewport } from './viewport'
import './styles.css'

function App() {
  const { parts, query } = useRoute()
  // The error intervals' coverage is set before anything is drawn (stats.js).
  const config = useLiveQuery(getConfig)
  if (!config) return null
  setCoverage(config.coverage)
  setLang(config.language)
  // In the Android app, a route with a native screen is drawn by the app, over this (native/bridge.js).
  if (nativeRoute()) return null
  const [a, b] = parts
  if (a === 'consumptions' && b) return <ConsumptionInfo id={b} nutrient={query.nutrient} />
  if (a === 'consumptions') return <Consumptions day={query.day} add={query.new != null} />
  if (a === 'targets') return <Targets add={query.new != null} />
  if (a === 'config') return <Config />
  if (a === 'backup') return <Backup secret={query.secret} />
  if (a === 'users') return <Users />
  if (a === 'body') return <Body add={query.new != null} />
  if (a === 'notes') return <Notes add={query.new != null} tracker={query.tracker} />
  if (a === 'sets') return <Sets day={query.day} add={query.new != null} exercise={query.exercise} />
  if (a === 'exercises') return <Exercises add={query.new != null} />
  if (a === 'sessions') return <Sessions add={query.new != null} />
  if (a === 'bucket') return <MoneyGate screen><Bucket id={b} /></MoneyGate>
  if (a === 'people') return <MoneyGate screen><People /></MoneyGate>
  if (a === 'person') return <MoneyGate screen><PersonLink key={query.key} personKey={query.key} name={query.name} /></MoneyGate>
  if (a === 'exercise-targets') return <ExerciseTargets add={query.new != null} />
  if (a === 'graphs') return <Graphs days={query.days} end={query.end} />
  if (a === 'explore') return <Explore nutrient={b} />
  if (a === 'breakdown') return <Breakdown key={`${b} ${query.from} ${query.to}`} nutrient={b} from={query.from} to={query.to} win={query.win} per={query.per} />
  if (a === 'foods' && b === 'external') return <External initialQuery={query.q} />
  if (a === 'foods') return b ? <FoodEditor id={b} tab={query.tab} nutrient={query.nutrient} log={query.log} nested={query.in} name={query.name} forLog={query.for === 'consumption'} /> : <FoodList />
  return <Home query={query} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Service workers need a secure context (HTTPS or localhost); only used in production builds.
// Not in the Android app: it serves this build itself, offline (native/bridge.js).
if (import.meta.env.PROD && !native && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js')
}

// Ask the browser not to evict our IndexedDB data under storage pressure.
navigator.storage?.persist?.()

trackViewport()
startAutoSync()
if (native) startBridge()

// Temp notes go a week after they're made: checked as the app opens and every hour while it's open.
expireNotes()
setInterval(expireNotes, 60 * 60 * 1000)
