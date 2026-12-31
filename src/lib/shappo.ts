/* ============================================================
   Shappo, drawn from code.

   One 40 x 36 pixel stage, repainted eight times a second. Every
   act is a function of the frame number, so there are no sprite
   sheets to download and the same routine paints the app icon,
   the widget art and the character on screen.

   Nothing in here touches the DOM: `frame()` returns colours in a
   flat array, and whoever wants a picture turns that into one.
   ============================================================ */

export const STAGE_W = 40
export const STAGE_H = 36
export const FPS = 8
const GROUND = 32

export type Act =
  | 'idle' | 'wave' | 'walk' | 'write' | 'water' | 'stretch' | 'think'
  | 'cheer' | 'sad' | 'sleep' | 'hide' | 'skate' | 'snow'
  | 'grow' | 'fix' | 'move'

/** The helmet is for work only, so it is not in the wardrobe below. */
export type Outfit = 'none' | 'beanie' | 'cap' | 'phones' | 'flower' | 'nightcap' | 'helmet'
export const OUTFITS: { id: Outfit; label: string }[] = [
  { id: 'none', label: 'Just the sprout' },
  { id: 'beanie', label: 'Beanie' },
  { id: 'cap', label: 'Cap' },
  { id: 'phones', label: 'Headphones' },
  { id: 'flower', label: 'Flower' },
  { id: 'nightcap', label: 'Nightcap' },
]

const C = {
  line: '#1f2b17',
  body: '#d9f250', lit: '#f0ff9c', shade: '#aecb35',
  boot: '#5d7a2a', leaf: '#5fae4c', leafDark: '#3f8638',
  cheek: '#ff9c78', mouth: '#c8503a', white: '#ffffff',
  blue: '#3f78e0', blueLit: '#7eabff', blueDark: '#2a55ad',
  coral: '#ff7d5c', coralDark: '#d3563a',
  plum: '#7a63d2', plumLit: '#a594ec',
  snow: '#f4f9ff', snowShade: '#c9dbef', ice: '#a9d2f2',
  paper: '#fffdf2', ink: '#74806a', wood: '#c98a4b',
  tin: '#8fa3b5', tinDark: '#667b8f', soil: '#8a5a3a', pot: '#dd7a4f',
  gold: '#ffd24a', amber: '#e09a1f', card: '#d9a066', cardDark: '#b57c45', cardLit: '#ecc08d',
}

type Cell = string | null

class Stage {
  px: Cell[] = new Array(STAGE_W * STAGE_H).fill(null)
  /** Cells that should be wrapped in the dark outline. Weather and sparkle opt out. */
  solid = new Uint8Array(STAGE_W * STAGE_H)

  put(x: number, y: number, w: number, h: number, c: string, solid = true) {
    x = Math.round(x); y = Math.round(y)
    for (let j = Math.max(0, y); j < Math.min(STAGE_H, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(STAGE_W, x + w); i++) {
        const n = j * STAGE_W + i
        this.px[n] = c
        this.solid[n] = solid ? 1 : 0
      }
    }
  }

  /** Loose specks that must never cover the character. */
  speck(x: number, y: number, c: string) {
    x = Math.round(x); y = Math.round(y)
    if (x < 0 || y < 0 || x >= STAGE_W || y >= STAGE_H) return
    const n = y * STAGE_W + x
    if (!this.px[n]) this.px[n] = c
  }

  outline() {
    const add: number[] = []
    for (let y = 0; y < STAGE_H; y++) {
      for (let x = 0; x < STAGE_W; x++) {
        const n = y * STAGE_W + x
        if (this.solid[n]) continue
        if (
          (x > 0 && this.solid[n - 1]) || (x < STAGE_W - 1 && this.solid[n + 1]) ||
          (y > 0 && this.solid[n - STAGE_W]) || (y < STAGE_H - 1 && this.solid[n + STAGE_W])
        ) add.push(n)
      }
    }
    for (const n of add) this.px[n] = C.line
  }
}

/* ---------- the character ---------- */
const INSET = [5, 3, 2, 1, 1, 0, 0, 0, 0, 0, 0, 1]
type Eyes = 'open' | 'shut' | 'glad' | 'low'
type Arm = 'down' | 'out' | 'up' | 'high' | 'front' | 'none'
type Pose = {
  x: number; y: number
  eyes?: Eyes; look?: -1 | 0 | 1
  mouth?: 'smile' | 'open' | 'flat' | 'none'
  left?: Arm; right?: Arm
  /** Leg lift in pixels, left then right. */
  legs?: [number, number]
  boot?: string
  flap?: number
  droop?: boolean
  /** Seen from behind: no face, and his rucksack instead. */
  back?: boolean
  outfit: Outfit
}

