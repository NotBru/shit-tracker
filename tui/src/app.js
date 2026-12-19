// The web app's modules the TUI uses: its views (as the Android app's native screens use them) and what main.jsx
// starts. Loaded once the saved databases are back (engine.js), so nothing reads them before.
export * as core from '../../app/src/native/core.js'
export { liveQuery } from 'dexie'
export { startAutoSync, onState } from '../../app/src/backup.js'
export { expireNotes, getConfig } from '../../app/src/db.js'
export { setCoverage } from '../../app/src/stats.js'
export { setLang, t } from '../../app/src/i18n.js'
export { onLockChange } from '../../app/src/moneyLock.js'
export { addDays, today } from '../../app/src/time.js'
export { categoryName, isFood } from '../../app/src/money.js'
