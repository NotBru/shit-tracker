// Temp notes (Notes.jsx; core.js notes, notePick, notePicture, saveNote, deleteNote): a tracker's, newest first. A
// picture is added by its file's path (the apps' camera and gallery), shrunk by the app's own notes.js as on the web,
// and seen in half blocks (Notes.jsx Viewer), or saved to a file.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { Screen } from '../host.js'
import { SAVE_DIR } from '../browser.js'
import { pixelLines } from '../draw.js'
import { checkParts } from '../widgets.js'

const require = createRequire(import.meta.url)
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' }
const fullPath = (p) => path.resolve(SAVE_DIR, p.trim().replace(/^~(?=$|\/)/, os.homedir()))

export class Notes extends Screen {
  get title() {
    return `${this.t('Temp notes')}${this.query.tracker === 'exercise' ? ` · ${this.t('Exercise')}` : ''}`
  }
  start() {
    this.tracker = this.query.tracker ?? 'food'
    this.watch('notes', () => this.core.notes(this.tracker))
    if (this.query.new != null) this.whenLoaded = () => this.edit(null)
  }
  edit(row) {
    this.host.push(new NoteEditor(this.host, {}, [], row ? row.note : this.data.notes.new, row))
  }
  render(ui) {
    const t = this.t
    const v = this.data.notes
    if (!v) return ui.line(['…', 'grey'])
    if (this.whenLoaded) {
      const f = this.whenLoaded
      this.whenLoaded = null
      queueMicrotask(f)
    }
    ui.line([v.keep, 'grey'], ['  ', null], [v.user, 'grey'])
    ui.line(ui.button(t('+ add note'), () => this.edit(null), 'green'))
    ui.blank()
    for (const r of v.rows) {
      ui.line(ui.button(r.when, () => this.edit(r), r.done ? 'grey strike' : 'bold cyan'), r.done ? [`  ${t('Done')}`, 'green'] : null,
        r.left ? [`  ${r.left}`, 'grey'] : null, '  ',
        ui.button('🗑', async () => {
          if (await this.host.ask(t('Delete this note?'))) await this.core.deleteNote(r.note)
        }, 'red'))
      if (r.text) ui.para(r.text, r.done ? 'grey' : null, 2)
      const pics = r.pics.map((p) => ({ id: p.id, name: p.name }))
      r.pics.forEach((p, i) => ui.line('  ', p.have
        ? ui.button(`📷 ${p.name ?? t('Picture')}`, () => this.host.push(new Viewer(this.host, {}, [], pics, i)), 'cyan')
        : [`📷 ${p.name ? `${p.name}: ` : ''}${t('not on this device yet')}`, 'grey']))
      ui.blank()
    }
  }
}

class NoteEditor extends Screen {
  constructor(host, query, parts, note, row) {
    super(host, query, parts)
    this.note = note
    this.text = row?.text ?? ''
    this.done = row?.done ?? false
    // [{id, name}] stored, or [{key, name, pending}] added here (being shrunk while `pending`).
    this.pics = row?.pics.map((p) => ({ id: p.id, name: p.name })) ?? []
    this.picPath = ''
    this.heading = row?.title ?? null
  }
  get title() {
    return this.heading ?? this.t('New note')
  }
  start() {
    queueMicrotask(() => this.host.term.focusInput('text'))
  }
  /** The picture at the typed path: shrunk by the app (core.js notePick), waiting for the note's save. */
  addPicture() {
    const t = this.t
    if (!this.picPath.trim()) return this.host.say(t('Type the file’s path first.'), 'yellow')
    const file = fullPath(this.picPath)
    let bytes
    try {
      bytes = fs.readFileSync(file)
    } catch (e) {
      return this.host.say(e.code === 'ENOENT' ? t('No file at {file}', { file }) : e.message, 'red')
    }
    const name = path.basename(file)
    const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    const pic = { key, name, pending: true }
    this.pics = [...this.pics, pic]
    this.picPath = ''
    this.host.draw()
    const url = `data:${MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'};base64,${bytes.toString('base64')}`
    this.core.notePick([{ url, name, key }]).then(([r]) => {
      if (r?.error) {
        this.pics = this.pics.filter((p) => p !== pic)
        this.host.say(r.error, 'red')
      } else pic.pending = false
      this.host.draw()
    }, (e) => {
      this.pics = this.pics.filter((p) => p !== pic)
      this.host.say(e.message, 'red')
    })
  }
  async save() {
    if (!this.text.trim() && !this.pics.length) return this.host.say(this.t('Write something or add a picture.'), 'red')
    const at = Date.now()
    // As the apps: closed at once, saved behind (once its pictures are shrunk).
    this.host.back()
    const r = await this.core.saveNote(this.note, this.text, this.done, this.pics.map(({ id, key, name }) => (key ? { key, name } : { id, name })), at)
    if (r.alert) this.host.say(r.alert, 'red')
  }
  async remove() {
    if (!(await this.host.ask(this.t('Delete this note?')))) return
    await this.core.deleteNote(this.note)
    this.host.back()
  }
  render(ui) {
    const t = this.t
    ui.para(t('Enter saves; Ctrl-J starts a new line (↵).'), 'grey')
    ui.line(ui.input('text', this.text, (v) => {
      this.text = v
      this.host.draw()
    }, { width: Math.max(20, ui.cols - 4), multiline: true, placeholder: t("What it's about…") }))
    const ready = this.pics.filter((p) => !p.pending)
    for (const p of this.pics) {
      ui.line('  ', p.pending
        ? [`📷 ${p.name ?? ''} …`, 'grey']
        : ui.button(`📷 ${p.name ?? t('Picture')}`, () => this.host.push(new Viewer(this.host, {}, [], ready.map((q) => ({ id: q.id ?? q.key, name: q.name })), ready.indexOf(p))), 'cyan'),
      '  ', ui.button('✕', () => {
        this.pics = this.pics.filter((x) => x !== p)
        this.host.draw()
      }, 'red'))
    }
    ui.line(ui.field(t('Picture'), 'pic', this.picPath, (v) => {
      this.picPath = v
      this.host.draw()
    }, { width: Math.max(20, ui.cols - 24), placeholder: t('its file’s path'), submit: () => this.addPicture() }), ' ', ui.button(t('Add'), () => this.addPicture(), 'cyan'))
    if (this.note.id) {
      ui.line(checkParts(ui, this.done, t('Done'), (on) => (this.done = on)))
      ui.para(t('Taken care of: logged, or nothing to log. The log-shit skill skips it, and marks the notes it logs.'), 'grey', 4)
    }
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()),
      this.note.id ? ['   ', null] : null, this.note.id ? ui.button(t('Delete'), () => this.remove(), 'red') : null)
  }
}