const ARM_Y: Record<Arm, number> = { down: 7, out: 5, up: 2, high: -1, front: 6, none: 0 }

function sprout(s: Stage, x: number, y: number, flap = 0, droop = false) {
  s.put(x + 7, y - 3, 2, 4, C.leafDark)
  if (droop) {
    s.put(x + 4, y - 2, 3, 2, C.leaf); s.put(x + 3, y - 1, 1, 2, C.leaf)
    s.put(x + 9, y - 2, 3, 2, C.leafDark); s.put(x + 12, y - 1, 1, 2, C.leafDark)
    return
  }
  s.put(x + 3, y - 5 + flap, 4, 2, C.leaf); s.put(x + 5, y - 3 + flap, 2, 1, C.leaf)
  s.put(x + 9, y - 6 - flap, 4, 2, C.leaf); s.put(x + 9, y - 4 - flap, 2, 1, C.leafDark)
}

function wear(s: Stage, x: number, y: number, o: Outfit, flap: number, droop: boolean) {
  if (o === 'beanie') {
    sprout(s, x, y - 4, flap, droop)
    s.put(x + 5, y - 3, 6, 1, C.blue)
    s.put(x + 3, y - 2, 10, 2, C.blue)
    s.put(x + 2, y, 12, 1, C.blue)
    for (const [i, j] of [[5, -2], [8, -2], [11, -1], [4, 0], [7, 0], [10, 0]]) s.put(x + i, y + j, 1, 1, C.blueLit)
    s.put(x + 1, y + 1, 14, 2, C.blueDark)
    for (let i = 2; i < 14; i += 3) s.put(x + i, y + 1, 1, 2, C.blue)
    return
  }
  if (o === 'cap') {
    sprout(s, x, y - 2, flap, droop)
    s.put(x + 4, y - 1, 8, 1, C.coral)
    s.put(x + 2, y, 12, 2, C.coral)
    s.put(x + 1, y + 2, 17, 1, C.coralDark)
    return
  }
  if (o === 'helmet') {
    s.put(x + 4, y - 4, 8, 1, C.gold); s.put(x + 3, y - 3, 10, 2, C.gold); s.put(x + 2, y - 1, 12, 2, C.gold)
    s.put(x + 7, y - 5, 2, 6, C.white); s.put(x + 4, y - 3, 2, 1, C.white)
    s.put(x, y + 1, 16, 1, C.amber)
    return
  }
  if (o === 'nightcap') {
    s.put(x + 2, y, 12, 2, C.white)
    s.put(x + 4, y - 2, 9, 2, C.plum); s.put(x + 7, y - 4, 7, 2, C.plum)
    s.put(x + 11, y - 5, 5, 2, C.plumLit); s.put(x + 14, y - 3, 3, 3, C.plumLit)
    s.put(x + 15, y, 3, 3, C.white)
    return
  }
  sprout(s, x, y, flap, droop)
  if (o === 'phones') {
    s.put(x + 3, y - 1, 10, 1, C.line); s.put(x + 1, y, 2, 4, C.line); s.put(x + 13, y, 2, 4, C.line)
    s.put(x - 1, y + 4, 3, 5, C.coral); s.put(x + 14, y + 4, 3, 5, C.coral)
  }
  if (o === 'flower') {
    const fx = x + 1, fy = y - 1
    s.put(fx + 1, fy, 2, 1, C.coral); s.put(fx, fy + 1, 1, 2, C.coral); s.put(fx + 3, fy + 1, 1, 2, C.coral)
    s.put(fx + 1, fy + 3, 2, 1, C.coral); s.put(fx + 1, fy + 1, 2, 2, C.gold)
  }
}

