// shit-tracker in a terminal: the web app's logic and sync (engine.js) under text screens (host.js, screens/).
import { setVisible, start, stop } from './engine.js'
import { Host } from './host.js'
import { ROUTES } from './routes.js'

let app
try {
  app = await start()
} catch (e) {
  process.stderr.write(`${e.message}\n`)
  process.exit(1)
}

const route = process.argv[2] ?? '/'
let quitting = false
const host = new Host(app, ROUTES, async () => {
  if (quitting) return process.exit(1) // a second Ctrl-C: out now
  quitting = true
  // Changes not synced yet go up first (as the Android app stays up until synced), a few seconds at most.
  const s = app.core.backup()
  if (s.on && !s.synced) {
    process.stdout.write('Syncing…\n')
    await Promise.race([app.core.backupSync(), new Promise((r) => setTimeout(r, 10_000))])
  }
  await stop()
  process.exit(0)
})
// Leaving the terminal is leaving the app: Money locks, the backup syncs (as a browser tab hidden).
host.term.onFocus = setVisible
process.on('SIGTERM', () => host.quit())
process.on('SIGHUP', () => host.quit())
host.start(route)
