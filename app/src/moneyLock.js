// Money's password (design.md, Money: Password): the user's own, asked before the Money tab or a bucket shows, every
// time, and before Export or Import (they hold every user's money). For now only a blocker in the UI: the money stays in the database and the backup as it was. The user's row
// keeps a salted, stretched hash (`moneyLock: {salt, hash}`), synced like the rest of the row, so every device asks for
// the same password. The hash is plain JS: the dev server (http, not localhost) has no WebCrypto.
// Unlocked until Money is left: another tracker picked, the app hidden (another app, another tab, the screen off) or
// reloaded.

import { db } from './db'

const ROUNDS = 20000

// --- SHA-256 (FIPS 180-4), for the hash above -------------------------------------------------------------------
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

/** SHA-256 of bytes: 32 bytes. */
export function sha256(bytes) {
  const bits = bytes.length * 8
  const n = ((bytes.length + 9 + 63) >> 6) << 6
  const m = new Uint8Array(n)
  m.set(bytes)
  m[bytes.length] = 0x80
  const view = new DataView(m.buffer)
  view.setUint32(n - 8, Math.floor(bits / 2 ** 32))
  view.setUint32(n - 4, bits >>> 0)
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
  const w = new Uint32Array(64)
  const rotr = (x, r) => (x >>> r) | (x << (32 - r))
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(o + i * 4)
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = w[i - 16] + s0 + w[i - 7] + s1
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh
  }
  const out = new Uint8Array(32)
  const ov = new DataView(out.buffer)
  h.forEach((x, i) => ov.setUint32(i * 4, x))
  return out
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
const utf8 = (text) => new TextEncoder().encode(text)

/** The stored hash of a password: SHA-256 of salt + password, then of the result with them again, ROUNDS times. */
export function lockHash(password, salt) {
  const tail = utf8(`${salt}\u0000${password}`)
  let h = sha256(tail)
  const buf = new Uint8Array(32 + tail.length)
  buf.set(tail, 32)
  for (let i = 1; i < ROUNDS; i++) {
    buf.set(h)
    h = sha256(buf)
  }
  return hex(h)
}

// --- The lock ---------------------------------------------------------------------------------------------------

let unlocked = null // the user id Money is unlocked for, until it's left
const listeners = new Set()
const changed = () => listeners.forEach((f) => f())

/** Calls `f` when Money locks or unlocks, or an eye shows or hides amounts; returns the unsubscribe. */
export function onLockChange(f) {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** Whether the user's Money asks for a password before showing. */
export const hasLock = (user) => !!user?.moneyLock?.hash

/** Whether Money shows for the user now: no password, or it was given since Money was last left. */
export const isOpen = (user) => !hasLock(user) || unlocked === user.id

/** Money is left: it asks for the password again, and every amount is hidden again. */
export function lock() {
  if (unlocked == null && !shownAll && !shown.size && !spendingOn && !spendingOff && !bucketsOpen && period === 'month') return
  unlocked = null
  shownAll = false
  shown.clear()
  spendingOn = spendingOff = false
  bucketsOpen = false
  period = 'month'
  changed()
}

// --- Amounts hidden (design.md, Money): every amount is hidden until an eye shows it, all of them (Money's), one
// bucket's (its card's, its screen's) or the spending card's; hidden again when Money is left, as the password asks again.
let shownAll = false
const shown = new Set() // bucket ids
let spendingOn = false // the spending card's eye opened (all hidden)
let spendingOff = false // the spending card's eye shut (all shown)
let bucketsOpen = false // the homescreen's buckets unfolded: so until Money is left, not just its screen

let period = 'month' // the homescreen's spending period (money.js periodSpan), on Android: kept as the folds are

/** The spending card's period; sets it. */
export const spendingPeriod = () => period
export function setSpendingPeriod(p) {
  period = p
  changed()
}

/** Whether the homescreen's buckets are unfolded; folds or unfolds them. */
export const areBucketsOpen = () => bucketsOpen
export function toggleBuckets() {
  bucketsOpen = !bucketsOpen
  changed()
}

/** Whether a bucket's amounts show (no id: those not of a bucket, as budgets'). */
export const isShown = (bucketId) => shownAll || (bucketId != null && shown.has(bucketId))
export const allShown = () => shownAll

/** Whether the spending card's amounts show: as every amount's eye, unless its own eye says otherwise. */
export const isSpendingShown = () => (shownAll ? !spendingOff : spendingOn)

/** The spending card's eye: its amounts shown or hidden, the rest as they are. */
export function toggleSpending() {
  if (shownAll) spendingOff = !spendingOff
  else spendingOn = !spendingOn
  changed()
}

/** The eye for every amount: all shown, or all hidden again. */
export function toggleAll() {
  shownAll = !shownAll
  shown.clear()
  spendingOn = spendingOff = false
  changed()
}

/** A bucket's eye: its amounts shown or hidden (with all shown, hiding one hides it alone). */
export function toggleBucket(id, buckets = []) {
  if (shownAll) {
    shownAll = false
    for (const b of buckets) if (b !== id) shown.add(b)
  } else if (shown.has(id)) shown.delete(id)
  else shown.add(id)
  changed()
}

/** Whether `password` is the user's (Money stays as it is). */
export const rightPassword = (user, password) => hasLock(user) && lockHash(password, user.moneyLock.salt) === user.moneyLock.hash

/** Of `users`, those whose Money is locked now: Export and Import ask for their passwords first (all users' money is in them). */
export const lockedOf = (users) => users.filter((u) => !isOpen(u))

/** Opens Money if `password` is the user's: whether it was. */
export function unlock(user, password) {
  if (!rightPassword(user, password)) return false
  unlocked = user.id
  changed()
  return true
}

/** Sets the user's password; an empty one removes it. Money stays open on this device. */
export async function setLock(user, password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)))
  await db.users.update(user.id, { moneyLock: password ? { salt, hash: lockHash(password, salt) } : undefined })
  unlocked = user.id
  changed()
}

// The app hidden: Money asks again when it's back.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.hidden && lock())