function face(s: Stage, p: Pose) {
  const { x, y } = p
  s.put(x + 3, y + 3, 2, 1, C.lit); s.put(x + 2, y + 4, 1, 2, C.lit)
  const look = p.look ?? 0
  const eye = (ex: number) => {
    const e = p.eyes ?? 'open'
    if (e === 'open') { s.put(ex + look, y + 5, 2, 3, C.line); s.put(ex + look, y + 5, 1, 1, C.white) }
    else if (e === 'low') { s.put(ex, y + 6, 2, 2, C.line); s.put(ex - 1, y + 5, 3, 1, C.shade) }
    else if (e === 'shut') s.put(ex - 1, y + 7, 3, 1, C.line)
    else { s.put(ex - 1, y + 7, 1, 1, C.line); s.put(ex, y + 6, 1, 1, C.line); s.put(ex + 1, y + 7, 1, 1, C.line) }
  }
  eye(x + 4); eye(x + 10)
  s.put(x + 2, y + 8, 2, 1, C.cheek); s.put(x + 12, y + 8, 2, 1, C.cheek)
  const m = p.mouth ?? 'smile'
  if (m === 'smile') { s.put(x + 7, y + 9, 2, 1, C.line); s.put(x + 6, y + 8, 1, 1, C.line); s.put(x + 9, y + 8, 1, 1, C.line) }
  if (m === 'flat') s.put(x + 7, y + 9, 2, 1, C.line)
  if (m === 'open') { s.put(x + 6, y + 8, 4, 1, C.line); s.put(x + 6, y + 9, 4, 1, C.mouth); s.put(x + 7, y + 10, 2, 1, C.mouth) }
}

function draw(s: Stage, p: Pose) {
  const { x, y } = p
  const legs = p.legs ?? [0, 0]
  const boot = p.boot ?? C.boot
  s.put(x + 3, y + 12 - legs[0], 3, 2, boot)
  s.put(x + 10, y + 12 - legs[1], 3, 2, boot)

  const arm = (side: 'l' | 'r', a: Arm) => {
    if (a === 'none' || a === 'front') return
    const ax = side === 'l' ? x - 2 : x + 16
    const c = side === 'l' ? C.body : C.shade
    // Raised arms run all the way down to the widest part of him, or they float.
    s.put(ax, y + ARM_Y[a], 2, a === 'down' ? 3 : a === 'out' ? 2 : 8 - ARM_Y[a], c)
    if (a === 'high' || a === 'up') s.put(side === 'l' ? ax + 1 : ax - 1, y + 5, 2, 3, c)
  }
  arm('l', p.left ?? 'down')
  arm('r', p.right ?? 'down')

  INSET.forEach((inset, row) => {
    s.put(x + inset, y + row, 16 - inset * 2, 1, C.body)
    s.put(x + 16 - inset - 2, y + row, 2, 1, C.shade)
  })
  s.put(x + 2, y + 10, 12, 1, C.shade); s.put(x + 1, y + 11, 14, 1, C.shade)
  if (p.back) {
    s.put(x + 4, y + 3, 1, 3, C.coralDark); s.put(x + 11, y + 3, 1, 3, C.coralDark)
    s.put(x + 4, y + 5, 8, 6, C.line); s.put(x + 5, y + 5, 6, 5, C.coral); s.put(x + 5, y + 7, 6, 1, C.coralDark); s.put(x + 7, y + 7, 2, 2, C.gold)
  } else face(s, p)

  wear(s, x, y, p.outfit, p.flap ?? 0, !!p.droop)

  // Hands that cross the body are drawn last so they sit in front of the face.
  if (p.left === 'front') s.put(x + 1, y + 7, 3, 2, C.shade)
  if (p.right === 'front') s.put(x + 12, y + 7, 3, 2, C.shade)
}

/* ---------- the acts ---------- */
const HOME = { x: 12, y: GROUND - 14 }
const blinks = (f: number) => f % 27 === 0 || f % 27 === 1 || f % 41 === 5
/** Steps through a list, one entry every `hold` frames. */
const step = <T,>(f: number, list: readonly T[], hold = 1): T => list[Math.floor(f / hold) % list.length]

const flakes = (s: Stage, f: number) => {
  for (let i = 0; i < 9; i++) {
    const y = (f * 0.55 + i * 11.3) % 34
    s.speck(((i * 17 + 5) % 40) + Math.sin((f + i * 9) / 7) * 1.4, y, i % 2 ? C.snow : C.snowShade)
  }
}

