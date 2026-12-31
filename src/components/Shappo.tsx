import { memo, useEffect, useRef } from 'react'
import { frame, HEAD, reel, seasonal, STAGE_H, STAGE_W, stillOf, type Act, type Outfit } from '../lib/shappo'
import { daypart, type Daypart } from '../lib/date'

/* ---------- one clock for every Shappo on screen ----------
   Eight ticks a second, and none at all while the tab is hidden or nothing is
   mounted. Two of him cost one timer, not two. */
const subs = new Set<(f: number) => void>()
let tick = 0
let timer = 0
const run = () => { tick++; subs.forEach((fn) => fn(tick)) }
const sync = () => {
  const want = subs.size > 0 && document.visibilityState === 'visible'
  if (want && !timer) timer = window.setInterval(run, 125)
  if (!want && timer) { clearInterval(timer); timer = 0 }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', sync)

const calm = () =>
  document.documentElement.dataset.motion === 'calm' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function paint(cv: HTMLCanvasElement, act: Act, f: number, outfit: Outfit, head: boolean) {
  const ctx = cv.getContext('2d')
  if (!ctx) return
  const ox = head ? HEAD.x : 0, oy = head ? HEAD.y : 0
  ctx.clearRect(0, 0, cv.width, cv.height)
  const cells = frame(act, f, outfit)
  for (let y = 0; y < cv.height; y++) {
    for (let x = 0; x < cv.width; x++) {
      const c = cells[(y + oy) * STAGE_W + x + ox]
      if (c) { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1) }
    }
  }
}

/**
 * Shappo himself. Pass one act, or several to have him move from one to the
 * next. Drawn at one canvas pixel per cell and scaled by the browser, so a
 * repaint costs the same at 40px wide as it does filling a phone.
 */
export const Shappo = memo(function Shappo({ act, outfit = 'none', className = '', head = false, still = false, label, level }: {
  act: Act | Act[]; outfit?: Outfit; className?: string
  head?: boolean; still?: boolean; label?: string
  /** For 'grow' only: how far along it is, 0 to 1. */
  level?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const key = Array.isArray(act) ? act.join() : act
  const far = useRef(level)
  far.current = level

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const acts = key.split(',') as Act[]
    if (still || calm()) { paint(cv, acts[0], level == null ? stillOf(acts[0]) : Math.round(level * 100) * 8, outfit, head); return }
    let visible = true
    let start = tick
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    io.observe(cv)
    const draw = (f: number) => {
      if (!visible) return
      const t = f - start
      if (far.current != null) { paint(cv, acts[0], Math.round(far.current * 100) * 8 + (t % 8), outfit, head); return }
      const each = 96 // twelve seconds an act
      paint(cv, acts[Math.floor(t / each) % acts.length], t % each, outfit, head)
    }
    draw(start)
    subs.add(draw)
    sync()
    return () => { subs.delete(draw); io.disconnect(); sync() }
  }, [key, outfit, head, still, level != null && calm() ? level : 0]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <canvas
      ref={ref} className={`shappo ${className}`}
      width={head ? HEAD.size : STAGE_W} height={head ? HEAD.size : STAGE_H}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  )
})

export const dress = (o: Outfit | 'auto', now: Date): Outfit =>
  o !== 'auto' ? o : seasonal(now)

/* ---------- faces for a profile ---------- */
export const FACES: { id: string; outfit: Outfit; bg: string }[] = [
  { id: 's1', outfit: 'none', bg: '#cbd8b9' },
  { id: 's2', outfit: 'beanie', bg: '#ffe27a' },
  { id: 's3', outfit: 'cap', bg: '#bfe3ff' },
  { id: 's4', outfit: 'phones', bg: '#d9d2ff' },
  { id: 's5', outfit: 'flower', bg: '#2a3a20' },
  { id: 's6', outfit: 'nightcap', bg: '#ffc9b8' },
]

export function Avatar({ value, name }: { value: string | null; name: string }) {
  if (value?.startsWith('data:')) return <img src={value} alt="" />
  const face = FACES.find((f) => f.id === value)
  if (face) return <span className="face" style={{ background: face.bg }}><Shappo act="idle" outfit={face.outfit} head still /></span>
  if (value) return <>{value}</>
  return name ? <>{name[0].toUpperCase()}</> : <span className="face"><Shappo act="idle" head still /></span>
}

/* ---------- what he says, and what he does about it ---------- */
export type Ctx = {
  name: string; part: Daypart
  doneToday: number; dueToday: number; streak: number
  hasMissed: boolean; tasks: number; intention: string
}

export function linesFor({ name, part, doneToday, dueToday, streak, hasMissed, tasks, intention }: Ctx): string[] {
  const left = dueToday - doneToday
  const list = tasks ? [`${tasks} ${tasks === 1 ? 'thing' : 'things'} on your list. I wrote ${tasks === 1 ? 'it' : 'them'} down.`] : []
  if (dueToday > 0 && left === 0) return ['Every habit, ticked. Go and enjoy the rest.', streak > 1 ? `${streak} days running. I am doing a small dance.` : 'That is the whole list.', ...list]
  if (part === 'night') return [left > 0 ? `${left} left, but sleep counts too.` : 'Everyone is asleep. So am I, nearly.', 'Tomorrow is a fresh row.']
  if (hasMissed) return ['You missed a day. It was only a day.', ...(intention ? [`You told me why: ${intention}`] : ['Today is still open.']), ...list]
  if (part === 'morning') return [`Morning${name ? `, ${name}` : ''}. Which one is easiest?`, left > 1 ? `${left} to go. Start small.` : 'One tick and the day has begun.', ...list]
  if (part === 'afternoon') return [left > 1 ? `${left} still open. Plenty of day left.` : 'Nearly there.', 'Tell me anything you need to remember.', ...list]
  return [left > 1 ? `${left} left before the day closes.` : 'One quick one, then rest.', 'Anything to put down for tomorrow?', ...list]
}

export function actsFor(c: Ctx, now: Date): Act[] {
  if (c.dueToday > 0 && c.doneToday === c.dueToday) return ['cheer', ...reel(c.part, now)]
  if (c.part !== 'night' && c.hasMissed && c.doneToday === 0) return ['sad', ...reel(c.part, now)]
  return reel(c.part, now)
}

/** Him, small, beside a sentence. For empty states and dialogs. */
export function ShappoSays({ act = 'wave', children }: { act?: Act; children: React.ReactNode }) {
  return (
    <div className="says">
      <Shappo act={act} className="says-him" outfit={dress('auto', new Date())} />
      <p className="says-text">{children}</p>
    </div>
  )
}

export { daypart }
