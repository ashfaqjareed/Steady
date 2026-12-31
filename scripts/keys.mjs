// Packs the three secret files into one locked file, and unpacks them on a new computer.
//   npm run keys           (or double-click "Steady Keys.cmd")
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'

export const FILES = ['android/steady-release.jks', 'android/app/keystore.properties', 'android/steady-updates.pem']
const MARK = Buffer.from('STEADYKEYS1')
const keyOf = (pass, salt) => scryptSync(pass.normalize('NFKC'), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 })

export function lock(files, pass) {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', keyOf(pass, salt), iv)
  c.setAAD(MARK)
  const body = Buffer.concat([c.update(JSON.stringify(files)), c.final()])
  return Buffer.concat([MARK, salt, iv, c.getAuthTag(), body])
}
/** Throws when the password is wrong or a single byte was changed. */
export function unlock(blob, pass) {
  if (!blob.subarray(0, MARK.length).equals(MARK)) throw new Error('that is not a Steady keys file.')
  const at = MARK.length, d = createDecipheriv('aes-256-gcm', keyOf(pass, blob.subarray(at, at + 16)), blob.subarray(at + 16, at + 28))
  d.setAAD(MARK)
  d.setAuthTag(blob.subarray(at + 28, at + 44))
  try { return JSON.parse(Buffer.concat([d.update(blob.subarray(at + 44)), d.final()]).toString()) } catch { throw new Error('wrong password, or the file is damaged.') }
}

/** Typed without showing it. */
function secret(q) {
  process.stdout.write(q)
  const i = process.stdin
  return new Promise((done) => {
    let s = ''
    i.setRawMode?.(true); i.resume(); i.setEncoding('utf8')
    const hear = (t) => {
      for (const c of t) {
        if (c === '\u0003') process.exit(1)
        if (c === '\r' || c === '\n') { i.off('data', hear); i.setRawMode?.(false); i.pause(); process.stdout.write('\n'); done(s); return }
        s = c === '\b' || c === '\u007f' ? s.slice(0, -1) : s + c
      }
    }
    i.on('data', hear)
  })
}
const ask = async (q) => { const rl = createInterface({ input: process.stdin, output: process.stdout }); const a = (await rl.question(q)).trim().replace(/^"|"$/g, ''); rl.close(); return a }

async function main() {
  console.log('1  Back up my keys into one locked file\n2  Put my keys back on this computer')
  const pick = await ask('\nType 1 or 2: ')
  if (pick === '1') {
    const gone = FILES.filter((f) => !existsSync(f))
    if (gone.length) throw new Error(`these are not here, so there is nothing to back up: ${gone.join(', ')}`)
    console.log('\nChoose a password of at least 12 letters. Four odd words work well.\nWithout it nobody can open the file, and that includes you.')
    const a = await secret('Password: ')
    if (a.length < 12) throw new Error('that is too short.')
    if (await secret('Again: ') !== a) throw new Error('the two were not the same.')
    const out = join(homedir(), 'Downloads', `steady-keys-${new Date().toISOString().slice(0, 10)}.steadykeys`)
    const blob = lock(Object.fromEntries(FILES.map((f) => [f, readFileSync(f).toString('base64')])), a)
    unlock(blob, a) // proves it opens again before anyone relies on it
    writeFileSync(out, blob)
    console.log(`\nDONE. Saved and tested:\n${out}\n\nCopy it to a USB stick and one other safe place. Keep the password somewhere else.`)
  } else if (pick === '2') {
    const from = await ask('Drag the .steadykeys file into this window, then press Enter: ')
    if (!existsSync(from)) throw new Error('there is no file there.')
    const files = unlock(readFileSync(from), await secret('Password: '))
    for (const f of FILES) {
      if (typeof files[f] !== 'string') throw new Error(`${f} is not in that file.`)
      const b = Buffer.from(files[f], 'base64')
      if (existsSync(f) && !readFileSync(f).equals(b)) throw new Error(`${f} is already here and is different. Nothing was changed. Move it away first if you are sure.`)
    }
    for (const f of FILES) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, Buffer.from(files[f], 'base64')) }
    console.log('\nDONE. Your keys are back. You can release Steady from this computer.')
  } else throw new Error('nothing was chosen.')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(`\nSTOPPED: ${e.message}`); process.exitCode = 1 })
