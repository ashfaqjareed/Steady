import { deriveKey, fromB64, randomBytes, toB64 } from './crypto'
import { normalize, type Data } from './model'

/**
 * Key hierarchy
 * -------------
 * A random 256-bit data key (DEK) encrypts the vault. The DEK itself is stored
 * twice, each copy sealed with a different key:
 *
 *   passcode  --PBKDF2-->  wrapping key  --AES-GCM-->  DEK
 *   recovery  --PBKDF2-->  wrapping key  --AES-GCM-->  DEK
 *
 * Two things fall out of that, both of which the old single-key design could
 * not do: changing the passcode re-seals 32 bytes instead of re-encrypting
 * every habit, and a lost passcode can be recovered with the recovery code
 * without anyone ever holding a copy of the data they could read.
 *
 * Neither the passcode nor the recovery code is stored, in any form.
 */

const VAULT = 'steady.vault.v3'
const LEGACY = 'steady.vault.v1'
const GUARD = 'steady.guard.v1'

export const PASS_ITER = 600_000 // OWASP guidance for PBKDF2-SHA256
export const REC_ITER = 210_000 // the recovery code carries ~120 bits itself

type Sealed = { salt: string; iter: number; iv: string; ct: string }
type Stored = {
  v: 3
  len: number
  pass: Sealed
  rec: Sealed | null
  data: { iv: string; ct: string }
}

export type Session = { dek: CryptoKey; len: number }

/** A passcode change mints a fresh recovery code: the old one sealed the old passcode. */
export type ChangePinResult = { status: 'ok'; recovery: string } | { status: 'wrong' }

const enc = new TextEncoder()
const dec = new TextDecoder()

/* ---------- recovery codes ---------- */
// No 0/O/1/I/L: these get written on paper and typed back in by hand.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const GROUPS = 6
const PER_GROUP = 4

export function makeRecoveryCode() {
  const bytes = randomBytes(GROUPS * PER_GROUP)
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    if (i && i % PER_GROUP === 0) out += '-'
    out += ALPHABET[bytes[i] % ALPHABET.length]
  }
  return out
}

/** Accepts it however they typed it: spaces, lower case, missing dashes. */
export function canonicalRecovery(input: string) {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0').replace(/[IL]/g, '1')
  return raw
}
const normalizeForKdf = (code: string) => canonicalRecovery(code)
export const isRecoveryShaped = (code: string) => canonicalRecovery(code).length === GROUPS * PER_GROUP

/* ---------- sealing ---------- */
async function seal(secret: string, iter: number, dekBytes: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const salt = randomBytes(16)
  const key = await deriveKey(secret, salt, iter)
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, dekBytes)
  return { salt: toB64(salt), iter, iv: toB64(iv), ct: toB64(ct) }
}

async function unseal(secret: string, s: Sealed): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const key = await deriveKey(secret, fromB64(s.salt), s.iter)
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(s.iv) }, key, fromB64(s.ct))
    return new Uint8Array(raw) as Uint8Array<ArrayBuffer>
  } catch {
    return null // wrong secret: the GCM tag fails to verify
  }
}

/**
 * The key handed to the app is non-extractable, so a script that gets hold of
 * it can use it while the page lives but cannot copy it out. Re-sealing needs
 * the bytes, so they are kept here, in module scope, keyed by the key object
 * itself — never on the session the rest of the app passes around.
 */
const dekBytesFor = new WeakMap<CryptoKey, Uint8Array<ArrayBuffer>>()

async function importDek(bytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
  dekBytesFor.set(key, bytes.slice() as Uint8Array<ArrayBuffer>)
  return key
}

const wipe = (b: Uint8Array) => b.fill(0)

/* ---------- storage ---------- */
const readStored = (): Stored | null => {
  try {
    const raw = localStorage.getItem(VAULT)
    if (!raw) return null
    const v = JSON.parse(raw)
    return v?.v === 3 && v.pass && v.data ? v : null
  } catch { return null }
}

export const hasVault = () => {
  try { return !!localStorage.getItem(VAULT) || !!localStorage.getItem(LEGACY) } catch { return false }
}

/** How many digits this device's passcode has, so the lock screen draws the right dots. */
export function vaultPinLength(): number {
  const s = readStored()
  if (s) return s.len
  try { return localStorage.getItem(LEGACY) ? 4 : 6 } catch { return 6 }
}

export const hasRecovery = () => !!readStored()?.rec

async function writeVault(session: Session, data: Data, pass: Sealed, rec: Sealed | null) {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, session.dek, enc.encode(JSON.stringify(data)))
  const stored: Stored = { v: 3, len: session.len, pass, rec, data: { iv: toB64(iv), ct: toB64(ct) } }
  localStorage.setItem(VAULT, JSON.stringify(stored))
  localStorage.removeItem(LEGACY)
}

export async function saveVault(s: Session, data: Data) {
  const cur = readStored()
  if (!cur) throw new Error('no vault')
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, s.dek, enc.encode(JSON.stringify(data)))
  localStorage.setItem(VAULT, JSON.stringify({ ...cur, data: { iv: toB64(iv), ct: toB64(ct) } } satisfies Stored))
}

