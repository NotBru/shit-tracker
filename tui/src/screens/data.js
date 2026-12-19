// Import and export (Home.jsx DataMenu, ImportSheet, DataLockSheet; core.js dataLocks, dataUnlock, exportFile,
// importFile, backupOn): files on this computer instead of the browser's downloads and file picker. A user whose Money
// is locked gives its password first, as in the apps. The TUI's own route: /data.
import fs from 'node:fs'
import path from 'node:path'
import { Screen } from '../host.js'
import { SAVE_DIR } from '../browser.js'

export class Data extends Screen {
  get title() {
    return this.t('Data')
  }
  start() {
    this.passwords = {}
    this.exportPath = ''
    this.importPath = ''
    this.watch('locks', () => this.core.dataLocks())
  }
  /** Whether every locked user's password was given right (else says whose isn't). */
  async unlocked() {
    const locks = this.data.locks ?? []
    if (!locks.length) return true
    const bad = await this.core.dataUnlock(this.passwords)
    if (!bad) return true
    this.host.say(`${locks.find((l) => l.id === bad)?.label ?? ''}: ${this.t('Wrong password.')}`, 'red')
    return false
  }
  async export() {
    if (!(await this.unlocked())) return
    const { name, text } = await this.core.exportFile()
    const file = path.resolve(SAVE_DIR, this.exportPath.trim() || name)
    fs.writeFileSync(file, text)
    this.host.say(this.t('Saved to {file}', { file }), 'green')
  }
  async import(merge) {
    const t = this.t
    if (!this.importPath.trim()) return this.host.say(t('Type the file’s path first.'), 'yellow')
    if (!(await this.unlocked())) return
    const file = path.resolve(SAVE_DIR, this.importPath.trim())
    let text
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch (e) {
      return this.host.say(t('Import failed: {error}', { error: e.message }), 'red')
    }
    if (!merge) {
      const synced = this.core.backupOn() ? t(' It also replaces the data on every device synced with this backup.') : ''
      if (!(await this.host.ask(t('Replace ALL data on this device with the file?{synced} This cannot be undone.', { synced })))) return
    }
    try {
      await this.core.importFile(text, merge)
      this.host.say(t('Imported {name}', { name: path.basename(file) }), 'green')
    } catch (e) {
      this.host.say(t('Import failed: {error}', { error: e.message }), 'red')
    }
  }
  render(ui) {
    const t = this.t
    const locks = this.data.locks
    if (!locks) return ui.line(['…', 'grey'])
    ui.para(t('Files are read from and written to {dir} unless the path says otherwise.', { dir: SAVE_DIR }), 'grey')
    if (locks.length) {
      ui.blank()
      ui.para(t('Money is locked: its password first.'), 'grey')
      for (const l of locks) {
        ui.line(...ui.field(l.label, `pw-${l.id}`, this.passwords[l.id] ?? '', (x) => {
          this.passwords[l.id] = x
          this.host.draw()
        }, { secret: true, width: 16 }))
      }
    }
    ui.blank()
    ui.heading(t('Export'))
    ui.line(ui.input('export', this.exportPath, (x) => {
      this.exportPath = x
      this.host.draw()
    }, { placeholder: t('file (blank: the usual name)'), width: 36, submit: () => this.export() }), '  ', ui.button(` ${t('Export')} `, () => this.export(), 'inverse'))
    ui.blank()
    ui.heading(t('Import'))
    ui.line(ui.input('import', this.importPath, (x) => {
      this.importPath = x
      this.host.draw()
    }, { placeholder: t('file'), width: 36, submit: () => this.import(true) }))
    ui.line([t('Merge'), 'bold'])
    ui.para(t("adds the file's foods, consumptions, targets and body measurements to what's here. A user with the same name is the same user; entries already here are skipped; config stays as it is."), 'grey', 2)
    ui.line([t('Replace'), 'bold'])
    ui.para(t("deletes everything here and puts the file's data in its place."), 'grey', 2)
    ui.line(ui.button(` ${t('Merge')} `, () => this.import(true), 'inverse green'), '   ', ui.button(` ${t('Replace')} `, () => this.import(false), 'inverse red'))
  }
}
