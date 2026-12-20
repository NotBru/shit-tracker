// The terminal: a frame of lines (header, the screen's body, footer) drawn whole on every change, and the keys.
//
// A screen draws itself into a `UI` (below): lines of text and elements (buttons, inputs). Every element is reached
// the way Vimium reaches links: Esc shows a label of a few letters at each one in sight, and typing a label presses
// that button or puts the cursor in that box. Modes:
//   normal  j/k ↓/↑ scroll, ^d/^u half a page, g/G top/bottom, h/⌫ back, q back (quits from home), ? keys,
//           Esc or f: hints; Tab: the first box
//   hints   type a label; ⌫ un-types; Esc back to normal
//   insert  typing edits the box; Enter its action (else the screen's save); Tab/S-Tab next/previous box;
//           Esc leaves it and shows the hints
// Ctrl-C quits from anywhere.
import readline from 'node:readline'
import stringWidth from 'string-width'

// --- Styles ------------------------------------------------------------------------------------------------------

const SGR = {
  bold: '1', dim: '2', italic: '3', underline: '4', inverse: '7', strike: '9',
  red: '31', green: '32', yellow: '33', blue: '34', magenta: '35', cyan: '36', white: '37', grey: '90',
  // The app's macro colours (design.md): protein red, fat mustard, carbs white-ish, calories green.
  prot: '38;5;203', fat: '38;5;178', carb: '38;5;255', kcal: '38;5;77', violet: '38;5;141', orange: '38;5;208',
  hint: '1;30;43', hintTyped: '2;30;43', focus: '4;1', panel: '48;5;236',
}
/** An SGR name, or a colour as fg=r,g,b / bg=r,g,b (24-bit, for pictures: the pie). */
const sgr = (s) => SGR[s] ?? (/^(fg|bg)=\d+,\d+,\d+$/.test(s) ? `${s[0] === 'f' ? 38 : 48};2;${s.slice(3).replaceAll(',', ';')}` : '')
/** `text` in `style`: names from SGR, space-separated ("bold red"). */
export const paint = (style, text) => {
  if (!style) return text
  const codes = style.split(' ').filter(Boolean).map(sgr).filter(Boolean)
  return codes.length ? `\x1b[${codes.join(';')}m${text}\x1b[0m` : text
}

export const width = (s) => stringWidth(s)

/** `s` cut to `w` columns (an ellipsis at the cut). */
export function clip(s, w) {
  if (w <= 0) return ''
  if (width(s) <= w) return s
  let out = ''
  for (const ch of s) {
    if (width(out + ch) > w - 1) break
    out += ch
  }
  return `${out}…`
}

/** `text` wrapped to `w` columns, on spaces where it can. */
export function wrap(text, w) {
  const out = []
  for (const para of String(text).split('\n')) {
    let line = ''
    for (const word of para.split(/(?<= )/)) {
      if (line && width(line + word.trimEnd()) > w) {
        out.push(line.trimEnd())
        line = ''
      }
      let rest = word
      while (width(rest.trimEnd()) > w) {
        out.push(clip(rest, w))
        rest = rest.slice(Math.max(1, clip(rest, w).length - 1))
      }
      line += rest
    }
    out.push(line.trimEnd())
  }
  return out
}