const ACTS: Record<Act, (s: Stage, f: number, o: Outfit) => void> = {
  idle(s, f, outfit) {
    const y = HOME.y + (f % 12 < 6 ? 0 : 1)
    draw(s, { x: HOME.x, y, outfit, eyes: blinks(f) ? 'shut' : 'open', look: step(f, [0, 0, 1, 0, 0, -1] as const, 9), flap: step(f, [0, 0, 1], 5), legs: y > HOME.y ? [1, 1] : [0, 0] })
  },
  wave(s, f, outfit) {
    draw(s, { ...HOME, outfit, left: 'down', right: step(f, ['up', 'high'] as const, 2), eyes: f % 20 > 14 ? 'glad' : blinks(f) ? 'shut' : 'open', mouth: 'open', flap: step(f, [0, 1], 2) })
  },
  walk(s, f, outfit) {
    const k = f % 4
    draw(s, { x: HOME.x, y: HOME.y - (k % 2), outfit, legs: k < 2 ? [2, 0] : [0, 2], left: k < 2 ? 'out' : 'down', right: k < 2 ? 'down' : 'out', eyes: blinks(f) ? 'shut' : 'open', look: 1, flap: k % 2 })
    for (let i = 0; i < 3; i++) s.speck(36 - ((f * 1.4 + i * 13) % 38), GROUND + 1, C.shade)
  },
  write(s, f, outfit) {
    const y = HOME.y
    const t = f % 40
    draw(s, { x: 8, y, outfit, look: 1, eyes: blinks(f) ? 'shut' : 'open', left: 'down', right: 'none', mouth: t > 32 ? 'open' : 'smile', flap: t > 32 ? step(f, [0, 1], 2) : 0 })
    // the pad
    s.put(25, 15, 11, 15, C.wood); s.put(26, 17, 9, 12, C.paper); s.put(28, 14, 5, 2, C.tinDark)
    const rows = Math.min(3, Math.floor(t / 10) + 1)
    for (let r = 0; r < rows; r++) {
      const ry = 19 + r * 3
      const full = r < rows - 1 || t > 30
      s.put(27, ry, 1, 1, full ? C.leaf : C.ink)
      s.put(29, ry, full ? 5 : Math.max(1, Math.floor((t % 10) / 2)), 1, C.ink)
    }
    // the hand and pencil
    const px = t > 30 ? 26 : 29 + Math.floor((t % 10) / 2), py = t > 30 ? 26 : 19 + (rows - 1) * 3
    s.put(px - 1, py + 1, 2, 2, C.coral); s.put(px - 3, py + 3, 2, 2, C.gold); s.put(23, y + 8, 3, 2, C.shade)
  },
  water(s, f, outfit) {
    const t = f % 56
    const pour = t > 6 && t < 40
    draw(s, { x: 4, y: HOME.y, outfit, look: 1, eyes: t > 40 ? 'glad' : blinks(f) ? 'shut' : 'open', right: 'out', mouth: t > 40 ? 'open' : 'smile', flap: t > 40 ? step(f, [0, 1], 2) : 0 })
    const cy = pour ? 20 : 22
    s.put(21, cy, 6, 5, C.tin); s.put(22, cy + 4, 5, 1, C.tinDark); s.put(27, cy + (pour ? 2 : 0), 2, 1, C.tin); s.put(29, cy + (pour ? 3 : -1), 1, 2, C.tinDark)
    if (pour) for (let i = 0; i < 4; i++) s.speck(30 + (i % 2), cy + 5 + ((f + i * 2) % 5), C.blueLit)
    // the pot, and what comes up out of it
    s.put(29, 28, 8, 1, C.pot); s.put(30, 29, 6, 4, C.pot); s.put(30, 27, 6, 1, C.soil)
    const g = Math.min(8, Math.floor(t / 5))
    if (g > 0) s.put(33, 27 - g, 1, g, C.leafDark)
    if (g > 2) s.put(31, 26 - Math.floor(g / 2), 2, 1, C.leaf)
    if (g > 4) s.put(34, 25 - Math.floor(g / 2), 2, 1, C.leaf)
    if (g > 7) { s.put(32, 17, 3, 1, C.coral); s.put(32, 19, 3, 1, C.coral); s.put(31, 18, 1, 1, C.coral); s.put(35, 18, 1, 1, C.coral); s.put(32, 18, 3, 1, C.gold) }
  },
  stretch(s, f, outfit) {
    const k = step(f, [0, 0, -1, -2, -2, -1, 0, 1, 2, 2, 1, 0], 2)
    const up = f % 24 > 3
    draw(s, { x: HOME.x + k, y: HOME.y - (up ? 1 : 0), outfit, left: up ? 'high' : 'down', right: up ? 'high' : 'down', eyes: up ? 'shut' : 'open', mouth: up ? 'open' : 'smile', flap: up ? 1 : 0 })
    s.put(33, 4, 4, 4, C.gold, false)
    if (f % 8 < 4) { s.speck(35, 1, C.gold); s.speck(30, 6, C.gold); s.speck(39, 6, C.gold); s.speck(35, 10, C.gold) }
    else { s.speck(32, 3, C.gold); s.speck(38, 3, C.gold); s.speck(32, 9, C.gold); s.speck(38, 9, C.gold) }
  },
  think(s, f, outfit) {
    draw(s, { ...HOME, outfit, right: 'front', look: 1, mouth: 'flat', eyes: blinks(f) ? 'shut' : 'open', flap: step(f, [0, 1], 6) })
    const n = Math.floor(f / 4) % 4
    for (let i = 0; i < n; i++) s.put(31 + i * 3, 10, 2, 2, C.lit)
  },
  cheer(s, f, outfit) {
    const k = f % 10
    const dy = [0, 1, -2, -5, -7, -7, -5, -2, 1, 0][k]
    const air = k > 1 && k < 8
    draw(s, { x: HOME.x, y: HOME.y + dy, outfit, left: air ? 'high' : 'out', right: air ? 'high' : 'out', legs: air ? [1, 1] : dy > 0 ? [1, 1] : [0, 0], eyes: 'glad', mouth: 'open', flap: air ? 1 : 0 })
    const bits = [C.coral, C.blueLit, C.gold, C.leaf, C.plumLit]
    for (let i = 0; i < 14; i++) {
      const y = (f * (0.7 + (i % 3) * 0.25) + i * 7) % 34
      const x = (i * 11 + 3) % 40
      s.speck(x, y, bits[i % 5]); s.speck(x + (Math.floor(f / 2 + i) % 2), y + 1, bits[i % 5])
    }
  },
  sad(s, f, outfit) {
    const y = HOME.y + (f % 20 < 10 ? 1 : 0)
    draw(s, { x: HOME.x, y, outfit, legs: y > HOME.y ? [1, 1] : [0, 0], eyes: blinks(f) ? 'shut' : 'low', mouth: 'flat', droop: true })
  },
  sleep(s, f, outfit) {
    const y = HOME.y + 1 + (f % 20 < 10 ? 0 : 1)
    draw(s, { x: HOME.x - 2, y, outfit: outfit === 'none' ? 'nightcap' : outfit, legs: [y - HOME.y, y - HOME.y], eyes: 'shut', mouth: 'flat', droop: true })
    for (let i = 0; i < 2; i++) {
      const t = (f + i * 14) % 28
      if (t > 20) continue
      const zx = 30 + Math.floor(t / 7), zy = 14 - Math.floor(t / 2)
      s.put(zx, zy, 4, 1, C.plumLit, false); s.put(zx + 2, zy + 1, 1, 1, C.plumLit, false)
      s.put(zx + 1, zy + 2, 1, 1, C.plumLit, false); s.put(zx, zy + 3, 4, 1, C.plumLit, false)
    }
  },
  /** Turns his back while a passcode goes in, whistling. */
  hide(s, f, outfit) {
    const y = HOME.y + (f % 16 < 8 ? 0 : 1)
    draw(s, { x: HOME.x, y, outfit, back: true, legs: y > HOME.y ? [1, 1] : [0, 0], flap: step(f, [0, 0, 1], 5) })
    const t = f % 24
    if (t < 14) {
      const nx = 31 + Math.floor(t / 5), ny = 15 - Math.floor(t / 2)
      s.put(nx, ny + 3, 2, 2, C.plum); s.put(nx + 1, ny, 1, 4, C.plum); s.put(nx + 2, ny, 2, 1, C.plum)
    }
  },
  skate(s, f, outfit) {
    const t = (f % 48) / 48
    const x = 12.5 + Math.sin(t * Math.PI * 2) * 6
    const right = Math.cos(t * Math.PI * 2) > 0
    const push = f % 8 < 4
    const y = HOME.y - 1 + (push ? 0 : 1)
    s.put(0, GROUND + 2, STAGE_W, 1, C.ice, false)
    draw(s, { x, y, outfit: outfit === 'none' ? 'beanie' : outfit, left: 'out', right: 'out', look: right ? 1 : -1, legs: push ? [0, 2] : [2, 0], boot: C.white, eyes: blinks(f) ? 'shut' : 'open', mouth: 'open', flap: push ? 1 : 0 })
    // scarf, always trailing the way he came from
    s.put(x + 2, y + 10, 12, 2, C.coral); s.put(right ? x - 3 : x + 15, y + 9 + (push ? 0 : 1), 4, 2, C.coral)
    for (let i = 0; i < 4; i++) s.speck(right ? x - 2 - ((f + i * 2) % 6) : x + 18 + ((f + i * 2) % 6), GROUND + 1 - ((f + i) % 4), C.snow)
    flakes(s, f)
  },
  /**
   * An update arriving. The frame carries two things: hundreds of eight count how much
   * has come, and the rest keeps the water falling while it waits.
   */
  grow(s, f, outfit) {
    const part = Math.min(100, Math.floor(f / 8)) / 100, k = f % 8
    const full = part >= 1
    draw(s, { x: 2, y: HOME.y - (full && k % 4 < 2 ? 1 : 0), outfit, look: 1, eyes: full ? 'glad' : k === 7 && f % 40 < 8 ? 'shut' : 'open', right: full ? 'high' : 'out', left: full ? 'high' : 'down', mouth: full ? 'open' : 'smile', flap: k > 3 ? 1 : 0 })
    if (!full) {
      s.put(19, 17, 6, 5, C.tin); s.put(20, 21, 5, 1, C.tinDark); s.put(25, 19, 2, 1, C.tin); s.put(27, 20, 1, 2, C.tinDark)
      for (let i = 0; i < 4; i++) s.speck(29 + (i % 3), 22 + ((k + i * 2) % 5), C.blueLit)
    }
    s.put(27, 28, 10, 1, C.pot); s.put(28, 29, 8, 4, C.pot); s.put(28, 27, 8, 1, C.soil)
    const g = Math.round(part * 18), sway = full ? (k > 3 ? 1 : 0) : 0
    if (g > 0) s.put(31, 27 - g, 2, g, C.leafDark)
    if (g > 4) { s.put(28, 23, 3, 2, C.leaf); s.put(27, 22, 2, 1, C.leaf) }
    if (g > 8) { s.put(33, 19, 3, 2, C.leaf); s.put(35, 18, 2, 1, C.leaf) }
    if (g > 12) { s.put(28, 15, 3, 2, C.leaf); s.put(27, 14, 2, 1, C.leaf) }
    if (g > 15) {
      const x = 28 + sway, y = 6
      s.put(x + 2, y - 2, 4, 2, C.coral); s.put(x + 2, y + 4, 4, 2, C.coral); s.put(x, y, 2, 4, C.coral); s.put(x + 6, y, 2, 4, C.coral)
      s.put(x + 1, y - 1, 1, 1, C.coral); s.put(x + 6, y - 1, 1, 1, C.coral); s.put(x + 1, y + 4, 1, 1, C.coral); s.put(x + 6, y + 4, 1, 1, C.coral)
      s.put(x + 2, y, 4, 4, C.gold)
    }
  },
  /** At work: helmet on, knocking a nail into a plank. */
  fix(s, f) {
    const k = f % 10
    const up = k < 5
    draw(s, { x: 4, y: HOME.y + (k === 5 ? 1 : 0), outfit: 'helmet', look: 1, right: up ? 'up' : 'out', eyes: k === 5 || k === 6 ? 'shut' : 'open', mouth: k > 5 ? 'open' : 'flat', legs: k === 5 ? [1, 1] : [0, 0] })
    s.put(23, 27, 15, 3, C.wood); s.put(24, 28, 4, 1, C.cardDark); s.put(31, 28, 5, 1, C.cardDark)
    s.put(25, 30, 2, 4, C.cardDark); s.put(34, 30, 2, 4, C.cardDark)
    s.put(29, up ? 23 : 25, 2, up ? 4 : 2, C.tin)
    if (up) { s.put(23, 15, 2, 8, C.wood); s.put(21, 12, 7, 4, C.tinDark); s.put(26, 12, 2, 4, C.tin) }
    else { s.put(20, 22, 8, 2, C.wood); s.put(28, 20, 4, 5, C.tinDark); s.put(28, 23, 4, 2, C.tin) }
    if (k === 5 || k === 6) for (const [i, j] of [[26, 18], [34, 18], [36, 22], [30, 15], [25, 21]]) s.speck(i + (k - 5), j - (k - 5), C.gold)
  },
  /** Moving house: his plant on top of the box. */
  move(s, f, outfit) {
    const k = f % 4, b = k % 2
    draw(s, { x: 5, y: HOME.y - b, outfit, legs: k < 2 ? [2, 0] : [0, 2], left: 'down', right: 'none', look: 1, eyes: blinks(f) ? 'shut' : 'open', flap: b })
    s.put(20, 19 - b, 14, 10, C.card); s.put(20, 19 - b, 14, 2, C.cardLit); s.put(25, 19 - b, 3, 10, C.cardDark); s.put(30, 25 - b, 2, 2, C.coral)
    s.put(23, 14 - b, 6, 5, C.pot); s.put(22, 14 - b, 8, 1, C.coralDark)
    s.put(25, 9 - b, 2, 5, C.leafDark); s.put(22, 9 - b, 3, 2, C.leaf); s.put(27, 8 - b, 3, 2, C.leaf)
    s.put(18, 25 - b, 5, 2, C.shade)
    for (let i = 0; i < 3; i++) s.speck(38 - ((f * 1.4 + i * 13) % 40), GROUND + 1, C.shade)
  },
  snow(s, f, outfit) {
    const pat = f % 6 < 3
    draw(s, { x: 20, y: HOME.y, outfit: outfit === 'none' ? 'beanie' : outfit, look: -1, left: pat ? 'up' : 'out', right: 'down', eyes: f % 30 > 24 ? 'glad' : blinks(f) ? 'shut' : 'open', mouth: 'open', flap: pat ? 0 : 1 })
    s.put(3, 26, 13, 8, C.snow); s.put(2, 28, 15, 5, C.snow); s.put(4, 32, 12, 1, C.snowShade); s.put(14, 27, 2, 5, C.snowShade)
    s.put(5, 19, 9, 7, C.snow); s.put(12, 20, 2, 5, C.snowShade)
    s.put(6, 13, 7, 6, C.snow); s.put(11, 14, 2, 4, C.snowShade)
    s.put(7, 15, 1, 1, C.line); s.put(10, 15, 1, 1, C.line); s.put(8, 16, 4, 1, C.coral)
    s.put(9, 21, 1, 1, C.line); s.put(9, 24, 1, 1, C.line)
    s.put(4, 12, 11, 1, C.coralDark); s.put(6, 8, 7, 4, C.coral)
    s.put(5, 19, 9, 1, C.blue); s.put(5, 20, 2, 3, C.blue)
    flakes(s, f)
  },
}

