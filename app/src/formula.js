// Formulas: an exercise's formula fields ("formula" mode: + - * /, parentheses, numbers, names in braces) and its
// targets' checks ("check" mode: those, plus comparisons, && ||, and aggregates over a window's sets: sum, mean,
// min, max of a per-set expression, count()). Our own parser: no eval (formulas sync between devices), and the
// formula mode carries each value's interval through (interval arithmetic), as every number in the app has its ± Δ.
// No imports, so Node can test it.
//
// Names are resolved by the caller (`resolve(name)` -> a key, or null): `{reps}` as typed, `{@k3f9a}` as stored, so a
// renamed field keeps its formulas (exercise.js).

const FUNCTIONS = ['sum', 'mean', 'min', 'max', 'count']
const COMPARE = ['<', '<=', '>', '>=']

// Its message is an English template with {params}, for i18n.js t() to translate where it's shown.
export class FormulaError extends Error {
  constructor(text, params = {}) {
    super(text.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? `{${k}}`))
    this.text = text
    this.params = params
  }
}

function tokenize(text) {
  const out = []
  const re = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|\{([^{}]*)\}|([A-Za-z_]\w*)|(<=|>=|&&|\|\||[-+*/(),<>]))/y
  let i = 0
  const s = text.replace(/\s+$/, '')
  while (i < s.length) {
    re.lastIndex = i
    const m = re.exec(s)
    if (!m) {
      const rest = s.slice(i).trim()
      throw new FormulaError(rest.startsWith('{') ? 'A name in braces has no closing brace' : "Can't read “{x}”", { x: rest[0] })
    }
    i = re.lastIndex
    if (m[1] != null) out.push({ t: 'num', v: Number(m[1]) })
    else if (m[2] != null) out.push({ t: 'name', v: m[2].trim() })
    else if (m[3] != null) out.push({ t: 'ident', v: m[3] })
    else out.push({ t: 'op', v: m[4] })
  }
  return out
}

/**
 * The formula `text` as a tree, or throws a FormulaError. `mode`: 'formula' or 'check'. `resolve(name)`: the key a
 * name in braces stands for, or null (unknown).
 */
export function parse(text, { mode = 'formula', resolve }) {
  const toks = tokenize(String(text ?? ''))
  if (!toks.length) throw new FormulaError('Empty formula')
  let i = 0
  const peek = () => toks[i]
  const isOp = (...ops) => peek()?.t === 'op' && ops.includes(peek().v)
  const expect = (op) => {
    if (!isOp(op)) throw new FormulaError(peek() ? 'Expected “{op}” before “{x}”' : 'Expected “{op}” at the end', { op, x: peek() && show(peek()) })
    i++
  }
  const check = mode === 'check'
  const onlyBasic = () => new FormulaError('Formulas take only + - * /, parentheses, numbers and {names}')

  function or() {
    let a = and()
    while (isOp('||')) {
      if (!check) throw onlyBasic()
      i++
      a = { t: 'or', a, b: and() }
    }
    return a
  }
  function and() {
    let a = cmp()
    while (isOp('&&')) {
      if (!check) throw onlyBasic()
      i++
      a = { t: 'and', a, b: cmp() }
    }
    return a
  }
  function cmp() {
    const a = add()
    if (isOp(...COMPARE)) {
      if (!check) throw onlyBasic()
      const op = toks[i++].v
      const b = add()
      if (isOp(...COMPARE)) throw new FormulaError('Chain comparisons with &&: a < b && b < c')
      return { t: 'cmp', op, a, b }
    }
    return a
  }
  function add() {
    let a = mul()
    while (isOp('+', '-')) {
      const op = toks[i++].v
      a = { t: 'bin', op, a, b: mul() }
    }
    return a
  }
  function mul() {
    let a = unary()
    while (isOp('*', '/')) {
      const op = toks[i++].v
      a = { t: 'bin', op, a, b: unary() }
    }
    return a
  }
  function unary() {
    if (isOp('-')) {
      i++
      return { t: 'neg', a: unary() }
    }
    if (isOp('+')) {
      i++
      return unary()
    }
    return primary()
  }
  function primary() {
    const tok = peek()
    if (!tok) throw new FormulaError('The formula ends too soon')
    if (tok.t === 'num') {
      i++
      return { t: 'num', v: tok.v }
    }
    if (tok.t === 'name') {
      i++
      const key = resolve(tok.v)
      if (key == null) throw new FormulaError('Nothing named “{name}”', { name: tok.v })
      return { t: 'ref', key }
    }
    if (tok.t === 'ident') {
      const fn = tok.v.toLowerCase()
      if (!check) throw onlyBasic()
      if (!FUNCTIONS.includes(fn)) throw new FormulaError('No function “{name}”: sum, mean, min, max, count (names go in braces)', { name: tok.v })
      i++
      expect('(')
      const args = []
      if (!isOp(')')) {
        args.push(or())
        while (isOp(',')) {
          i++
          args.push(or())
        }
      }
      expect(')')
      return { t: 'call', fn, args }
    }
    if (isOp('(')) {
      i++
      const e = or()
      expect(')')
      return e
    }
    throw new FormulaError('Unexpected “{x}”', { x: show(tok) })
  }

  const tree = or()
  if (i < toks.length) throw new FormulaError('Unexpected “{x}”', { x: show(toks[i]) })
  if (check) {
    if (typeOf(tree, false) !== 'bool') throw new FormulaError('A check is a condition: compare, as in sum({reps}) >= 100')
  }
  return tree
}

