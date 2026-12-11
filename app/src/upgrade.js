// Changes to the meaning of stored fields that rows carry with them, applied wherever rows come in: this device's
// database (db.js, Dexie v23), imports (db.js readImport) and the backup's copies (backup.js tablesOf, the log-shit
// tool). Pure and idempotent, with no imports, so Node can load it (.claude/skills/log-shit/scripts/shit.mjs).
//
// Omega-3 in mg (docs/execution/2026-12-09-omega3-mg-epa-dha.md): it was `omega3`, in g; it is `omega3Mg`, in mg. The
// key itself says the unit, so a row is converted once whoever converts it, and a device on an older app that still
// writes `omega3` (in g) is converted again when its rows come in.

const OLD = 'omega3'
const NEW = 'omega3Mg'
const F = 1000

const scaled = (x) => (typeof x === 'number' && Number.isFinite(x) ? Number((x * F).toPrecision(12)) : x)

/** "0.26" (g) -> "260" (mg): the same digits, the point 3 places on; anything not a number stays as it is. */
function scaledText(text) {
  const s = String(text ?? '').trim()
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return text
  const sep = s.includes(',') ? ',' : '.'
  const decimals = s.includes(sep) ? s.split(sep)[1].length : 0
  return (Number(s.replace(',', '.')) * F).toFixed(Math.max(decimals - 3, 0)).replace('.', sep)
}

/** A food's stored omega-3 {value, delta, text, …} in g -> the same in mg. Its Δ stays what it was: when the digits
 * no longer say it ("0.26" ± 0.01 g is "260", ± 1 mg by its digits), it's kept as a typed one (± 10 mg). */
function nutrientInMg(n) {
  if (!n || typeof n !== 'object') return n
  const out = { ...n, value: scaled(n.value), delta: scaled(n.delta), text: scaledText(n.text) }
  if (n.deltaAuto && n.text && Number.isFinite(out.delta) && out.delta > 0) {
    const decimals = String(out.text).split(/[.,]/)[1]?.length ?? 0
    if (Math.abs(10 ** -decimals - out.delta) > 1e-9) Object.assign(out, { deltaAuto: false, deltaTyped: true })
  }
  return out
}

/** An item with `omega3` (g) -> with `omega3Mg` (mg); a `omega3Mg` already there wins (the row was converted). */
export function upgradeItem(item) {
  const ns = item?.nutrients
  if (!ns || !(OLD in ns)) return item
  const { [OLD]: old, ...rest } = ns
  return { ...item, nutrients: { ...rest, [NEW]: rest[NEW] ?? nutrientInMg(old) } }
}

/** A target with an `omega3` range (g) -> `omega3Mg` (mg). */
export function upgradeTarget(target) {
  const vs = target?.values
  if (!vs || !(OLD in vs)) return target
  const { [OLD]: old, ...rest } = vs
  const range = old && Object.fromEntries(Object.entries(old).map(([k, v]) => [k, scaled(v)]))
  return { ...target, values: { ...rest, [NEW]: rest[NEW] ?? range } }
}

/** An export's (or the backup's) tables, every row brought up to date; the same object back if nothing changed. */
export function upgradeTables(tables) {
  if (!tables) return tables
  const items = tables.items?.map(upgradeItem)
  const targets = tables.targets?.map(upgradeTarget)
  const changed = items?.some((r, i) => r !== tables.items[i]) || targets?.some((r, i) => r !== tables.targets[i])
  return changed ? { ...tables, ...(items && { items }), ...(targets && { targets }) } : tables
}
