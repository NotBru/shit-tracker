// Temp notes (Notes.jsx; core.js notes, saveNote, deleteNote): a tracker's, newest first; text here (pictures are
// listed by name: they're taken on a phone).
import { Screen } from '../host.js'
import { checkParts } from '../widgets.js'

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
      for (const p of r.pics) ui.line('  ', [`📷 ${p.name ?? p.id}${p.have ? '' : ` (${t('not on this device yet')})`}`, 'grey'])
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
    this.pics = row?.pics.map((p) => ({ id: p.id, name: p.name })) ?? []
  }
  get title() {
    return this.note.id ? this.t('Note') : this.t('New note')
  }
  start() {
    queueMicrotask(() => this.host.term.focusInput('text'))
  }
  async save() {
    const at = Date.now()
    // As the apps: closed at once, saved behind.
    this.host.back()
    const r = await this.core.saveNote(this.note, this.text, this.done, this.pics, at)
    if (r.alert) this.host.say(r.alert, 'red')
  }
  render(ui) {
    const t = this.t
    ui.para(t('Enter saves; Ctrl-J starts a new line (↵).'), 'grey')
    ui.line(ui.input('text', this.text, (v) => {
      this.text = v
      this.host.draw()
    }, { width: Math.max(20, ui.cols - 4), multiline: true }))
    for (const p of this.pics) ui.line('  ', [`📷 ${p.name ?? p.id}`, 'grey'], '  ', ui.button('✕', () => (this.pics = this.pics.filter((x) => x !== p)), 'red'))
    if (this.note.id) ui.line(checkParts(ui, this.done, t('Done'), (on) => (this.done = on)))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}