const show = (tok) => (tok.t === 'name' ? `{${tok.v}}` : String(tok.v))

const isAggregate = (n) => n.t === 'call' && (n.fn === 'sum' || n.fn === 'mean' || n.fn === 'count' || n.args.length === 1)

/** A check's node type, 'num' or 'bool', or throws: names only inside an aggregate, none nested. */
function typeOf(n, inAgg) {
  const num = (x) => {
    if (typeOf(x, inAgg) !== 'num') throw new FormulaError('A condition where a number goes: compare with < <= > >= only between numbers')
  }
  const bool = (x) => {
    if (typeOf(x, inAgg) !== 'bool') throw new FormulaError('&& and || join conditions, such as sum({reps}) >= 100')
  }
  switch (n.t) {
    case 'num': return 'num'
    case 'ref':
      if (!inAgg) throw new FormulaError('A field counts over the window\'s sets: wrap it in sum, mean, min or max')
      return 'num'
    case 'neg': num(n.a); return 'num'
    case 'bin': num(n.a); num(n.b); return 'num'
    case 'cmp': num(n.a); num(n.b); return 'bool'
    case 'and': case 'or': bool(n.a); bool(n.b); return 'bool'
    case 'call': {
      if (n.fn === 'count') {
        if (n.args.length) throw new FormulaError('count() takes nothing: it counts the window\'s sets')
        if (inAgg) throw new FormulaError('count() inside another sum, mean, min or max')
        return 'num'
      }
      if (!n.args.length) throw new FormulaError('{fn}() needs something inside', { fn: n.fn })
      if (isAggregate(n)) {
        if (inAgg) throw new FormulaError('{fn}(…) of one value inside another sum, mean, min or max: give it two or more', { fn: n.fn })
        if (typeOf(n.args[0], true) !== 'num') throw new FormulaError('{fn}(…) of a number, not a condition', { fn: n.fn })
        return 'num'
      }
      for (const a of n.args) num(a)
      return 'num'
    }
    default: throw new FormulaError('Unknown formula part')
  }
}

/** The keys a tree uses. */
export function refs(tree, out = new Set()) {
  if (tree.t === 'ref') out.add(tree.key)
  for (const k of ['a', 'b']) if (tree[k]) refs(tree[k], out)
  for (const a of tree.args ?? []) refs(a, out)
  return out
}

