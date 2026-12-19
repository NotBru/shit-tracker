// The TUI's screens over the web app's views (core.js), as the Android app's native screens are: each screen watches
// the views it shows (re-run whenever the data they read changes, like bridge.js watch) and only lays them out.
// Links come from the views as the web app's routes ("/consumptions?day=…"); `go` opens the screen for one.
import { Terminal, paint } from './term.js'

/** A screen: its route's `query`, the views it watches (`this.data`), render(ui). */
export class Screen {
  constructor(host, query = {}, parts = []) {
    this.host = host
    this.query = query
    this.parts = parts
    this.data = {}
    this.subs = new Map()
    this.scroll = 0
  }
  get core() {
    return this.host.app.core
  }
  get t() {
    return this.host.app.t
  }
  /** What the header calls this screen. */
  get title() {
    return ''
  }
  /** Keeps `this.data[name]` up to date with `load()` (a view, re-run on every change it reads). */
  watch(name, load) {
    this.subs.get(name)?.sub.unsubscribe()
    const { app } = this.host
    const w = { load }
    w.sub = app.liveQuery(async () => {
      app.setLang((await app.getConfig()).language)
      return load()
    }).subscribe({
      next: (v) => {
        this.data[name] = v
        this.host.draw()
      },
      error: (e) => this.host.say(String(e?.message ?? e), 'red'),
    })
    this.subs.set(name, w)
  }
  /** Every view again (the day changed, Money locked or opened: not database changes). */
  rewatch() {
    for (const [name, w] of this.subs) this.watch(name, w.load)
  }
  start() {}
  stop() {
    for (const w of this.subs.values()) w.sub.unsubscribe()
    this.subs.clear()
  }
  render(ui) {
    ui.line(['…', 'grey'])
  }
  /** Runs `f` and shows its {alert} in red, if it has one; true if it went through. */
  async act(f) {
    const r = await f()
    if (r?.alert) {
      this.host.say(r.alert, 'red')
      return false
    }
    return r ?? true
  }
}

/** Parses a route into its parts and query: "/foods/abc?tab=info" -> {parts: ['foods', 'abc'], query: {tab: 'info'}}. */
export function parseRoute(route) {
  const [path, qs = ''] = route.split('?')
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: Object.fromEntries(new URLSearchParams(qs)) }
}

const SYNC_STYLE = { off: 'grey', synced: 'green', waiting: 'yellow', syncing: 'yellow', unreachable: 'yellow', error: 'red', conflict: 'violet' }

export class Host {
  /** `app`: app.js's modules; `routes`: [[test(parts) -> bool, Screen class]], the first that matches. */
  constructor(app, routes, onQuit) {
    this.app = app
    this.routes = routes
    this.onQuit = onQuit
    this.stack = []
    this.term = new Terminal(this)
    this.sync = app.core.syncStatus()
  }

  get screen() {
    return this.stack.at(-1)
  }

  start(route = '/') {
    this.app.onState(() => {
      this.sync = this.app.core.syncStatus()
      this.draw()
    })
    // Views of "today" again when the day changes; Money's when it locks or opens.
    let day = null
    const checkDay = async () => {
      const d = this.app.today((await this.app.getConfig()).dayStart)
      if (day && d !== day) for (const s of this.stack) s.rewatch()
      day = d
    }
    setInterval(checkDay, 30_000).unref()
    checkDay()
    this.app.onLockChange(() => {
      for (const s of this.stack) s.rewatch()
    })
    this.go(route)
    this.term.start()
  }

  draw() {
    this.term.draw()
  }
  say(text, style) {
    this.term.say(text, style)
  }
  ask(text) {
    return this.term.ask(text)
  }
  run(f) {
    this.term.run(f)
  }

  /** Opens the screen for `route` over this one (`replace`: instead of it). */
  go(route, { replace = false } = {}) {
    const { parts, query } = parseRoute(route)
    const match = this.routes.find(([test]) => test(parts))
    if (!match) {
      this.say(`${route}: not in the TUI yet (it is in the web and Android apps).`, 'yellow')
      return
    }
    const screen = new match[1](this, query, parts)
    screen.route = route
    if (replace && this.stack.length) this.stack.pop().stop()
    this.stack.push(screen)
    this.term.mode = 'normal'
    this.term.focus = null
    screen.start()
    this.draw()
  }

  /** Opens `screen` (made here, not from a route) over this one: editors, as the apps' sheets. */
  push(screen) {
    this.stack.push(screen)
    this.term.mode = 'normal'
    this.term.focus = null
    screen.start()
    this.draw()
  }

  /** Back to the screen before (the homescreen if there's none); from the homescreen, `quit` quits. */
  back(quit = false) {
    if (this.stack.length > 1) {
      this.stack.pop().stop()
      this.term.mode = 'normal'
      this.term.focus = null
      this.draw()
    } else if (this.screen.route !== '/') this.go('/', { replace: true }) // opened first by its route: home is under it
    else if (quit) this.quit()
  }

  quit() {
    for (const s of this.stack) s.stop()
    this.term.end()
    this.onQuit()
  }

  /** The header: back, the sync status (-> Backup), the screen's title; then the screen's own header line, if any. */
  header(ui) {
    const s = this.sync
    const dot = ui.button(`● ${s.label ?? syncWord(s.state)}`, () => this.go('/backup'), SYNC_STYLE[s.state] ?? 'grey')
    const back = this.stack.length > 1 ? ui.button('‹ back', () => this.back()) : null
    ui.line(back, back && '  ', dot, '  ', [this.screen.title, 'bold'])
    this.screen.header?.(ui)
    ui.line(['─'.repeat(ui.cols), 'grey'])
  }
}

const syncWord = (state) => ({ off: 'no backup', synced: 'synced', waiting: 'waiting', syncing: 'syncing', unreachable: 'out of reach', error: 'sync failed', conflict: 'conflict' }[state] ?? state)

export { paint }