/** What he puts on when nobody chose: the beanie for December and January. */
export const seasonal = (now: Date): Outfit => (now.getMonth() === 11 || now.getMonth() === 0 ? 'beanie' : 'none')

/** One frame of one act: STAGE_W x STAGE_H colours, null where nothing is drawn. */
export function frame(act: Act, f: number, outfit: Outfit = 'none'): Cell[] {
  const s = new Stage()
  ACTS[act](s, f, outfit)
  s.outline()
  return s.px
}

/** Head only, square, for avatars and the app icon. */
export const HEAD = { x: 9, y: 7, size: 23 }

/** The still that says the most about an act, for people who asked for less motion. */
const STILL: Partial<Record<Act, number>> = { grow: 800, fix: 5, move: 3, write: 34, water: 50, cheer: 4, skate: 8, wave: 2, stretch: 12, think: 14, sleep: 4, hide: 3 }
export const stillOf = (act: Act) => STILL[act] ?? 3

/** What he is up to, by the clock and the calendar. December and January bring the snow out. */
export function reel(part: 'night' | 'morning' | 'afternoon' | 'evening', now: Date): Act[] {
  if (part === 'night') return ['sleep']
  const base: Act[] =
    part === 'morning' ? ['stretch', 'water', 'write']
      : part === 'afternoon' ? ['walk', 'write', 'water']
        : ['write', 'idle', 'water']
  return now.getMonth() === 11 || now.getMonth() === 0 ? [base[0], 'skate', base[1], 'snow', base[2]] : [...base, 'idle']
}
