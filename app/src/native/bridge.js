// The Android app runs this web app in a WebView inside it, as the engine under its native screens
// (docs/execution/2026-11-03-native-ui.md). The app gives it `window.NativeBridge`:
//   NativeBridge.handles(path) -> whether a native screen shows that route (the web screen then draws nothing);
//   NativeBridge.post(json)    -> a message to the app.
// The app calls in through `window.core`: call (once), watch (again whenever the data it reads changes, like
// useLiveQuery), unwatch, go/replace/back (the router: the web app's hash stays the one navigation state;
// back with nothing to go back to sends `exit`).
import { liveQuery } from 'dexie'
import { getConfig } from '../db'
import { onState } from '../backup'
import { onLockChange } from '../moneyLock'
import { today } from '../time'
import { setLang } from '../i18n'
import * as views from './core'

export const native = typeof window !== 'undefined' ? window.NativeBridge ?? null : null

/** The route's path ("/", "/consumptions", "/foods/abc"), without its query. */
export const routePath = () => (location.hash.slice(1) || '/').split('?')[0]

/** Whether a native screen shows the current route. */
export const nativeRoute = () => !!native?.handles(routePath())

export function startBridge() {
  const post = (m) => native.post(JSON.stringify(m))
  const fail = (e) => String(e?.message ?? e)
  const watches = new Map() // id -> {name, args, sub}

  // Every view in the device's language: read first, so a view also re-runs when the language changes.
  const inLanguage = async (name, args) => {
    setLang((await getConfig()).language)
    return views[name](...args)
  }

  function subscribe(id, name, args) {
    const w = { name, args }
    w.sub = liveQuery(() => inLanguage(name, args)).subscribe({
      next: (value) => post({ type: 'watch', id, value }),
      error: (e) => post({ type: 'watch', id, error: fail(e) }),
    })
    watches.set(id, w)
  }
  // Views of "today" re-run when the day changes: live queries only re-run on database changes.
  const rerunAll = () => {
    for (const [id, w] of watches) {
      w.sub.unsubscribe()
      subscribe(id, w.name, w.args)
    }
  }
  let day = null
  const checkDay = async () => {
    const d = today((await getConfig()).dayStart)
    if (day && d !== day) rerunAll()
    day = d
  }
  setInterval(checkDay, 30_000)
  checkDay()
  // Money locked or opened (moneyLock.js) isn't a database change either: its views come again.
  onLockChange(rerunAll)

  window.core = {
    async call(id, name, args = []) {
      try {
        post({ type: 'reply', id, ok: true, value: (await inLanguage(name, args)) ?? null })
      } catch (e) {
        post({ type: 'reply', id, ok: false, error: fail(e) })
      }
    },
    watch: (id, name, args = []) => subscribe(id, name, args),
    unwatch(id) {
      watches.get(id)?.sub.unsubscribe()
      watches.delete(id)
    },
    // The app came back to the foreground: the day may have changed while it slept.
    resume: () => checkDay(),
    go: (path) => (location.hash = path),
    replace: (path) => location.replace(`#${path}`),
    // Android's back: a step back through the routes, or out of the app from the first one. The WebView's own
    // canGoBack skips entries added without a tap in the page (Chromium's back-button intervention), which the native
    // screens' go() are, so the page's Navigation API decides.
    back() {
      if (window.navigation ? navigation.canGoBack : history.length > 1) history.back()
      else post({ type: 'exit' })
    },
  }
  const route = () => post({ type: 'route', path: location.hash.slice(1) || '/' })
  window.addEventListener('hashchange', route)
  // Before a reload's next page says "ready", so the app holds its calls until then.
  window.addEventListener('pagehide', () => post({ type: 'unload' }))
  onState(() => post({ type: 'sync', value: views.syncStatus() }))
  post({ type: 'ready', path: location.hash.slice(1) || '/', sync: views.syncStatus() })
}
