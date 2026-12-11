// Sheets on a phone: each one opened at phone sizes, with and without an on-screen keyboard, checked for
// - its buttons (.actions) wholly in sight, without scrolling;
// - its bottom on the window's bottom, painted (nothing of the page or the backdrop under it);
// - its width the same with the keyboard up as down.
// The keyboard is played two ways: the window shrinking (resizes-content) and only the visual viewport shrinking
// (resizes-visual: --vv-height set as viewport.js would).
//
// Against a running app (./serve.sh): npm run check:layout [-- http://localhost:5173]
// Also the explore screen (🔍): its food list keeps at least LIST_SHARE of the window, at first (the chart open, the
// filters folded) and with the filters open, and more with the chart folded.
//
// Fresh browser profiles: nothing of yours is read or written.
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://localhost:5173'
const PHONES = [{ width: 360, height: 640 }, { width: 412, height: 915 }]
const KEYBOARD = 0.45 // of the window's height

// How to open each sheet, from a fresh profile. `long`: one long enough to need scrolling.
const SHEETS = [
  ['new set', '/#/sets?new', async (p) => { await p.fill('.picker input', 'bench press dumbbell flat'); await p.keyboard.press('Enter') }],
  ['new exercise from a reference (long)', '/#/exercises', async (p) => { await p.fill('input.search', 'ab wheel'); await p.click('ul.list li:nth-child(2)') }],
  ['new exercise of your own (long)', '/#/exercises', async (p) => {
    await p.click('ul.list li.add')
    for (let i = 0; i < 4; i++) await p.click('.sheet li.add')
  }],
  ['new exercise target', '/#/exercise-targets?new', async () => {}],
  ['new food target', '/#/targets?new', async () => {}],
  ['new consumption', '/#/consumptions?new', async () => {}],
  ['new body measurement', '/#/body?new', async () => {}],
  ['new session', '/#/sessions?new', async () => {}],
  ['money in or out', '/#/', async (p) => { await moneyHome(p); await p.click('[aria-label="Money in or out"]') }],
  ['move money', '/#/', async (p) => { await moneyHome(p); await p.click('[aria-label="Move money"]') }],
  ['new budget', '/#/', async (p) => { await moneyHome(p); await p.click('.money-home li.add') }],
]

/** The money tab with two buckets (folded), from a fresh profile. */
async function moneyHome(p) {
  await p.evaluate(async () => {
    const m = await import('/src/db.js'); const mo = await import('/src/money.js')
    const owners = [(await m.getCurrentUser()).id]
    for (const name of ['Wallet', 'Savings']) await mo.saveBucket(null, { name, currencies: 'ARS, USD', owners })
    await m.setTracker('money')
  })
  await p.waitForSelector('.money-home')
}

const measure = (p) => p.evaluate(() => {
  const sheet = [...document.querySelectorAll('.sheet')].at(-1)
  const actions = sheet.querySelector(':scope > .actions')
  const s = sheet.getBoundingClientRect(), a = actions?.getBoundingClientRect()
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vv-top')) || 0
  const vh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vv-height')) || innerHeight
  // What's drawn just above the visible bottom, in the middle: the sheet or something in it.
  const hit = document.elementFromPoint(s.left + s.width / 2, top + vh - 2)
  return {
    view: [top, top + vh], width: s.width, bottom: s.bottom, actions: a && [a.top, a.bottom],
    painted: !!hit && sheet.contains(hit), scrolls: sheet.scrollHeight > sheet.clientHeight + 1,
  }
})

function check(name, m, problems, ref) {
  const [top, bottom] = m.view
  if (!m.actions) return problems.push(`${name}: no buttons (.actions) as the sheet's last child`)
  if (m.actions[0] < top - 1 || m.actions[1] > bottom + 1) problems.push(`${name}: buttons at ${m.actions.map(Math.round)}, out of sight (${top}–${Math.round(bottom)})`)
  if (Math.abs(m.bottom - bottom) > 1) problems.push(`${name}: sheet ends at ${Math.round(m.bottom)}, not at the bottom (${Math.round(bottom)})`)
  if (!m.painted) problems.push(`${name}: the sheet's bottom isn't painted`)
  if (ref && Math.abs(ref.width - m.width) > 1) problems.push(`${name}: ${Math.round(m.width)} px wide, ${Math.round(ref.width)} with no keyboard`)
}

