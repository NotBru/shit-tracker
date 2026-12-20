// The TUI's engine: the web app's logic in Node (browser.js), with its databases back from the last run.
import { dropLock, restoreDatabases, saveDatabases, takeLock } from './browser.js'

export { HOME, ORIGIN, saveDatabases, setVisible } from './browser.js'

/**
 * Loads the app's modules over this data folder's databases: {app} (app.js). `sync`: starts syncing as the web app
 * does on opening (main.jsx). Throws if another process has the folder.
 */
export async function start({ sync = true } = {}) {
  const other = takeLock()
  if (other) throw new Error(`Another shit-tracker (pid ${other}) has this data open.`)
  await restoreDatabases()
  const app = await import('./app.js')
  const config = await app.getConfig()
  app.setCoverage(config.coverage)
  app.setLang(config.language)
  if (sync) {
    app.startAutoSync()
    app.expireNotes()
    setInterval(app.expireNotes, 60 * 60 * 1000).unref()
  }
  return app
}

/** Saves the databases and lets the folder go. */
export async function stop() {
  await saveDatabases()
  dropLock()
}