/** Notes.jsx Viewer: one picture at a time, in half blocks (two pixels a character) as big as the terminal allows. */
class Viewer extends Screen {
  constructor(host, query, parts, pics, at) {
    super(host, query, parts)
    this.pics = pics
    this.at = Math.max(0, at)
    this.cache = new Map() // `${id} ${w}x${h}` -> lines
    this.path = ''
  }
  get title() {
    const p = this.pics[this.at]
    return `${p?.name ?? this.t('Picture')}${this.pics.length > 1 ? `  ${this.at + 1} / ${this.pics.length}` : ''}`
  }
  go(d) {
    this.at = Math.min(this.pics.length - 1, Math.max(0, this.at + d))
    this.path = ''
    this.host.draw()
  }
  keys(str, key) {
    if (key.name === 'right' || str === 'n') return this.go(1), true
    if (str === 'p') return this.go(-1), true
    return false
  }
  /** The picture's lines at most `w` characters by `h` rows; drawn in the background the first time. */
  lines(id, w, h) {
    const k = `${id} ${w}x${h}`
    if (this.cache.has(k)) return this.cache.get(k)
    this.cache.set(k, null)
    this.host.run(async () => {
      const b64 = await this.core.notePicture(id)
      if (!b64) return this.cache.set(k, { missing: true })
      const { createCanvas, loadImage } = require('@napi-rs/canvas')
      const img = await loadImage(Buffer.from(b64, 'base64'))
      const s = Math.min(w / img.width, (h * 2) / img.height)
      const cw = Math.max(1, Math.round(img.width * s))
      const ch = Math.max(1, Math.round(img.height * s))
      const c = createCanvas(cw, ch)
      c.getContext('2d').drawImage(img, 0, 0, cw, ch)
      const d = c.getContext('2d').getImageData(0, 0, cw, ch).data
      const px = Array.from({ length: ch }, (_, y) => Array.from({ length: cw }, (_, x) => {
        const i = (y * cw + x) * 4
        return [d[i], d[i + 1], d[i + 2]]
      }))
      this.cache.set(k, { lines: pixelLines(px), b64 })
      this.host.draw()
    })
    return null
  }
  save() {
    const p = this.pics[this.at]
    const got = [...this.cache].find(([k, v]) => k.startsWith(`${p.id} `) && v?.b64)?.[1]
    if (!got) return
    const file = fullPath(this.path.trim() || `${(p.name ?? p.id).replace(/\.[^.]*$/, '')}.jpg`)
    try {
      fs.writeFileSync(file, Buffer.from(got.b64, 'base64'))
      this.host.say(this.t('Saved to {file}', { file }), 'green')
    } catch (e) {
      this.host.say(e.message, 'red')
    }
  }
  render(ui) {
    const t = this.t
    const p = this.pics[this.at]
    if (!p) return ui.line([t('Not on this device yet: it comes with the next sync'), 'grey'])
    if (this.pics.length > 1) {
      ui.line(ui.button('◂', () => this.go(-1), this.at > 0 ? 'cyan' : 'grey'), ` ${this.at + 1} / ${this.pics.length} `,
        ui.button('▸', () => this.go(1), this.at < this.pics.length - 1 ? 'cyan' : 'grey'), ['   n p', 'grey'])
    }
    ui.line(ui.field(t('Save to'), 'path', this.path, (v) => {
      this.path = v
      this.host.draw()
    }, { width: Math.max(20, ui.cols - 24), placeholder: `${(p.name ?? p.id).replace(/\.[^.]*$/, '')}.jpg`, submit: () => this.save() }), ' ', ui.button(t('Save'), () => this.save(), 'cyan'))
    const v = this.lines(p.id, Math.max(8, ui.cols - 2), Math.max(4, this.host.term.rows - 7))
    if (!v) return ui.line(['…', 'grey'])
    if (v.missing) return ui.line([t('Not on this device yet: it comes with the next sync'), 'grey'])
    for (const l of v.lines) ui.line(l)
  }
}