/**
 * A formula tree's value over `env` (key -> {value, lo, hi}): {value, lo, hi}, the interval by interval arithmetic,
 * or null if a value it needs is missing. Division by an interval holding 0: unbounded.
 */
export function evaluate(tree, env) {
  switch (tree.t) {
    case 'num': return { value: tree.v, lo: tree.v, hi: tree.v }
    case 'ref': {
      const x = env[tree.key]
      return x && Number.isFinite(x.value) ? x : null
    }
    case 'neg': {
      const a = evaluate(tree.a, env)
      return a && { value: -a.value, lo: -a.hi, hi: -a.lo }
    }
    case 'bin': {
      const a = evaluate(tree.a, env)
      const b = evaluate(tree.b, env)
      if (!a || !b) return null
      if (tree.op === '+') return { value: a.value + b.value, lo: a.lo + b.lo, hi: a.hi + b.hi }
      if (tree.op === '-') return { value: a.value - b.value, lo: a.lo - b.hi, hi: a.hi - b.lo }
      if (tree.op === '*') {
        const p = [a.lo * b.lo, a.lo * b.hi, a.hi * b.lo, a.hi * b.hi]
        return { value: a.value * b.value, lo: Math.min(...p), hi: Math.max(...p) }
      }
      if (b.value === 0) return null
      if (b.lo <= 0 && b.hi >= 0) return { value: a.value / b.value, lo: -Infinity, hi: Infinity }
      const q = [a.lo / b.lo, a.lo / b.hi, a.hi / b.lo, a.hi / b.hi]
      return { value: a.value / b.value, lo: Math.min(...q), hi: Math.max(...q) }
    }
    default: return null
  }
}

/**
 * A check tree over a window's `sets` (each key -> number): true or false. Aggregates skip sets missing what they
 * need; over none, sum and count are 0, the rest have no value, and a comparison with no value is false.
 */
export function holds(tree, sets) {
  return !!run(tree, sets, null)
}

function run(n, sets, set) {
  switch (n.t) {
    case 'num': return n.v
    case 'ref': return set?.[n.key] ?? NaN
    case 'neg': return -run(n.a, sets, set)
    case 'bin': {
      const a = run(n.a, sets, set)
      const b = run(n.b, sets, set)
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : b === 0 ? NaN : a / b
    }
    case 'cmp': {
      const a = run(n.a, sets, set)
      const b = run(n.b, sets, set)
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false
      return n.op === '<' ? a < b : n.op === '<=' ? a <= b : n.op === '>' ? a > b : a >= b
    }
    case 'and': return run(n.a, sets, set) && run(n.b, sets, set)
    case 'or': return run(n.a, sets, set) || run(n.b, sets, set)
    case 'call': {
      if (n.fn === 'count') return sets.length
      if (!isAggregate(n)) {
        const xs = n.args.map((a) => run(a, sets, set))
        if (xs.some((x) => !Number.isFinite(x))) return NaN
        return n.fn === 'min' ? Math.min(...xs) : Math.max(...xs)
      }
      const xs = sets.map((s) => run(n.args[0], sets, s)).filter(Number.isFinite)
      if (n.fn === 'sum') return xs.reduce((a, b) => a + b, 0)
      if (!xs.length) return NaN
      if (n.fn === 'mean') return xs.reduce((a, b) => a + b, 0) / xs.length
      return n.fn === 'min' ? Math.min(...xs) : Math.max(...xs)
    }
    default: return NaN
  }
}

/** `text` with each name in braces replaced by `rename(name)` (null: left as it is). */
export function renameRefs(text, rename) {
  return String(text ?? '').replace(/\{([^{}]*)\}/g, (all, name) => {
    const to = rename(name.trim())
    return to == null ? all : `{${to}}`
  })
}
