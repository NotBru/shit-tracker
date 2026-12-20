// Controls shared by the screens, as the Android app's Kit.kt: a food picker, a unit box with its units, a choice
// row. Each keeps what it needs on the screen it's drawn for (`screen.ui`), keyed by the box's key.

/** The screen's own state for control `key`. */
const stateOf = (screen, key, init) => {
  screen.widgets ??= {}
  return (screen.widgets[key] ??= init())
}

/**
 * A food search (components.jsx ItemPicker; core.js foodSearch with `opts`): what's picked, a box, and while
 * something is typed the matches (each a button; Enter picks the first). `pick(id, hit)`, `register(text)`: "+ register
 * food" (null: none).
 */
export function foodPicker(screen, ui, key, picked, opts, pick, { label, register } = {}) {
  const t = screen.t
  const s = stateOf(screen, key, () => ({ query: '', results: [], seq: 0 }))
  const search = async (q) => {
    s.query = q
    const seq = ++s.seq
    if (!q.trim()) {
      s.results = []
      return screen.host.draw()
    }
    const r = await screen.core.foodSearch(q, opts ?? {})
    if (seq === s.seq) {
      s.results = r.slice(0, 12)
      screen.host.draw()
    }
  }
  const choose = (hit) => {
    s.query = ''
    s.results = []
    s.seq++
    pick(hit.id, hit)
  }
  ui.line(label ? [`${label} `, 'grey'] : null, picked ? [picked.label, 'bold'] : [t('none'), 'grey'], picked?.recipe ? [` ${t('recipe')}`, 'grey'] : null,
    picked?.made ? [` ${picked.made}`, 'yellow'] : null)
  ui.line('  ', ui.input(key, s.query, (v) => search(v), { placeholder: picked ? t('Change food…') : t('Search foods…'), width: 30, submit: () => s.results[0] && choose(s.results[0]) }),
    register ? ['  ', ui.button(t('+ register food'), () => {
      const text = s.query
      s.query = ''
      s.results = []
      s.seq++
      register(text)
    })] : null)
  for (const r of s.results) {
    ui.line('    ', ui.button(r.label, () => choose(r), 'cyan'), r.recipe ? [` ${t('recipe')}`, 'grey'] : null, r.made ? [` ${r.made}`, 'yellow'] : null,
      r.per100 ? [`  ${r.per100}`, 'grey'] : null)
  }
  if (s.query.trim() && !s.results.length) ui.line('    ', [t('No match'), 'grey'])
}

/** A unit box and, after it, the food's units as buttons (UnitCombo); none until a food is picked. */
export function unitParts(screen, ui, key, units, value, set, opts = {}) {
  if (units == null) return [ui.text(screen.t('pick a food first'), 'grey')]
  const q = value.trim().toLowerCase()
  const shown = units.filter((u) => !q || u.toLowerCase().includes(q) || units.includes(q)).slice(0, 8)
  return [ui.input(key, value, set, { placeholder: units[0] ?? screen.t('unit'), width: 6, ...opts }), shown.flatMap((u) => [' ', ui.button(u, () => set(u), u === value ? 'inverse' : 'grey')])]
}

/** Options as buttons, the current one highlighted ([{value, label}]). */
export function choiceParts(ui, options, value, set) {
  return options.flatMap((o) => [ui.button(o.label || '–', () => set(o.value), o.value === value ? 'inverse bold' : 'cyan'), ' '])
}

/** A yes/no box. */
export const checkParts = (ui, on, label, set) => ui.button(`${on ? '[x]' : '[ ]'} ${label}`, () => set(!on), on ? 'bold' : 'cyan')

/** Body.jsx's maintenance: what it needs yet, or "Maintenance ≈ value kcal/day (range)" and how it's worked out. */
export function maintenance(ui, m, t, indent = 0) {
  if (!m) return
  if (m.need) return ui.para(m.need, 'grey', indent)
  ui.line(' '.repeat(indent), [`${t('Maintenance')} ≈ `, 'grey'], [m.value ?? '', 'kcal bold'], ` ${t('kcal/day')}`, m.range ? [` (${m.range})`, 'grey'] : null)
  if (m.detail) ui.para(m.detail, 'grey', indent)
}