const browser = await chromium.launch()
const problems = []
let checked = 0
for (const phone of PHONES) {
  for (const [label, path, open] of SHEETS) {
    const ctx = await browser.newContext({ viewport: phone, isMobile: true, hasTouch: true })
    const p = await ctx.newPage()
    p.on('pageerror', (e) => problems.push(`${label}: page error ${e.message}`))
    p.on('dialog', (d) => d.dismiss())
    await p.goto(base + path)
    await p.waitForSelector('.sheet, ul.list, .home-main', { timeout: 15000 })
    await p.waitForTimeout(300)
    await open(p)
    await p.waitForSelector('.sheet')
    await p.waitForTimeout(300)
    const at = `${phone.width}×${phone.height} ${label}`
    const ref = await measure(p)
    check(at, ref, problems)
    if (label.includes('(long)') && !ref.scrolls) problems.push(`${at}: meant to be long enough to scroll, but isn't`)

    // Keyboard up, the window shrinking: focus the sheet's first text box.
    await p.focus('.sheet input:not([type=hidden])').catch(() => {})
    const kb = { width: phone.width, height: Math.round(phone.height * (1 - KEYBOARD)) }
    await p.setViewportSize(kb); await p.waitForTimeout(300)
    check(`${at}, keyboard (window shrinks)`, await measure(p), problems, ref)
    await p.setViewportSize(phone); await p.waitForTimeout(300)
    check(`${at}, keyboard down again`, await measure(p), problems, ref)

    // Keyboard up, only the visual viewport shrinking: what viewport.js sets.
    await p.evaluate((h) => document.documentElement.style.setProperty('--vv-height', `${h}px`), kb.height); await p.waitForTimeout(100)
    check(`${at}, keyboard (visual viewport shrinks)`, await measure(p), problems, ref)
    await p.evaluate((h) => document.documentElement.style.setProperty('--vv-height', `${h}px`), phone.height); await p.waitForTimeout(100)
    check(`${at}, keyboard down again (visual)`, await measure(p), problems, ref)
    checked++
    await ctx.close()
  }
}
// Explore: the list's share of the window, as the chart and the filters fold and unfold.
const LIST_SHARE = { first: 0.25, 'chart folded': 0.55, 'chart folded, filters open': 0.3 }
for (const phone of PHONES) {
  const ctx = await browser.newContext({ viewport: phone, isMobile: true, hasTouch: true })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => problems.push(`explore: page error ${e.message}`))
  await p.goto(base + '/#/explore/proteins')
  await p.waitForSelector('.ex-list li', { timeout: 15000 }); await p.waitForTimeout(300)
  const share = () => p.evaluate(() => document.querySelector('.ex-list').getBoundingClientRect().height / innerHeight)
  const steps = [['first', null], ['chart folded', '.ex-picked .ex-fold'], ['chart folded, filters open', '.ex-filters-bar']]
  for (const [state, button] of steps) {
    if (button) {
      try { await p.click(button, { timeout: 3000 }) } catch { problems.push(`${phone.width}×${phone.height} explore: no ${button} to fold with`); break }
    }
    await p.waitForTimeout(200)
    const got = await share()
    if (got < LIST_SHARE[state]) problems.push(`${phone.width}×${phone.height} explore, ${state}: the list has ${Math.round(got * 100)}% of the window, under ${LIST_SHARE[state] * 100}%`)
    if (process.env.VERBOSE) console.log(phone.width, state, got.toFixed(2))
  }
  await ctx.close()
}
await browser.close()

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} problem(s) over ${checked} sheets`)
  process.exit(1)
}
console.log(`ok: ${checked} sheets at ${PHONES.map((x) => `${x.width}×${x.height}`).join(', ')}, keyboard up and down; the explore list's room`)