/** [text, style]: a text part (any other array is a list of parts). */
const isPair = (p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && (p[1] == null || p[1] === false || typeof p[1] === 'string')

// --- What a screen draws into ------------------------------------------------------------------------------------

/**
 * One frame's body: `lines`, each an array of parts: {text, style} or an element {el: 'button' | 'input', …}.
 * Elements are numbered in order; inputs are found again across frames by their `key`.
 */
export class UI {
  constructor(cols) {
    this.cols = cols
    this.lines = []
  }

  /** A line of parts: strings, [text, style] pairs, parts made by text/button/input, or null (skipped). */
  line(...parts) {
    const out = []
    const add = (p) => {
      if (p == null || p === false || p === '') return
      if (typeof p === 'string') out.push({ text: p })
      else if (isPair(p)) p[0] && out.push({ text: p[0], style: p[1] || undefined })
      else if (Array.isArray(p)) p.forEach(add)
      else out.push(p)
    }
    parts.forEach(add)
    this.lines.push(out)
    return this
  }
  blank() {
    return this.line()
  }
  /** `text` wrapped to the width, in `style`, after `indent` spaces. */
  para(text, style, indent = 0) {
    for (const l of wrap(text ?? '', Math.max(10, this.cols - indent))) this.line(' '.repeat(indent), [l, style])
    return this
  }
  /** A section's heading. */
  heading(text) {
    return this.line([text, 'bold underline'])
  }
  text(text, style) {
    return { text: String(text ?? ''), style }
  }
  /** A button: `press` runs when its hint is typed. `style` colours its label. */
  button(label, press, style) {
    return { el: 'button', label: String(label), press, style }
  }
  /**
   * A text box. `key`: its identity across frames (focus); `value`, `set(v)`; `opts`: placeholder, width, submit()
   * (Enter; else the screen's save), secret (shown as dots), style (its value's: "italic" for prefilled), focus()
   * (when the cursor goes in: e.g. blanking a prefilled box).
   */
  input(key, value, set, opts = {}) {
    return { el: 'input', key, value: String(value ?? ''), set, ...opts }
  }
  /** A box with its label before it: "Label [value]". */
  field(label, key, value, set, opts = {}) {
    return [this.text(`${label} `, 'grey'), this.input(key, value, set, opts)]
  }
}

// --- Hints ---------------------------------------------------------------------------------------------------------

const HINT_CHARS = 'sadfjklewcmpgh' // Vimium's

/** `n` labels, all of one length, so none is the start of another. */
export function hintLabels(n) {
  let len = 1
  while (HINT_CHARS.length ** len < n) len++
  const out = []
  for (let i = 0; i < n; i++) {
    let s = ''
    let x = i
    for (let k = 0; k < len; k++) {
      s = HINT_CHARS[x % HINT_CHARS.length] + s
      x = Math.floor(x / HINT_CHARS.length)
    }
    out.push(s)
  }
  return out
}

// --- The terminal ----------------------------------------------------------------------------------------------------

/**
 * Runs the screens: `host` gives the current screen (`host.screen`), its header and footer parts, and `back()`, `quit()`.
 * A screen: render(ui), maybe keys(name, key) -> true if it used the key, save() (Enter in a box without its own
 * submit), scroll (kept here per screen).
 */
export class Terminal {
  constructor(host) {
    this.host = host
    this.mode = 'normal'
    this.typed = '' // the hint letters typed so far
    this.focus = null // the focused input's key
    this.cursor = 0 // in the focused input's value
    this.message = null // {text, style}: until the next key
    this.prompt = null // {text, resolve}: a yes/no question over the footer
    this.out = process.stdout
    this.pendingG = false
  }

  start() {
    const stdin = process.stdin
    readline.emitKeypressEvents(stdin, { escapeCodeTimeout: 25 })
    if (stdin.isTTY) stdin.setRawMode(true)
    stdin.on('keypress', (str, key) => {
      // The terminal's focus reports (asked below): the page shown or hidden (main.js: browser.js setVisible).
      if (key?.code === '[I' || key?.code === '[O') return this.onFocus?.(key.code === '[I')
      try {
        this.onKey(str, key ?? {})
      } catch (e) {
        this.say(String(e?.message ?? e), 'red')
      }
    })
    this.out.write('\x1b[?1049h\x1b[?25l\x1b[?1004h') // the alternate screen, no cursor, focus reports
    this.out.on('resize', () => this.draw())
    this.draw()
  }

  end() {
    this.out.write('\x1b[?1004l\x1b[?25h\x1b[?1049l')
    if (process.stdin.isTTY) process.stdin.setRawMode(false)
  }

  /** A line in the footer until the next key: an error in red, a done in green. */
  say(text, style) {
    this.message = text ? { text: String(text), style } : null
    this.draw()
  }

  /** A yes/no question in the footer: true for y / Enter. */
  ask(text) {
    return new Promise((resolve) => {
      this.prompt = { text, resolve }
      this.draw()
    })
  }

  /** Puts the cursor in box `key` (at its end), as typing its hint does. */
  focusInput(key) {
    const el = this.inputs().find((e) => e.key === key)
    if (!el) return
    this.mode = 'insert'
    this.focus = key
    el.focus?.()
    this.cursor = (this.inputs().find((e) => e.key === key) ?? el).value.length
    this.draw()
  }

  // --- Drawing ---------------------------------------------------------------------------------------------------

  get cols() {
    return this.out.columns || 80
  }
  get rows() {
    return this.out.rows || 24
  }

  /** The current frame: header, body and footer lines, and every element in order. */
  build() {
    const cols = this.cols
    const head = new UI(cols)
    this.host.header(head)
    const body = new UI(cols)
    this.host.screen.render(body)
    const foot = this.footer(cols)
    const room = Math.max(1, this.rows - head.lines.length - foot.length)
    const screen = this.host.screen
    const max = Math.max(0, body.lines.length - room)
    // The focused box stays in sight.
    if (this.mode === 'insert') {
      const at = body.lines.findIndex((l) => l.some((p) => p.el === 'input' && p.key === this.focus))
      if (at >= 0) {
        if (at < (screen.scroll ?? 0)) screen.scroll = at
        if (at >= (screen.scroll ?? 0) + room) screen.scroll = at - room + 1
      }
    }
    screen.scroll = Math.min(Math.max(0, screen.scroll ?? 0), max)
    const shown = body.lines.slice(screen.scroll, screen.scroll + room)
    return { head: head.lines, shown, foot, room, all: body.lines, more: { up: screen.scroll > 0, down: screen.scroll < max } }
  }

  /** Every element in sight (header, then body), as hints label them. */
  visible(frame = this.build()) {
    return [...frame.head, ...frame.shown].flat().filter((p) => p.el)
  }
  /** Every input of the screen, in sight or not (Tab goes through them all). */
  inputs() {
    const ui = new UI(this.cols)
    this.host.screen.render(ui)
    return ui.lines.flat().filter((p) => p.el === 'input')
  }

  footer(cols) {
    const lines = []
    if (this.prompt) {
      lines.push(paint('bold yellow', clip(`${this.prompt.text} [y/n]`, cols)))
      return lines
    }
    if (this.message) for (const l of wrap(this.message.text, cols).slice(0, 4)) lines.push(paint(this.message.style ?? 'yellow', l))
    const mode = {
      normal: paint('grey', 'Esc/f hints · j/k scroll · h back · q quit · ? keys'),
      hints: `${paint('bold black', paint('hint', ' HINTS '))} ${paint('bold', this.typed)}${paint('grey', '  type a label · ⌫ · Esc cancels')}`,
      insert: `${paint('bold', paint('inverse', ' INSERT '))} ${paint('grey', 'Enter save · Tab next box · Esc hints')}`,
    }[this.mode]
    lines.push(clip(mode, cols + 40))
    return lines
  }

  draw() {
    if (this.drawing) return
    this.drawing = true
    queueMicrotask(() => {
      this.drawing = false
      this.paintFrame()
    })
  }

  paintFrame() {
    const cols = this.cols
    const frame = this.build()
    const els = this.visible(frame)
    const labels = this.mode === 'hints' ? hintLabels(els.length) : []
    const labelOf = new Map(els.map((e, i) => [e, labels[i]]))
    let cursorAt = null
    const renderLine = (parts, row) => {
      let s = ''
      let w = 0
      for (const p of parts) {
        if (w >= cols) break
        const room = cols - w
        if (!p.el) {
          const txt = clip(p.text, room)
          s += paint(p.style, txt)
          w += width(txt)
          continue
        }
        // A hint covers the element's first columns (Vimium's labels sit over the link), so nothing moves.
        const label = labelOf.get(p)
        const tag = label && label.startsWith(this.typed) ? paint('hintTyped', label.slice(0, this.typed.length)) + paint('hint', label.slice(this.typed.length)) : null
        if (p.el === 'button') {
          const txt = clip(p.label, cols - w)
          s += tag ? tag + paint(p.style ?? 'cyan', cut(txt, label.length)) : paint(p.style ?? 'cyan', txt)
          w += Math.max(width(txt), tag ? label.length : 0)
        } else {
          const focused = this.mode === 'insert' && p.key === this.focus
          // One line on screen: a new line shows as ↵ (one character for one, so the cursor stays where it is).
          const val = p.secret ? '•'.repeat(p.value.length) : p.value.replace(/\n/g, '↵')
          const boxW = Math.max(p.width ?? 0, focused ? width(val) + 1 : width(val), p.value ? 0 : width(p.placeholder ?? '') || 4, 3)
          let shownVal = val
          let cur = this.cursor
          if (focused && width(val) + 1 > cols - w - 2) {
            // Too long for what's left of the line: the end of it, around the cursor.
            const keep = Math.max(1, cols - w - 3)
            const from = Math.max(0, Math.min(this.cursor, val.length) - keep + 1)
            shownVal = val.slice(from, from + keep)
            cur = this.cursor - from
          }
          const inner = p.value ? shownVal : paint('grey italic', clip(p.placeholder ?? '', boxW))
          const pad = ' '.repeat(Math.max(0, Math.min(boxW, cols - w - 2) - width(p.value ? shownVal : clip(p.placeholder ?? '', boxW))))
          const open = paint(focused ? 'bold yellow' : 'grey', '[')
          if (focused) cursorAt = { row, col: w + 1 + width(shownVal.slice(0, cur)) }
          const content = (p.value ? paint(focused ? 'focus' : p.style ?? 'underline', shownVal) : inner) + paint(focused ? 'focus' : 'underline', pad)
          // Under a hint: the label over the bracket and the box's first columns, the rest of it plain.
          s += tag ? tag + cut((p.value ? shownVal : clip(p.placeholder ?? '', boxW)) + pad, label.length - 1) + paint('grey', ']') : open + content + paint(focused ? 'bold yellow' : 'grey', ']')
          w += 2 + Math.max(width(p.value ? shownVal : clip(p.placeholder ?? '', boxW)), Math.min(boxW, cols - w - 2))
        }
      }
      return s
    }
    const out = []
    frame.head.forEach((l, i) => out.push(renderLine(l, out.length)))
    const bodyStart = out.length
    frame.shown.forEach((l) => out.push(renderLine(l, out.length)))
    while (out.length < bodyStart + frame.room) out.push('')
    // Scroll marks at the right edge.
    if (frame.more.up) out[bodyStart] = `${out[bodyStart]}\x1b[${bodyStart + 1};${cols}H${paint('grey', '▲')}`
    if (frame.more.down) out[bodyStart + frame.room - 1] = `${out[bodyStart + frame.room - 1]}\x1b[${bodyStart + frame.room};${cols}H${paint('grey', '▼')}`
    out.push(...frame.foot)
    let buf = '\x1b[H'
    out.forEach((l, i) => {
      buf += `\x1b[${i + 1};1H\x1b[2K${l}`
    })
    buf += '\x1b[J'
    if (cursorAt && this.mode === 'insert') buf += `\x1b[${cursorAt.row + 1};${cursorAt.col + 1}H\x1b[?25h`
    else buf += '\x1b[?25l'
    this.out.write(buf)
  }

  // --- Keys -----------------------------------------------------------------------------------------------------

  onKey(str, key) {
    if (key.ctrl && key.name === 'c') return this.host.quit()
    if (this.prompt) {
      const { resolve } = this.prompt
      if (key.name === 'y' || key.name === 'return') {
        this.prompt = null
        resolve(true)
      } else if (key.name === 'n' || key.name === 'escape' || key.name === 'q') {
        this.prompt = null
        resolve(false)
      }
      return this.draw()
    }
    this.message = null
    if (this.mode === 'insert') return this.insertKey(str, key)
    if (this.mode === 'hints') return this.hintKey(str, key)
    return this.normalKey(str, key)
  }

  normalKey(str, key) {
    const screen = this.host.screen
    const page = Math.max(1, Math.floor((this.rows - 4) / 2))
    const g = this.pendingG
    this.pendingG = false
    if (key.name === 'escape' || (str === 'f' && !key.ctrl)) {
      this.mode = 'hints'
      this.typed = ''
    } else if (screen.keys?.(str, key)) {
      // the screen's own
    } else if (key.name === 'j' || key.name === 'down') screen.scroll = (screen.scroll ?? 0) + 1
    else if (key.name === 'k' || key.name === 'up') screen.scroll = (screen.scroll ?? 0) - 1
    else if ((key.ctrl && key.name === 'd') || key.name === 'pagedown' || str === ' ') screen.scroll = (screen.scroll ?? 0) + page
    else if ((key.ctrl && key.name === 'u') || key.name === 'pageup') screen.scroll = (screen.scroll ?? 0) - page
    else if (str === 'G' || key.name === 'end') screen.scroll = 1e9
    else if (str === 'g') {
      if (g) screen.scroll = 0
      else this.pendingG = true
    } else if (key.name === 'home') screen.scroll = 0
    else if (str === 'h' || str === 'H' || key.name === 'backspace' || key.name === 'left') this.host.back()
    else if (str === 'q') this.host.back(true)
    else if (key.name === 'tab') {
      const first = this.inputs().find((e) => !e.skip)
      if (first) return this.focusInput(first.key)
    } else if (str === '?') this.say(KEYS, 'white')
    this.draw()
  }

  hintKey(str, key) {
    if (key.name === 'escape') {
      this.mode = 'normal'
      this.typed = ''
      return this.draw()
    }
    if (key.name === 'backspace') {
      this.typed = this.typed.slice(0, -1)
      return this.draw()
    }
    if (!str || !HINT_CHARS.includes(str)) return
    const els = this.visible()
    const labels = hintLabels(els.length)
    const typed = this.typed + str
    const hits = labels.map((l, i) => [l, els[i]]).filter(([l]) => l.startsWith(typed))
    if (!hits.length) return
    if (hits.length === 1 && hits[0][0] === typed) {
      this.typed = ''
      this.activate(hits[0][1])
      return
    }
    this.typed = typed
    this.draw()
  }

  activate(el) {
    if (el.el === 'input') return this.focusInput(el.key)
    this.mode = 'normal'
    this.draw()
    this.run(el.press)
  }

  /** Runs an action (maybe async); an error shows in the footer. */
  run(f) {
    Promise.resolve()
      .then(f)
      .catch((e) => this.say(String(e?.message ?? e), 'red'))
      .finally(() => this.draw())
  }

  insertKey(str, key) {
    const els = this.inputs()
    const i = els.findIndex((e) => e.key === this.focus)
    const el = els[i]
    if (!el) {
      this.mode = 'normal'
      return this.draw()
    }
    const v = el.value
    const c = Math.min(this.cursor, v.length)
    const set = (nv, nc) => {
      this.cursor = nc
      el.set(nv)
      this.draw()
    }
    if (key.name === 'escape') {
      this.mode = 'hints'
      this.typed = ''
      this.focus = null
      return this.draw()
    }
    // Tab, ↑ ↓: the next box, skipping the ± ones (`skip`: reached by their hint).
    const step = (d) => {
      for (let k = 1; k <= els.length; k++) {
        const next = els[(i + d * k + els.length * k) % els.length]
        if (!next.skip) return this.focusInput(next.key)
      }
    }
    if (key.name === 'tab') return step(key.shift ? -1 : 1)
    // Ctrl-J (a line feed) in a box that takes several lines: a new line.
    if (key.name === 'enter' && el.multiline) return set(`${v.slice(0, c)}\n${v.slice(c)}`, c + 1)
    if (key.name === 'return' || key.name === 'enter') {
      const f = el.submit ?? this.host.screen.save?.bind(this.host.screen)
      if (f) {
        this.mode = 'normal'
        this.focus = null
        this.run(f)
      }
      return this.draw()
    }
    if (key.name === 'backspace') {
      if (key.ctrl || key.meta) return set(v.slice(0, wordStart(v, c)) + v.slice(c), wordStart(v, c))
      return c > 0 && set(v.slice(0, c - 1) + v.slice(c), c - 1)
    }
    if (key.name === 'delete') return set(v.slice(0, c) + v.slice(c + 1), c)
    if (key.name === 'left') return ((this.cursor = Math.max(0, c - 1)), this.draw())
    if (key.name === 'right') return ((this.cursor = Math.min(v.length, c + 1)), this.draw())
    if (key.name === 'home' || (key.ctrl && key.name === 'a')) return ((this.cursor = 0), this.draw())
    if (key.name === 'end' || (key.ctrl && key.name === 'e')) return ((this.cursor = v.length), this.draw())
    if (key.ctrl && key.name === 'u') return set(v.slice(c), 0)
    if (key.ctrl && key.name === 'k') return set(v.slice(0, c), c)
    if (key.ctrl && key.name === 'w') return set(v.slice(0, wordStart(v, c)) + v.slice(c), wordStart(v, c))
    if (key.name === 'up' || key.name === 'down') return step(key.name === 'up' ? -1 : 1)
    if (str && !key.ctrl && !key.meta && str >= ' ') return set(v.slice(0, c) + str + v.slice(c), c + str.length)
  }
}

/** `s` without its first `n` columns (a space for half of a wide character cut). */
function cut(s, n) {
  let w = 0
  let i = 0
  const chars = [...s]
  while (i < chars.length && w < n) w += width(chars[i++])
  return (w > n ? ' ' : '') + chars.slice(i).join('')
}

const wordStart = (v, c) => {
  let i = c
  while (i > 0 && v[i - 1] === ' ') i--
  while (i > 0 && v[i - 1] !== ' ') i--
  return i
}

const KEYS = `Esc or f: a label at every button and box; type it to press the button or edit the box. In a box: Enter saves, Tab / ↑ ↓ the next box, Esc leaves it (and shows the labels). j/k or ↓/↑ scroll, Space/^d and ^u a page, gg/G top and bottom, h or ⌫ back, q back (quits from the homescreen), Ctrl-C quits.`
