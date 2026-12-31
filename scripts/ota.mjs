// The signed note phones read, and the bundle of screens they download.
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, createPublicKey, sign as signBytes, verify as verifyBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'

export const KEY_FILE = 'android/steady-updates.pem'
export const NOTE_FILE = 'public/ota/manifest.json'
export const APP = 'com.steady.habits'
export const sha256 = (b) => createHash('sha256').update(b).digest('hex')
export const codeOf = (v) => v.split('.').reduce((n, x) => n * 100 + Number(x), 0)

/** The key, once it is known to be the one phones expect. */
export function updateKey() {
  if (!existsSync(KEY_FILE)) throw new Error(`the update key is missing. Put it back with Steady Keys.cmd (part 9 of HOW-TO-RELEASE.md).`)
  const key = createPrivateKey(readFileSync(KEY_FILE))
  const built = readFileSync('android/app/src/main/res/values/updates.xml', 'utf8').match(/name="update_key"[^>]*>([^<]+)</)[1]
  if (publicOf(key) !== built) throw new Error('the update key is not the one inside the app. Phones would refuse every update.')
  return key
}
export const publicOf = (key) => createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64')

export function signNote(note, key) {
  const body = Buffer.from(JSON.stringify(note))
  return JSON.stringify({ payload: body.toString('base64'), sig: signBytes('sha256', body, key).toString('base64') }) + '\n'
}
export function openNote(text, key) {
  const { payload, sig } = JSON.parse(text)
  const body = Buffer.from(payload, 'base64')
  if (key && !verifyBytes('sha256', body, createPublicKey(key), Buffer.from(sig, 'base64'))) throw new Error('the published note was not signed by this key.')
  return JSON.parse(body.toString('utf8'))
}
/** Always larger than the one before, so an old note can never replace a new one. */
export const nextSeq = (old) => Math.max(Math.floor(Date.now() / 1000), (old?.seq ?? 0) + 1)

/**
 * A fingerprint of everything a phone cannot get over the air: the Android code, its
 * settings and its plugins. While it stays the same, screens alone are enough.
 */
export function nativeHash() {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'android/app/src/main', 'android/app/build.gradle', 'android/variables.gradle', 'android/app/proguard-rules.pro', 'capacitor.config.ts'], { encoding: 'utf8' })
    .trim().split('\n').filter((f) => existsSync(f)).sort()
  const h = createHash('sha256')
  // Windows and other systems end lines differently. That is not a change.
  for (const f of files) h.update(f).update(Buffer.from(readFileSync(f).filter((b) => b !== 13)))
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
  for (const [k, v] of Object.entries(lock).sort()) if (/^node_modules\/@capacitor\/(?!cli)/.test(k)) h.update(`${k}@${v.version}`)
  return h.digest('hex')
}

/** Packs a folder. Written out here because it is forty lines, and one less stranger in the build. */
export function zipFolder(dir) {
  const walk = (d) => readdirSync(d).sort().flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p] })
  const local = [], index = []
  let at = 0
  for (const f of walk(dir)) {
    const name = Buffer.from(f.slice(dir.length + 1).replaceAll('\\', '/')), raw = readFileSync(f), packed = deflateRawSync(raw, { level: 9 })
    const h = Buffer.alloc(26)
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4)
    h.writeUInt16LE(0x5021, 8) // one fixed date, so the same screens always give the same file
    h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(packed.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(name.length, 22)
    local.push(Buffer.from('PK\x03\x04', 'latin1'), h, name, packed)
    const c = Buffer.alloc(16)
    c.writeUInt32LE(at, 10 + 2)
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, c.subarray(2), name)
    at += 4 + 26 + name.length + packed.length
  }
  const dirBytes = Buffer.concat(index), end = Buffer.alloc(18), count = index.length / 4
  end.writeUInt16LE(count, 4); end.writeUInt16LE(count, 6); end.writeUInt32LE(dirBytes.length, 8); end.writeUInt32LE(at, 12)
  return Buffer.concat([...local, dirBytes, Buffer.from('PK\x05\x06', 'latin1'), end])
}

export const saveNote = (note, key) => writeFileSync(NOTE_FILE, signNote(note, key))
export const savedNote = (key) => (existsSync(NOTE_FILE) ? openNote(readFileSync(NOTE_FILE, 'utf8'), key) : null)
