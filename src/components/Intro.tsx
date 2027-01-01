import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { haptic } from '../lib/haptics'
import { EASE } from '../lib/motion'
import { playChime, playStep } from '../lib/sound'
import type { Act, Outfit } from '../lib/shappo'
import { Shappo } from './Shappo'

/* ============================================================
   Meeting Shappo. Five scenes, one act each, and the next colour
   floods up from the floor between them.

   The flood is a single <path> whose shape is tweened, not a
   filtered blob: a handful of numbers a frame, on one element.
   ============================================================ */

const HOLD = 4600
const SEEN = 'steady.intro.v2'

export const introSeen = () => {
  try { return localStorage.getItem(SEEN) === '1' } catch { return false }
}
const markSeen = () => { try { localStorage.setItem(SEEN, '1') } catch { /* private mode */ } }

type Scene = { act: Act; outfit?: Outfit; bg: string; dark?: boolean; title: string; line: string }
const SCENES: Scene[] = [
  { act: 'wave', bg: '#d4f64d', title: 'Meet Shappo', line: 'He keeps your days, so you do not have to hold them in your head.' },
  { act: 'write', bg: '#cbd8b9', title: 'Just tell him', line: 'Say "call mum tomorrow at 5pm". He writes it down and puts it on the right day.' },
  { act: 'water', bg: '#ffd9c2', outfit: 'cap', title: 'Small, daily', line: 'Tick one habit at a time. The month fills in, one square after another.' },
  { act: 'hide', bg: '#25341b', dark: true, title: 'He never looks', line: 'Six digits lock everything, encrypted on this device. No account and no server.' },
  { act: 'skate', bg: '#bfe0f7', title: 'Off we go', line: 'A few quick questions, and your first week is ready.' },
]

/** Same commands in every shape, so each can tween into the next: floor, swell, full. */
const FLOOD = [
  'M0,104 C20,104 30,104 50,104 C70,104 80,104 100,104 L100,110 L0,110 Z',
  'M0,62 C18,34 34,40 50,56 C68,74 82,66 100,30 L100,110 L0,110 Z',
  'M0,-6 C20,-6 30,-6 50,-6 C70,-6 80,-6 100,-6 L100,110 L0,110 Z',
]

export function Intro({ onDone, returning }: { onDone: () => void; returning: boolean }) {
  const reduce = !!useReducedMotion()
  const [i, setI] = useState(0)
  const [prev, setPrev] = useState(SCENES[0].bg)
  /** Once someone takes over, the sequence stops driving itself. */
  const [manual, setManual] = useState(false)
  const timer = useRef(0)
  const last = i === SCENES.length - 1

  const finish = useCallback(() => { haptic('tap'); playChime(); markSeen(); onDone() }, [onDone])
  const to = useCallback((n: number, byHand = true) => {
    const next = Math.min(SCENES.length - 1, Math.max(0, n))
    if (byHand) { setManual(true); haptic('tap'); playStep() }
    if (next === i) return
    setPrev(SCENES[i].bg)
    setI(next)
  }, [i])

  useEffect(() => {
    if (manual || last) return
    timer.current = window.setTimeout(() => to(i + 1, false), HOLD)
    return () => clearTimeout(timer.current)
  }, [i, manual, last, to])

  const s = SCENES[i]
  return (
    <div className={`in ${s.dark ? 'is-dark' : ''}`} style={{ background: prev, color: s.dark ? '#f2f7e6' : '#1b2614' }}>
      <svg className="in-paint" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <motion.path
          key={i} fill={s.bg} initial={{ d: reduce || i === 0 ? FLOOD[2] : FLOOD[0] }}
          animate={{ d: reduce || i === 0 ? FLOOD[2] : FLOOD }}
          transition={{ duration: 0.62, times: [0, 0.5, 1], ease: 'easeInOut' }}
        />
      </svg>

      <div className="in-top">
        <div className="in-bars" style={{ ['--hold' as string]: `${HOLD}ms` }}>
          {SCENES.map((x, n) => (
            <button
              key={x.title} aria-label={`${n + 1} of ${SCENES.length}: ${x.title}`} aria-current={n === i}
              className={`in-bar ${n < i ? 'is-past' : n === i ? (manual || last || reduce ? 'is-rest' : 'is-now') : ''}`}
              onClick={() => to(n)}
            ><span><i /></span></button>
          ))}
        </div>
        <button className="in-skip" onClick={finish}>Skip</button>
      </div>

      <motion.div
        className="in-stage" drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.12}
        onDragEnd={(_, info) => {
          if (info.offset.x < -50 || info.velocity.x < -400) to(i + 1)
          else if (info.offset.x > 50 || info.velocity.x > 400) to(i - 1)
        }}
        onTap={() => to(i + 1)}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={i} className="in-scene" exit={{ opacity: 0, y: -30, scale: 0.96 }}
            transition={{ duration: 0.24, ease: EASE.out }}
          >
            <motion.div
              className="in-aura"
              initial={{ y: 70, opacity: 0, scale: 0.88 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.16 }}
            >
              <Shappo act={s.act} outfit={s.outfit} className="in-him" />
            </motion.div>
            <motion.h1 className="mega in-title" initial={{ y: 34, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, delay: 0.26, ease: EASE.out }}>{s.title}</motion.h1>
            <motion.p className="in-line" initial={{ y: 22, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, delay: 0.34, ease: EASE.out }}>{s.line}</motion.p>
          </motion.div>
        </AnimatePresence>
      </motion.div>

      <button className="btn btn--wide in-cta" onClick={() => (last ? finish() : to(i + 1))}>
        {last ? (returning ? 'Open Steady' : 'Set up Steady') : 'Next'}
      </button>
    </div>
  )
}
