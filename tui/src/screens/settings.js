// Food's targets (Targets.jsx; core.js targets, targetEditor, saveTarget, deleteTarget) and Config (Config.jsx;
// core.js config, saveConfig).
import { Screen } from '../host.js'
import { pad } from '../draw.js'
import { checkParts, choiceParts } from '../widgets.js'

export class Targets extends Screen {
  get title() {
    return this.t('Targets')
  }
  start() {
    this.watch('targets', () => this.core.targets())
    if (this.query.new != null) this.whenLoaded = () => this.edit(this.data.targets.new)
  }
  edit(target) {
    this.host.push(new TargetEditor(this.host, {}, [], target))
  }
  render(ui) {
    const t = this.t
    const v = this.data.targets
    if (!v) return ui.line(['…', 'grey'])
    if (this.whenLoaded) {
      const f = this.whenLoaded
      this.whenLoaded = null
      queueMicrotask(f)
    }
    ui.line([v.user, 'grey'])
    ui.line(ui.button(t('+ add target'), () => this.edit(v.new), 'green'))
    ui.blank()
    for (const r of v.rows) {
      ui.line(ui.button(r.from, () => this.edit(r.target), 'bold cyan'), r.until ? [` ${r.until}`, 'grey'] : null,
        r.tagText ? [`  ${r.tagText}`, r.tag === 'active' ? 'green' : 'yellow'] : null, '  ',
        ui.button('🗑', async () => {
          if (await this.host.ask(t('Delete this target?'))) await this.core.deleteTarget(r.target.id)
        }, 'red'))
      ui.para(r.values, null, 2)
    }
  }
}

class TargetEditor extends Screen {
  constructor(host, query, parts, target) {
    super(host, query, parts)
    this.target = target
  }
  get title() {
    return this.view?.title ?? '…'
  }
  start() {
    this.view = this.core.targetEditor(this.target)
    this.validFrom = this.view.validFrom
    this.rows = this.view.rows
    this.adding = false
  }
  setRow(i, j) {
    return (v) => {
      this.rows = this.rows.map((r, k) => (k === i ? r.map((x, m) => (m === j ? v : x)) : r))
      this.host.draw()
    }
  }
  async save() {
    const r = await this.core.saveTarget(this.target, this.validFrom, this.rows)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const v = this.view
    ui.line(...ui.field(t('Valid from'), 'from', this.validFrom, (x) => {
      this.validFrom = x
      this.host.draw()
    }, { width: 16 }))
    ui.blank()
    const byKey = Object.fromEntries(v.nutrients.map((n) => [n.key, n]))
    const w = Math.max(10, ...this.rows.map(([k]) => byKey[k]?.label.length ?? k.length)) + 1
    ui.line(' '.repeat(w), [pad(t('min'), 11), 'grey'], [t('max'), 'grey'])
    this.rows.forEach(([k, min, max], i) => {
      ui.line(pad(byKey[k]?.label ?? k, w), ui.input(`min-${k}`, min, this.setRow(i, 1), { width: 8 }), ' ', ui.input(`max-${k}`, max, this.setRow(i, 2), { width: 8 }),
        ` ${byKey[k]?.unit ?? ''}  `, ui.button('✕', () => (this.rows = this.rows.filter((_, j) => j !== i)), 'red'))
    })
    // "+ add nutrient": every nutrient not in it yet, as buttons.
    if (this.adding) {
      const left = v.nutrients.filter((n) => !this.rows.some(([k]) => k === n.key))
      ui.para(t('Pick a nutrient:'), 'grey')
      for (let i = 0; i < left.length; i += 6) {
        ui.line('  ', left.slice(i, i + 6).map((n) => [ui.button(n.label, () => {
          this.rows = [...this.rows, [n.key, '', '']]
          this.adding = false
          queueMicrotask(() => this.host.term.focusInput(`min-${n.key}`))
        }), '  ']))
      }
    } else ui.line(ui.button(t('+ add nutrient'), () => (this.adding = true), 'green'))
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}

export class Config extends Screen {
  get title() {
    return this.t('Config')
  }
  start() {
    this.host.run(async () => {
      this.view = await this.core.config()
      this.form = this.view.form
    })
  }
  set(key) {
    return (v) => {
      this.form = { ...this.form, [key]: v }
      this.host.draw()
    }
  }
  async save() {
    const r = await this.core.saveConfig(this.form)
    if (r.alert) return this.host.say(r.alert, 'red')
    this.host.back()
    this.host.say(this.t('Saved.'), 'green')
  }
  render(ui) {
    const t = this.t
    const v = this.view
    const f = this.form
    if (!v) return ui.line(['…', 'grey'])
    const sw = (key, title, about) => {
      ui.line(checkParts(ui, !!f[key], title, this.set(key)))
      if (about) ui.para(about, 'grey', 4)
    }
    ui.heading(t('General'))
    ui.line([`${t('Encrypted backup to the server')} `, 'grey'], ui.button(t('Backup'), () => this.host.go('/backup')))
    ui.line(...ui.field(t('Day starts at (meals before this count for the previous day)'), 'dayStart', f.dayStart, this.set('dayStart'), { placeholder: 'HH:MM', width: 5 }))
    ui.line(...ui.field(t('Error intervals hold (% of the probability)'), 'coverage', f.coverage, this.set('coverage'), { placeholder: v.placeholders.coverage, width: 5 }))
    sw('showVersion', t('App version'), t('When this version of the app was built (YYYYMMDDHHmm, local time), beside the backup icon on the homescreen.'))
    ui.blank()
    ui.heading(t('Dashboard'))
    ui.line([`${t('Style')} `, 'grey'], choiceParts(ui, [{ value: 'gauges', label: t('Gauges') }, { value: 'bars', label: t('Bars') }], f.dashboard, this.set('dashboard')))
    ui.line([`${t('7-day calorie correction: each bound moves at most (kcal)')} `, 'grey'])
    ui.line('  ', ...ui.field(t('Min'), 'capMin', f.capMin, this.set('capMin'), { placeholder: v.placeholders.capMin, width: 6 }), '  ',
      ...ui.field(t('Max'), 'capMax', f.capMax, this.set('capMax'), { placeholder: v.placeholders.capMax, width: 6 }))
    sw('pie', t('Energy chart'), t("Calories, protein, fat and carbs in one chart, as the dashboard's first tile."))
    sw('pieSquare', t('Energy chart: square'), t("Calories up the side, the macros' shares across. Off: round, a pie."))
    sw('onlyTargets', t('Only nutrients with a target'), t('Off: calories, protein, fat and carbs are always shown, with or without a target.'))
    sw('adjGhost', t('Ghost of the uncapped calorie bar'), t('Where the bar would be with no correction caps, drawn faintly over the capped one.'))
    ui.blank()
    ui.heading(t('Food database'))
    ui.line([t('Reference databases (their generic foods are listed with yours)'), 'grey'])
    for (const r of v.references) sw(r.key, r.name, r.about)
    sw('searchKcal', t('Calories in food searches'), t("Each food's kcal per 100 g (or 100 ml) beside its name."))
    ui.blank()
    ui.heading(t('Exercise database'))
    ui.line([t('Reference databases (their exercises are listed with yours)'), 'grey'])
    for (const r of v.exerciseDbs) sw(r.key, r.name, r.about)
    ui.blank()
    ui.line(ui.button(` ${t('Save')} `, () => this.save(), 'inverse green'), '   ', ui.button(t('Cancel'), () => this.host.back()))
  }
}
