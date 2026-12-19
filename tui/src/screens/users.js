// Users (Users.jsx; core.js users, useUser, saveUser, deleteUser): pick one, rename, add, delete (not the last).
import { Screen } from '../host.js'
import { pad } from '../draw.js'

export class Users extends Screen {
  get title() {
    return this.t('Users')
  }
  start() {
    this.names = {} // id -> name being typed
    this.added = ''
    this.watch('users', () => this.core.users())
  }
  async rename(user) {
    const r = await this.core.saveUser(user ?? {}, this.names[user?.id ?? 'new'] ?? '')
    if (r.alert) return this.host.say(r.alert, 'red')
    delete this.names[user?.id ?? 'new']
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const v = this.data.users
    if (!v) return ui.line(['…', 'grey'])
    const w = Math.max(...v.rows.map((r) => r.name.length)) + 2
    for (const r of v.rows) {
      const id = r.user.id
      ui.line(r.current ? ['● ', 'green'] : '  ', ui.button(pad(r.name, w), () => this.core.useUser(id), r.current ? 'bold' : 'cyan'), [pad(r.count, 18), 'grey'],
        ui.input(`name-${id}`, this.names[id] ?? '', (x) => {
          this.names[id] = x
          this.host.draw()
        }, { placeholder: t('Rename'), width: 14, submit: () => this.rename(r.user) }), '  ',
        v.canDelete ? ui.button('🗑', async () => {
          if (!(await this.host.ask(r.deleteText))) return
          const d = await this.core.deleteUser(id)
          if (d.alert) this.host.say(d.alert, 'red')
        }, 'red') : null)
    }
    ui.blank()
    ui.line(ui.input('name-new', this.names.new ?? '', (x) => {
      this.names.new = x
      this.host.draw()
    }, { placeholder: t('New user'), width: 16, submit: () => this.rename(null) }), '  ', ui.button(t('Add'), () => this.rename(null), 'green'))
  }
}
