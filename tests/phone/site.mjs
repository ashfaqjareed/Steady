// A pretend steady website for the phone rehearsal, including the ways a hostile one would cheat.
//   node tests/phone/site.mjs        then  curl localhost:4180/_/<case>
import { createPrivateKey, generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { crc32, deflateRawSync, gzipSync } from 'node:zlib'
import { codeOf, sha256, signNote, zipFolder } from '../../scripts/ota.mjs'

const OUT = 'shots/phone'
const key = createPrivateKey(readFileSync(`${OUT}/key.pem`))
const thief = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey
const good = readFileSync(`${OUT}/30101.zip`), app = readFileSync(`${OUT}/3.2.0.apk`), old = readFileSync(`${OUT}/3.1.0.apk`)

/** A bundle holding one file under any name at all, which an honest packer would never write. */
const oneFile = (files) => {
  const local = [], index = []
  let at = 0
  for (const [n, text] of files) {
    const name = Buffer.from(n), raw = Buffer.from(text), z = deflateRawSync(raw), h = Buffer.alloc(26)
    h.writeUInt16LE(20, 0); h.writeUInt16LE(8, 4); h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(name.length, 22)
    local.push(Buffer.from('PK\x03\x04', 'latin1'), h, name, z)
    const c = Buffer.alloc(14); c.writeUInt32LE(at, 10)
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, c, name); at += 30 + name.length + z.length
  }
  const d = Buffer.concat(index), e = Buffer.alloc(18)
  e.writeUInt16LE(files.length, 4); e.writeUInt16LE(files.length, 6); e.writeUInt32LE(d.length, 8); e.writeUInt32LE(at, 12)
  return Buffer.concat([...local, d, Buffer.from('PK\x05\x06', 'latin1'), e])
}
const dead = oneFile([['index.html', '<!doctype html><title>x</title><body style="background:#a00">This version never starts</body>']])
const climber = oneFile([['index.html', 'x'], ['../../shared_prefs/planted.xml', 'owned']])

let seq = Math.floor(Date.now() / 1000)
const note = (o = {}) => ({
  app: 'com.steady.habits', seq: ++seq, news: 'Five new widgets, and long days fit',
  web: { version: '3.1.1', code: 30101, minNative: 30100, size: good.length, sha256: sha256(good) },
  apk: { version: '3.1.0', code: 30100, size: old.length, sha256: sha256(old) }, notice: null, ...o,
})
const web = (version, file, more = {}) => ({ web: { version, code: codeOf(version), minNative: 30100, size: file.length, sha256: sha256(file), ...more } })
const none = () => note({ ...web('3.1.0', good) })
const say = (kind, title, text, more = {}) => ({ ...none(), notice: { kind, id: `${kind}-${seq}`, title, text, ...more } })

const CASES = {
  none: () => ({ note: signNote(none(), key) }),
  good: () => ({ note: signNote(note(), key), zip: good }),
  apk: () => ({ note: signNote(note({ ...web('3.2.0', good, { minNative: 30200 }), apk: { version: '3.2.0', code: 30200, size: app.length, sha256: sha256(app) }, news: 'A new widget' }), key), apk: app }),
  dead: () => ({ note: signNote(note(web('3.1.2', dead)), key), zip: dead }),
  fix: () => ({ note: signNote(say('maintenance', 'Back soon', 'I am mending the website. It should take about an hour.'), key) }),
  fixgood: () => ({ note: signNote({ ...note(), notice: { kind: 'maintenance', id: 'm2', title: 'Back soon', text: 'I am mending the website.' } }, key), zip: good }),
  moved: () => ({ note: signNote(say('moved', 'New address', 'Steady is on Google Play now.', { android: 'https://play.google.com/store/apps/details?id=com.steady.habits' }), key) }),
  // The cheats. After each of these the phone must still be running what it had.
  'x-forged': () => ({ note: signNote(note(web('3.1.9', good)), thief), zip: good }),
  'x-edited': () => { const n = JSON.parse(signNote(note(), key)); const p = JSON.parse(Buffer.from(n.payload, 'base64')); p.web.version = '3.1.9'; p.web.code = 30109; return { note: JSON.stringify({ ...n, payload: Buffer.from(JSON.stringify(p)).toString('base64') }), zip: good } },
  'x-replay': () => ({ note: signNote({ ...note(web('3.1.9', good)), seq: 1000 }, key), zip: good }),
  'x-otherapp': () => ({ note: signNote({ ...note(web('3.1.9', good)), app: 'com.other' }, key), zip: good }),
  'x-swapped': () => { const b = Buffer.from(good); b[b.length >> 1] ^= 1; return { note: signNote(note(web('3.1.9', good)), key), zip: b } },
  'x-short': () => ({ note: signNote(note(web('3.1.9', good)), key), zip: good.subarray(0, good.length - 500) }),
  'x-long': () => ({ note: signNote(note(web('3.1.9', good)), key), zip: Buffer.concat([good, Buffer.alloc(100_000)]) }),
  'x-climb': () => ({ note: signNote(note(web('3.1.9', climber)), key), zip: climber }),
  'x-huge': () => ({ note: signNote(note(web('3.1.9', good, { size: 9e9 })), key), zip: good }),
  'x-bignote': () => ({ note: ' '.repeat(200_000) + signNote(note(), key), zip: good }),
  'x-garbage': () => ({ note: '<html>login to wifi</html>' }),
  'x-redirect': () => ({ redirect: true }),
  'x-gone': () => ({}),
  'x-oldapk': () => ({ note: signNote(note({ ...web('3.2.0', good, { minNative: 30200 }), apk: { version: '3.2.0', code: 30200, size: old.length, sha256: sha256(old) } }), key), apk: old }),
}
let now = CASES.none()
const seen = []
createServer((q, r) => {
  const p = q.url
  if (p === '/_cases') return r.end(JSON.stringify(Object.keys(CASES)))
  if (p === '/_seen') return r.end(JSON.stringify(seen.splice(0)))
  if (p.startsWith('/_/')) { now = CASES[p.slice(3)](); return r.end('ok') }
  seen.push({ path: p, headers: q.headers })
  if (now.redirect) return r.writeHead(302, { location: 'http://10.0.2.2:4180/elsewhere' }).end()
  const body = p === '/ota/manifest.json' ? now.note : p === '/ota/web.zip' ? now.zip : p === '/download/steady.apk' ? now.apk : null
  if (body == null) return r.writeHead(404).end('no')
  // Packed the way Vercel packs text, and in pieces, so progress can be seen.
  const gz = p.endsWith('.json') && /gzip/.test(q.headers['accept-encoding'] ?? '')
  r.writeHead(200, gz ? { 'content-encoding': 'gzip' } : {})
  const b = gz ? gzipSync(body) : Buffer.from(body)
  let i = 0
  const go = () => { if (i >= b.length) return r.end(); r.write(b.subarray(i, i += 60_000)); setTimeout(go, 25) }
  go()
}).listen(4180, () => console.log('pretend site on 4180'))
