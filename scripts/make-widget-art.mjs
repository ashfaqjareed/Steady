// Draws Shappo for the home-screen widgets, from the same code that draws him in the app,
// and unpacks the headline font so Android can read it. Run after changing src/lib/shappo.ts:
//   node scripts/make-widget-art.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import sharp from 'sharp'
import { createServer } from 'vite'

const RES = 'android/app/src/main/res'
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
const { frame, stillOf, OUTFITS, STAGE_W: W, STAGE_H: H } = await vite.ssrLoadModule('/src/lib/shappo.ts')
await vite.close()

// The order here is the order of ACTS and OUTFITS in Widgets.java.
const ACTS = ['idle', 'wave', 'cheer', 'sleep', 'water']
const px = Buffer.alloc(W * ACTS.length * H * OUTFITS.length * 4)
OUTFITS.forEach(({ id }, row) => ACTS.forEach((act, col) => {
  frame(act, stillOf(act), id).forEach((c, n) => {
    if (!c) return
    const at = (((row * H + Math.floor(n / W)) * W * ACTS.length) + col * W + (n % W)) * 4
    px.writeUIntBE(parseInt(c.slice(1), 16), at, 3)
    px[at + 3] = 255
  })
}))
mkdirSync(`${RES}/drawable-nodpi`, { recursive: true })
await sharp(px, { raw: { width: W * ACTS.length, height: H * OUTFITS.length, channels: 4 } }).png({ palette: true }).toFile(`${RES}/drawable-nodpi/shappo_sheet.png`)

// A .woff is a .ttf with each table compressed and a longer index.
const woff = readFileSync('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff')
const n = woff.readUInt16BE(12)
const pow = 2 ** Math.floor(Math.log2(n)) * 16
const head = Buffer.alloc(12 + n * 16)
woff.copy(head, 0, 4, 8)
head.writeUInt16BE(n, 4); head.writeUInt16BE(pow, 6); head.writeUInt16BE(Math.log2(pow / 16), 8); head.writeUInt16BE(n * 16 - pow, 10)
const parts = [head]
let offset = head.length
for (let i = 0; i < n; i++) {
  const e = 44 + i * 20
  const [at, packed, size] = [4, 8, 12].map((o) => woff.readUInt32BE(e + o))
  const raw = woff.subarray(at, at + packed)
  const table = packed < size ? inflateSync(raw) : raw
  woff.copy(head, 12 + i * 16, e, e + 4)
  woff.copy(head, 16 + i * 16, e + 16, e + 20)
  head.writeUInt32BE(offset, 20 + i * 16); head.writeUInt32BE(size, 24 + i * 16)
  const padded = Buffer.concat([table, Buffer.alloc((4 - (size % 4)) % 4)])
  parts.push(padded); offset += padded.length
}
mkdirSync(`${RES}/font`, { recursive: true })
writeFileSync(`${RES}/font/anton.ttf`, Buffer.concat(parts))
console.log('Widget art and font written.')
process.exit()
