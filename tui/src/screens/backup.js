// Backup (Backup.jsx; core.js backup*): start one with an invite code, or restore one from its secret; then its
// status, sync now, the secret (and its QR), conflicts to pick a side of, a new secret, forgetting it.
import { Screen } from '../host.js'

export class Backup extends Screen {
  get title() {
    return this.t('Backup')
  }
  start() {
    this.invite = ''
    this.pasted = this.query.secret ?? ''
    this.secret = null
    this.busy = false
    this.watch('conflicts', () => this.core.backupConflicts())
  }

  set(k) {
    return (v) => {
      this[k] = v
      this.host.draw()
    }
  }

  /** A backup action, one at a time; `then` with its reply when it went through. */
  act(name, args = [], then) {
    if (this.busy) return
    this.busy = true
    this.host.draw()
    return this.host.run(async () => {
      try {
        const r = await this.core[name](...args)
        if (r?.alert) return this.host.say(r.alert, 'red')
        await then?.(r)
      } finally {
        this.busy = false
      }
    })
  }

  restore(text) {
    const t = this.t
    this.act('backupFetch', [text], async (r) => {
      if (r.switching && !(await this.host.ask(t('This device is backed up under another secret. It will switch to this one (the old backup stays on the server). Continue?')))) return
      if (!(await this.host.ask(r.confirm))) return
      const done = await this.core.backupRestore()
      if (done?.alert) return this.host.say(done.alert, 'red')
      this.pasted = ''
      this.secret = null
      this.host.say(done.done, 'green')
    })
  }

  render(ui) {
    const t = this.t
    const v = this.core.backup()
    const restoreSection = () => {
      ui.heading(v.on ? t('Restore a backup from another secret') : t('Restore a backup from another device'))
      ui.para(t('On the other device, open Backup and show its secret. Scan its QR with the button, or paste the secret or link here.'), 'grey')
      ui.line(ui.input('restore', this.pasted, this.set('pasted'), { placeholder: t('Secret or link'), width: 44, submit: () => this.restore(this.pasted) }), '  ',
        ui.button(t('Restore'), () => this.pasted.trim() && this.restore(this.pasted)))
      ui.blank()
    }
    if (this.busy) ui.line(['…', 'yellow'])
    if (!v.on) {
      ui.para(t("The data is encrypted on this device before it's sent, so the server can't read it. The secret that unlocks it stays on your devices only: lose them all without a copy of the secret and the backup is lost too."), 'grey')
      ui.blank()
      ui.heading(t('Back up this device (an invite code lets you start)'))
      ui.line(ui.input('invite', this.invite, this.set('invite'), { placeholder: t('Invite code'), width: 26, submit: () => this.startBackup() }), '  ', ui.button(t('Start'), () => this.startBackup()))
      ui.blank()
      restoreSection()
      return
    }
    ui.line([v.status, v.synced ? null : 'yellow'])
    ui.para(t('It syncs by itself with the other devices on this secret while the app is open: a few seconds after a change, every 15 minutes, and when you come back to the app.'), 'grey')
    ui.blank()
    if (v.conflicts > 0) this.conflicts(ui, v)
    ui.line(v.conflicts ? null : ui.button(t('Sync now'), () => this.act('backupSync', [], () => this.host.say(t('Synced.'), 'green'))), '  ',
      ui.button(t('Restore'), () => this.restore(null)))
    ui.blank()
    ui.heading(t('Secret'))
    ui.para(t('Anyone with it can read and replace this backup. Keep a copy somewhere safe, and use it to restore on another device.'), 'grey')
    if (this.secret) {
      for (const row of qrLines(this.secret.qr)) ui.line(['  ', null], [row, 'white'])
      ui.line([this.secret.secret, 'bold'])
      ui.line([this.secret.link, 'grey'])
      ui.line(ui.button(t('Hide'), () => (this.secret = null)))
    } else ui.line(ui.button(t('Show secret'), () => (this.secret = this.core.backupSecret())))
    ui.blank()
    ui.heading(t('Change the secret (if it got out)'))
    ui.para(t('Moves the backup to a new secret, with this device\'s data. The old one stops working on every device; show the new one to your other devices.'), 'grey')
    ui.line(ui.button(t('Change the secret'), async () => {
      if (await this.host.ask(t('Change the secret? The old one stops working on every device that has it.'))) this.act('backupChangeSecret', [], () => (this.secret = this.core.backupSecret()))
    }))
    ui.blank()
    restoreSection()
    ui.heading(t('Stop backing up this device'))
    ui.para(t('Forgets the secret here; the backup stays on the server.'), 'grey')
    ui.line(ui.button(t('Forget the secret'), async () => {
      if (await this.host.ask(t("Forget the secret on this device? Without a copy of it, the backup can't be restored."))) this.act('backupForget', [], () => (this.secret = null))
    }))
  }

  startBackup() {
    if (!this.invite.trim()) return
    this.act('backupStart', [this.invite.trim()], () => {
      this.invite = ''
      this.secret = this.core.backupSecret()
    })
  }

  conflicts(ui, v) {
    const t = this.t
    ui.heading(t('Merge conflict'))
    ;(this.data.conflicts ?? []).forEach((c, i) => {
      ui.line([c.title, 'bold'], c.label ? `  ${c.label}` : null)
      if (c.note) ui.line('  ', [c.note, 'orange'])
      for (const f of c.fields) {
        ui.line('  ', [f.name, 'grey'])
        ui.line('    ', [t('Here'), 'grey'], ': ', f.here)
        ui.line('    ', [t('There'), 'grey'], ': ', f.there)
      }
      ui.line('  ', ui.button(t("Keep this device's"), () => this.act('backupResolve', [i, 'local'])), '   ',
        ui.button(t("Keep the other device's"), () => this.act('backupResolve', [i, 'cloud'])))
    })
    ui.line(ui.button(v.conflictLabel ? t('Hide the “Merge conflict” label') : t('Show the “Merge conflict” label'), () => this.core.backupConflictLabel(!v.conflictLabel)))
    ui.blank()
  }
}

/** A QR code's rows ("1" dark) two to a line, in half blocks, with its quiet zone. Dark modules as the terminal's background. */
function qrLines(rows) {
  const n = rows.length
  const dark = (r, c) => r >= 0 && r < n && c >= 0 && c < n && rows[r][c] === '1'
  const out = []
  for (let r = -2; r < n + 2; r += 2) {
    let s = ''
    for (let c = -2; c < n + 2; c++) {
      const top = !dark(r, c), bottom = !dark(r + 1, c)
      s += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' '
    }
    out.push(s)
  }
  return out
}