/** Creates the vault and returns the recovery code, which is shown exactly once. */
export async function createVault(pin: string, data: Data): Promise<{ session: Session; recovery: string }> {
  const dekBytes = randomBytes(32)
  const recovery = makeRecoveryCode()
  const [pass, rec] = await Promise.all([
    seal(pin, PASS_ITER, dekBytes),
    seal(normalizeForKdf(recovery), REC_ITER, dekBytes),
  ])
  const session: Session = { dek: await importDek(dekBytes), len: pin.length }
  wipe(dekBytes)
  await writeVault(session, data, pass, rec)
  return { session, recovery }
}

async function decryptPayload(dek: CryptoKey, payload: { iv: string; ct: string }): Promise<Data | null> {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(payload.iv) }, dek, fromB64(payload.ct))
    return normalize(JSON.parse(dec.decode(pt)))
  } catch { return null }
}

export async function unlockVault(pin: string): Promise<{ session: Session; data: Data } | null> {
  const s = readStored()
  if (s) {
    const dekBytes = await unseal(pin, s.pass)
    if (!dekBytes) return null
    const session: Session = { dek: await importDek(dekBytes), len: s.len }
    wipe(dekBytes)
    const data = await decryptPayload(session.dek, s.data)
    return data ? { session, data } : null
  }
  return unlockLegacy(pin)
}

/** Unlocks with the recovery code instead, for someone who has lost the passcode. */
export async function unlockWithRecovery(code: string): Promise<{ session: Session; data: Data } | null> {
  const s = readStored()
  if (!s?.rec) return null
  const dekBytes = await unseal(normalizeForKdf(code), s.rec)
  if (!dekBytes) return null
  const session: Session = { dek: await importDek(dekBytes), len: s.len }
  wipe(dekBytes)
  const data = await decryptPayload(session.dek, s.data)
  return data ? { session, data } : null
}

/**
 * Re-seals the data key under a new passcode. The habits themselves are never
 * touched, so this is instant however much history there is.
 * Returns a fresh recovery code, because the old one is replaced too.
 */
export async function resealPasscode(session: Session, newPin: string): Promise<string> {
  const cur = readStored()
  if (!cur) throw new Error('no vault')
  const kept = dekBytesFor.get(session.dek)
  if (!kept) throw new Error('key material unavailable')
  const dekBytes = kept.slice() as Uint8Array<ArrayBuffer>
  const recovery = makeRecoveryCode()
  const [pass, rec] = await Promise.all([
    seal(newPin, PASS_ITER, dekBytes),
    seal(normalizeForKdf(recovery), REC_ITER, dekBytes),
  ])
  wipe(dekBytes)
  localStorage.setItem(VAULT, JSON.stringify({ ...cur, len: newPin.length, pass, rec } satisfies Stored))
  return recovery
}

export function wipeVault() {
  localStorage.removeItem(VAULT)
  localStorage.removeItem(LEGACY)
  localStorage.removeItem(GUARD)
}

/* ---------- vaults made by the previous version ---------- */
async function unlockLegacy(pin: string): Promise<{ session: Session; data: Data } | null> {
  try {
    const raw = localStorage.getItem(LEGACY)
    if (!raw) return null
    const v = JSON.parse(raw) as { salt: string; iter: number; iv: string; ct: string }
    const key = await deriveKey(pin, fromB64(v.salt), v.iter)
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(v.iv) }, key, fromB64(v.ct))
    const data = normalize(JSON.parse(dec.decode(pt)))
    // Migrate in place to the new layout, keeping their existing passcode length.
    const { session } = await createVault(pin, data)
    return { session, data }
  } catch {
    return null
  }
}

/* ---------- brute-force guard ---------- */
const MAX_WAIT = 3_600_000
export type Guard = { fails: number; until: number }
export function readGuard(): Guard {
  try {
    const g = JSON.parse(localStorage.getItem(GUARD) || '{}')
    const g2 = { fails: Number(g.fails) || 0, until: Number(g.until) || 0 }
    // A clock moved back must not turn an hour's wait into a year's.
    if (g2.until > Date.now() + MAX_WAIT) {
      g2.until = Date.now() + MAX_WAIT
      localStorage.setItem(GUARD, JSON.stringify(g2))
    }
    return g2
  } catch { return { fails: 0, until: 0 } }
}
/**
 * One try at the passcode. It is counted before it is checked, so closing the app
 * halfway through a wrong try does not make it free.
 */
export async function tryPasscode(pin: string) {
  if (readGuard().until > Date.now()) return null
  recordFail()
  const res = await unlockVault(pin)
  if (res) clearGuard()
  return res
}
export function recordFail(): Guard {
  const g = readGuard()
  g.fails += 1
  if (g.fails >= 5) g.until = Date.now() + Math.min(30_000 * 2 ** (g.fails - 5), MAX_WAIT)
  localStorage.setItem(GUARD, JSON.stringify(g))
  return g
}
export function clearGuard() {
  localStorage.removeItem(GUARD)
}
