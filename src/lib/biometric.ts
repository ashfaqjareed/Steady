import { fromB64, randomBytes, toB64 } from './crypto'

/**
 * Optional fingerprint / face unlock, built on WebAuthn's PRF extension.
 *
 * How it works, and the trade-off, stated plainly because it matters:
 * the authenticator holds a secret that never leaves the device and is only
 * released after the user verifies themselves. We use that secret to encrypt
 * the passcode and keep the ciphertext here. Unlocking therefore needs the
 * real finger or face, not just access to the browser's storage. Someone who
 * copies localStorage alone still cannot read it.
 *
 * It is strictly opt-in: with it off, nothing derived from the passcode is
 * ever written down.
 */
const STORE = 'steady.bio.v1'
const RP_NAME = 'Steady'
const INFO = new TextEncoder().encode('steady-biometric-v1')

type Stored = { credId: string; prfSalt: string; iv: string; ct: string }

const read = (): Stored | null => {
  try {
    const raw = localStorage.getItem(STORE)
    if (!raw) return null
    const v = JSON.parse(raw)
    return typeof v?.credId === 'string' && typeof v?.ct === 'string' ? v : null
  } catch { return null }
}

export const isEnrolled = () => !!read()
export const forget = () => localStorage.removeItem(STORE)

export async function isSupported() {
  try {
    if (!window.PublicKeyCredential || !window.isSecureContext) return false
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch { return false }
}

async function keyFromPrf(secret: ArrayBuffer) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: INFO },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

type PrfResults = { first?: ArrayBuffer }
const prfOf = (c: PublicKeyCredential): PrfResults | undefined =>
  (c.getClientExtensionResults() as { prf?: { results?: PrfResults; enabled?: boolean } }).prf?.results

/** Registers a platform credential and seals the passcode behind it. */
export async function enroll(pin: string): Promise<boolean> {
  if (!(await isSupported())) return false
  const prfSalt = randomBytes(32)
  const userId = randomBytes(16)

  const created = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: RP_NAME, id: location.hostname },
      user: { id: userId, name: 'steady-local', displayName: RP_NAME },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60_000,
      attestation: 'none',
      extensions: { prf: { eval: { first: prfSalt } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null
  if (!created) return false

  const credId = toB64(new Uint8Array(created.rawId))
  // Most authenticators only hand back the PRF output on an assertion, so ask for one now.
  let secret = prfOf(created)?.first
  if (!secret) {
    const got = (await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: 'public-key', id: new Uint8Array(created.rawId) }],
        userVerification: 'required',
        timeout: 60_000,
        extensions: { prf: { eval: { first: prfSalt } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null
    secret = got ? prfOf(got)?.first : undefined
  }
  if (!secret) return false // the device has no PRF support: fall back to passcode only

  const key = await keyFromPrf(secret)
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(pin))
  const stored: Stored = { credId, prfSalt: toB64(prfSalt), iv: toB64(iv), ct: toB64(ct) }
  localStorage.setItem(STORE, JSON.stringify(stored))
  return true
}

/** Returns the passcode after a successful verification, or null. */
export async function unlock(): Promise<string | null> {
  const s = read()
  if (!s) return null
  try {
    const got = (await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: 'public-key', id: fromB64(s.credId) }],
        userVerification: 'required',
        timeout: 60_000,
        extensions: { prf: { eval: { first: fromB64(s.prfSalt) } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null
    const secret = got ? prfOf(got)?.first : undefined
    if (!secret) return null
    const key = await keyFromPrf(secret)
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(s.iv) }, key, fromB64(s.ct))
    return new TextDecoder().decode(pt)
  } catch {
    return null // cancelled, wrong finger, or the credential is gone
  }
}
