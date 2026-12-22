// Every icon the app ships, drawn from the same pixels Shappo is drawn from.
// Run with: npm run icons
import sharp from 'sharp'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { frame, STAGE_W } from '../src/lib/shappo.ts'

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url))
const BG = '#cbd8b9'
const cells = frame('idle', 3, 'none').map((c, i) => c && { c, x: i % STAGE_W, y: Math.floor(i / STAGE_W) }).filter(Boolean)
const x0 = Math.min(...cells.map((p) => p.x)), x1 = Math.max(...cells.map((p) => p.x)) + 1
const y0 = Math.min(...cells.map((p) => p.y)), y1 = Math.max(...cells.map((p) => p.y)) + 1
const W = x1 - x0, H = y1 - y0

// Runs of one colour become one rectangle, so the SVG stays small and has no seams.
const runs = []
for (const p of [...cells].sort((a, b) => a.y - b.y || a.x - b.x)) {
  const l = runs.at(-1)
  if (l && l.y === p.y && l.c === p.c && l.x + l.w === p.x) l.w++
  else runs.push({ ...p, w: 1 })
}
/** He fills `share` of a square, on a square `radius` corner background (or none). */
const svg = ({ share, bg, radius = 0 }) => {
  const S = Math.max(W, H) / share
  const ox = (S - W) / 2 - x0, oy = (S - H) / 2 - y0
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 ${+S.toFixed(3)} ${+S.toFixed(3)}" shape-rendering="crispEdges">` +
    (bg ? `<rect width="100%" height="100%" rx="${+(S * radius).toFixed(2)}" fill="${bg}" shape-rendering="auto"/>` : '') +
    `<g transform="translate(${+ox.toFixed(3)} ${+oy.toFixed(3)})">${runs.map((r) => `<path fill="${r.c}" d="M${r.x} ${r.y}h${r.w}v1h-${r.w}z"/>`).join('')}</g></svg>`
}
const png = (s, size, out) => sharp(Buffer.from(s), { density: 300 }).resize(size, size).png().toFile(out)

await writeFile(at('public/icon.svg'), svg({ share: 0.76, bg: BG, radius: 0.23 }))
await png(svg({ share: 0.76, bg: BG, radius: 0.23 }), 192, at('public/icon-192.png'))
await png(svg({ share: 0.76, bg: BG, radius: 0.23 }), 512, at('public/icon-512.png'))
await png(svg({ share: 0.74, bg: BG }), 180, at('public/apple-touch-icon.png'))
await png(svg({ share: 0.58, bg: BG }), 512, at('public/icon-maskable-512.png'))

/* ---- Android ---- */
const res = 'android/app/src/main/res'
const DPI = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
for (const [d, k] of Object.entries(DPI)) {
  await mkdir(at(`${res}/mipmap-${d}`), { recursive: true })
  await png(svg({ share: 0.76, bg: BG, radius: 0.23 }), 48 * k, at(`${res}/mipmap-${d}/ic_launcher.png`))
  await png(svg({ share: 0.66, bg: BG, radius: 0.5 }), 48 * k, at(`${res}/mipmap-${d}/ic_launcher_round.png`))
  // Launchers crop an adaptive icon to its middle 72 of 108 units.
  await png(svg({ share: 0.5 }), 108 * k, at(`${res}/mipmap-${d}/ic_launcher_foreground.png`))
}

/** One-colour outline of him for the status bar and themed icons; eyes and mouth are holes. */
const mono = (dp, share) => {
  const S = Math.max(W, H) / share, ox = (S - W) / 2 - x0, oy = (S - H) / 2 - y0
  const dark = frame('idle', 3, 'none')
  const solid = cells.filter((p) => {
    const inside = p.x > x0 + 4 && p.x < x1 - 4 && p.y > y0 + 10 && p.y < y1 - 5
    return !(inside && dark[p.y * STAGE_W + p.x] === lineOf)
  })
  const rows = []
  for (const p of solid.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const l = rows.at(-1)
    if (l && l.y === p.y && l.x + l.w === p.x) l.w++
    else rows.push({ x: p.x, y: p.y, w: 1 })
  }
  const d = rows.map((r) => `M${+(r.x + ox).toFixed(2)},${+(r.y + oy).toFixed(2)}h${r.w}v1h-${r.w}z`).join('')
  return `<?xml version="1.0" encoding="utf-8"?>\n<!-- Written by scripts/make-icons.mjs -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="${dp}dp" android:height="${dp}dp"\n    android:viewportWidth="${+S.toFixed(3)}" android:viewportHeight="${+S.toFixed(3)}">\n    <path android:fillColor="#FFFFFFFF" android:pathData="${d}" />\n</vector>\n`
}
// The outline colour is whatever his leftmost pixel is drawn in.
const lineOf = cells.reduce((a, b) => (b.x < a.x ? b : a)).c
await writeFile(at(`${res}/drawable/ic_stat_shappo.xml`), mono(24, 0.96))
await writeFile(at(`${res}/drawable/ic_mono_shappo.xml`), mono(108, 0.5))
await png(svg({ share: 0.5 }), 576, at(`${res}/drawable/splash_shappo.png`))
await png(svg({ share: 0.96 }), 192, at(`${res}/drawable/widget_shappo.png`))

// The starter splash pictures and the starter vector icon are not used any more.
for (const dir of await readdir(at(res))) {
  if (/^drawable-(port|land)-/.test(dir)) await rm(at(`${res}/${dir}`), { recursive: true })
}
for (const f of ['drawable/splash.png', 'drawable/ic_launcher_background.xml', 'drawable-v24']) await rm(at(`${res}/${f}`), { recursive: true, force: true })
console.log('icons written')
