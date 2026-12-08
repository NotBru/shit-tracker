// The backup's keys, encryption and signed requests (backup/server.mjs), with no imports and only web APIs, so the
// app (backup.js) and Node (.claude/skills/log-food/scripts/food.mjs) share it.
//
// From one random secret come, by HKDF, an AES-GCM key that encrypts the gzipped data, and an Ed25519 key whose public
// half is the backup's name on the server and signs every request.

const PREFIX = 'food-tracker-backup/1'   // the app's old name, kept: it keys every existing backup
const MAGIC = new TextEncoder().encode('FTB1')
// Ed25519 private keys only import as PKCS#8: this header, then the 32-byte seed.
const PKCS8_ED25519 = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20])

export const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
export const sha256 = (data) => crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data)

export const newSecret = () => b64u(crypto.getRandomValues(new Uint8Array(32)))
export const SECRET_RE = /^[A-Za-z0-9_-]{43}$/

/**
 * A secret derived from another (HKDF, `info` naming what it's for): a shared bucket's, from the backup's. Whoever holds
 * it can't work back to the one it came from.
 */
export async function deriveSecret(secret, info) {
  const base = await crypto.subtle.importKey('raw', unb64u(secret), 'HKDF', false, ['deriveBits'])
  return b64u(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new TextEncoder().encode(`${PREFIX} derived ${info}`) }, base, 256))
}

// X25519 private keys import as PKCS#8 too: this header, then the 32-byte seed.
const PKCS8_X25519 = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20])
export const PERSON_KEY_RE = /^[A-Za-z0-9_-]{43}$/

/**
 * A person's X25519 key pair, from a secret of theirs (derived from their backup's): { key (the public half, base64url:
 * what others whitelist), privateKey }.
 */
export async function personKeys(secret) {
  const privateKey = await crypto.subtle.importKey('pkcs8', new Uint8Array([...PKCS8_X25519, ...unb64u(secret)]), { name: 'X25519' }, true, ['deriveBits'])
  const { x } = await crypto.subtle.exportKey('jwk', privateKey)
  return { key: x, privateKey }
}

/** The secret two people have in common (X25519: one's private key, the other's public one), base64url. */
export async function pairSecret(privateKey, theirKey) {
  const pub = await crypto.subtle.importKey('raw', unb64u(theirKey), { name: 'X25519' }, false, [])
  return b64u(await crypto.subtle.deriveBits({ name: 'X25519', public: pub }, privateKey, 256))
}

/** A secret made of several (a shared bucket's, of its members' shares): base64url of the SHA-256 of `text`. */
export const hashSecret = async (text) => b64u(await sha256(text))

const keyCache = new Map()
/** { id, signKey, aesKey } for a secret. */
export function keysOf(secret) {
  if (!keyCache.has(secret)) keyCache.set(secret, deriveKeys(secret))
  return keyCache.get(secret)
}
async function deriveKeys(secret) {
  const base = await crypto.subtle.importKey('raw', unb64u(secret), 'HKDF', false, ['deriveBits'])
  const bits = (info) => crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new TextEncoder().encode(`${PREFIX} ${info}`) }, base, 256)
  const seed = new Uint8Array(await bits('ed25519'))
  const pkcs8 = new Uint8Array([...PKCS8_ED25519, ...seed])
  let signKey
  try {
    signKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign'])
  } catch {
    throw new Error("This browser can't make Ed25519 signatures, which the backup needs. Try updating it.")
  }
  const { x: id } = await crypto.subtle.exportKey('jwk', signKey)
  const aesKey = await crypto.subtle.importKey('raw', await bits('aes-gcm'), 'AES-GCM', false, ['encrypt', 'decrypt'])
  return { id, signKey, aesKey }
}

/**
 * A signed request to the backup server; `base` is '' in the app (same origin). Throws an Error with `status` and the
 * server's `json` unless the answer is 2xx. `newKeys` also signs (a key change).
 */
export async function request(base, method, path, { keys, newKeys, body = new Uint8Array(), prev = '' }) {
  const time = String(Date.now())
  const text = new TextEncoder().encode([PREFIX, method, path, time, prev, hex(await sha256(body))].join('\n'))
  const sign = async (k) => b64u(await crypto.subtle.sign('Ed25519', k.signKey, text))
  const headers = { 'X-Time': time, 'X-Prev': prev, 'X-Signature': await sign(keys) }
  if (newKeys) headers['X-New-Signature'] = await sign(newKeys)
  let res
  try {
    res = await fetch(base + path, { method, body: method === 'GET' || method === 'DELETE' ? undefined : body, cache: 'no-store', headers })
  } catch {
    throw Object.assign(new Error("Couldn't reach the backup server. Are you online?"), { offline: true })
  }
  if (res.ok) return res // 204 included: a GET of an unchanged backup (server.mjs)
  const json = await res.json().catch(() => ({}))
  throw Object.assign(new Error(json.error ?? `The backup server answered ${res.status}.`), { status: res.status, json })
}

async function gzip(data, compress) {
  const stream = new Blob([data]).stream().pipeThrough(compress ? new CompressionStream('gzip') : new DecompressionStream('gzip'))
  return new Response(stream)[compress ? 'arrayBuffer' : 'text']()
}

/** `FTB1` + IV + AES-GCM(gzip(text)). */
export async function encrypt(aesKey, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: MAGIC }, aesKey, await gzip(text, true))
  return new Uint8Array([...MAGIC, ...iv, ...new Uint8Array(ct)])
}

export async function decrypt(aesKey, bytes) {
  if (MAGIC.some((b, i) => bytes[i] !== b)) throw new Error("That isn't a backup this app made.")
  let plain
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(4, 16), additionalData: MAGIC }, aesKey, bytes.slice(16))
  } catch {
    throw new Error("The backup couldn't be decrypted with this secret.")
  }
  return gzip(plain, false)
}

// Files (temp notes' pictures): `FTF1` + IV + AES-GCM(bytes), not gzipped (pictures are compressed already). The file's
// id is authenticated with it, so the server can't hand one file out as another.
const FILE_MAGIC = 'FTF1'
const fileAd = (id) => new TextEncoder().encode(`${FILE_MAGIC} ${id}`)

export async function encryptFile(aesKey, id, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: fileAd(id) }, aesKey, bytes)
  return new Uint8Array([...new TextEncoder().encode(FILE_MAGIC), ...iv, ...new Uint8Array(ct)])
}

export async function decryptFile(aesKey, id, bytes) {
  if (new TextDecoder().decode(bytes.slice(0, 4)) !== FILE_MAGIC) throw new Error("That isn't a file this app made.")
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(4, 16), additionalData: fileAd(id) }, aesKey, bytes.slice(16)))
  } catch {
    throw new Error("The file couldn't be decrypted with this secret.")
  }
}
