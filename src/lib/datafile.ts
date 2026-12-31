import { deriveKey, fromB64, randomBytes, seal, toB64, unseal } from './crypto'
import { normalize, type Data } from './model'

/* ============================================================
   The file somebody takes with them: to a new phone, a new
   address, or the app from a store. Locked with a password of
   its own, because the file leaves the device and six digits
   would not hold up on somebody else's computer.
   ============================================================ */

export const MIN_PASSWORD = 10
const ITER = 600_000
export const MAX_FILE = 8_000_000

type Locked = { steady: 'locked'; v: 1; iter: number; salt: string; iv: string; ct: string }

export async function lockFile(data: Data, password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await deriveKey(password.normalize('NFKC'), salt, ITER)
  return JSON.stringify({ steady: 'locked', v: 1, iter: ITER, salt: toB64(salt), ...(await seal(key, data)) } satisfies Locked)
}

export type Opened = { kind: 'data'; data: Data } | { kind: 'locked'; file: Locked } | { kind: 'bad'; why: string }

/** Works out what a chosen file is. Everything in it is cleaned before it is used. */
export function readFile(text: string): Opened {
  let x: Record<string, unknown>
  try { x = JSON.parse(text) } catch { return { kind: 'bad', why: 'That is not a Steady file.' } }
  if (x?.steady === 'locked') {
    const ok = x.v === 1 && ['salt', 'iv', 'ct'].every((k) => typeof x[k] === 'string')
      // A made-up count could otherwise keep the phone busy for hours.
      && Number.isInteger(x.iter) && (x.iter as number) >= 100_000 && (x.iter as number) <= 2_000_000
    return ok ? { kind: 'locked', file: x as unknown as Locked } : { kind: 'bad', why: 'That file is damaged, or from a newer Steady.' }
  }
  const data = normalize(x)
  return data.habits.length || data.tasks.length ? { kind: 'data', data } : { kind: 'bad', why: 'There are no habits in that file.' }
}

/** Null when the password is wrong or the file was changed. */
export async function unlockFile(file: Locked, password: string): Promise<Data | null> {
  try {
    const key = await deriveKey(password.normalize('NFKC'), fromB64(file.salt), file.iter)
    return normalize(await unseal(key, file.iv, file.ct))
  } catch { return null }
}
