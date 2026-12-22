import { motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { haptic } from '../../lib/haptics'
import { EASE, SPRING } from '../../lib/motion'
import { Check } from '../Icons'
import { Shappo } from '../Shappo'

type Done = { onSolved: () => void }

/* ---------- 1. Trace: tap the dots in order ---------- */
function Trace({ onSolved }: Done) {
  const nodes = useMemo(() => {
    const pts: { x: number; y: number }[] = []
    let guard = 0
    while (pts.length < 5 && guard++ < 400) {
      const p = { x: 14 + Math.random() * 72, y: 16 + Math.random() * 68 }
      if (pts.every((q) => Math.hypot(q.x - p.x, (q.y - p.y) * 0.78) > 24)) pts.push(p)
    }
    return pts
  }, [])
  const [at, setAt] = useState(0)
  const [wrong, setWrong] = useState(false)

  const tap = (i: number) => {
    if (i !== at) { setWrong(true); haptic('warn'); setTimeout(() => { setWrong(false); setAt(0) }, 420); return }
    haptic('tick')
    const next = at + 1
    setAt(next)
    if (next === nodes.length) { haptic('success'); setTimeout(onSolved, 320) }
  }

  const line = nodes.slice(0, at).map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')

  return (
    <>
      <p className="play-sub">Tap the dots from 1 to {nodes.length}.</p>
      <motion.div className="play-stage" animate={wrong ? { x: [0, -8, 7, -4, 0] } : {}} transition={{ duration: 0.4 }}>
        <svg className="play-line" viewBox="0 0 100 100" preserveAspectRatio="none"><path d={line} vectorEffect="non-scaling-stroke" /></svg>
        {nodes.map((p, i) => (
          <button
            key={i}
            className={`play-node ${i < at ? 'is-hit' : ''} ${i === at ? 'is-next' : ''}`}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            onClick={() => tap(i)}
            aria-label={`Dot ${i + 1}`}
          >
            {i < at ? <Check width={16} height={16} /> : <span className="num">{i + 1}</span>}
          </button>
        ))}
      </motion.div>
    </>
  )
}

/* ---------- 2. Catch: tap the mover three times ---------- */
function Catch({ onSolved, need = 3 }: Done & { need?: number }) {
  const [hits, setHits] = useState(0)
  const [pos, setPos] = useState({ x: 50, y: 50 })

  const move = useCallback(() => {
    setPos((p) => {
      let n = p
      for (let i = 0; i < 12; i++) {
        n = { x: 16 + Math.random() * 68, y: 18 + Math.random() * 64 }
        if (Math.hypot(n.x - p.x, n.y - p.y) > 26) break
      }
      return n
    })
  }, [])

  useEffect(() => {
    const t = setInterval(move, 1150)
    return () => clearInterval(t)
  }, [move])

  const tap = () => {
    haptic('tick')
    const n = hits + 1
    setHits(n)
    if (n >= need) { haptic('success'); setTimeout(onSolved, 280) } else move()
  }

  return (
    <>
      <p className="play-sub">Catch it {need} times.</p>
      <div className="play-stage">
        <motion.button
          className="play-target"
          animate={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          transition={{ type: 'spring', stiffness: 170, damping: 18 }}
          onClick={tap}
          aria-label="Catch"
        >
          <Shappo act="walk" head className="target-him" />
        </motion.button>
      </div>
      <div className="play-score" aria-label={`${hits} of ${need} caught`}>
        {Array.from({ length: need }, (_, i) => <i key={i} className={i < hits ? 'on' : ''} />)}
      </div>
    </>
  )
}

/* ---------- 3. Align: drag into the band ---------- */
function Align({ onSolved }: Done) {
  const wrap = useRef<HTMLDivElement>(null)
  const target = useMemo(() => 24 + Math.random() * 52, [])
  const [x, setX] = useState(0)
  const [held, setHeld] = useState(0)
  const band = 9

  const inBand = Math.abs(x - target) < band / 2

  useEffect(() => {
    if (!inBand) { setHeld(0); return }
    const t = setInterval(() => setHeld((h) => {
      const n = h + 100
      if (n >= 700) { clearInterval(t); haptic('success'); setTimeout(onSolved, 240) }
      return n
    }), 100)
    return () => clearInterval(t)
  }, [inBand, onSolved])

  const drag = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect()
    if (!r) return
    setX(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)))
  }

  return (
    <>
      <p className="play-sub">Slide into the lit band and hold it there.</p>
      <div
        className="slider-wrap" ref={wrap}
        onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag(e.clientX) }}
        onPointerMove={(e) => { if (e.buttons) drag(e.clientX) }}
      >
        <div className="slider-target" style={{ left: `${target - band / 2}%`, width: `${band}%` }} />
        <motion.div
          className="slider-knob"
          style={{ left: `calc(${x}% - 23px)` }}
          animate={{ scale: inBand ? 1.06 : 1 }}
          transition={SPRING.snap}
        />
      </div>
      <div className="play-score" aria-label="Hold progress">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} className={held > i * 100 ? 'on' : ''} />)}
      </div>
    </>
  )
}

const GAMES = [Trace, Catch, Align]

/**
 * Stands between the user and a day that has already closed. It is a pause,
 * not a punishment: a few seconds of attention so back-filling a week of ticks
 * is a decision rather than a reflex.
 */
export function BackfillGate({ dateLabel, habitName, onSolved, onCancel }: {
  dateLabel: string; habitName: string; onSolved: () => void; onCancel: () => void
}) {
  const Game = useMemo(() => GAMES[Math.floor(Math.random() * GAMES.length)], [])
  const [solved, setSolved] = useState(false)

  const finish = () => { setSolved(true); setTimeout(onSolved, 420) }

  return (
    <div className="play">
      <div className="play-head">
        <Shappo act={solved ? 'cheer' : 'think'} className="play-him" />
        <p className="play-title">{solved ? 'Logged.' : 'A day that has already gone'}</p>
        <p className="play-sub">
          {solved
            ? `${habitName} is now ticked for ${dateLabel}.`
            : <>You are ticking <b>{habitName}</b> for <b>{dateLabel}</b>. Take a breath first.</>}
        </p>
      </div>
      {!solved && <Game onSolved={finish} />}
      {!solved && <button className="link-btn" onClick={onCancel}>Leave it as it was</button>}
    </div>
  )
}

/** The once-a-day warm-up. Same toys, lighter mood, no gate. */
export function MorningWarmup({ onDone, name }: { onDone: () => void; name: string }) {
  const [stage, setStage] = useState<'intro' | 'play' | 'done'>('intro')
  const started = useRef(0)
  const [ms, setMs] = useState(0)

  if (stage === 'intro') {
    return (
      <div className="play">
        <div className="play-head">
          <Shappo act="stretch" className="play-him" />
          <p className="play-title">Wake up properly</p>
          <p className="play-sub">Five taps to shake the sleep off{name ? `, ${name}` : ''}. Takes about ten seconds.</p>
        </div>
        <button className="btn btn--accent btn--wide" onClick={() => { started.current = performance.now(); setStage('play') }}>
          Start the warm-up
        </button>
        <button className="link-btn" onClick={onDone}>Skip today</button>
      </div>
    )
  }
  if (stage === 'play') {
    return (
      <div className="play">
        <div className="play-head"><p className="play-title">Catch five</p></div>
        <Catch need={5} onSolved={() => { setMs(performance.now() - started.current); setStage('done') }} />
      </div>
    )
  }
  return (
    <motion.div className="play" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ ease: EASE.out }}>
      <div className="play-head">
        <Shappo act="cheer" className="play-him" />
        <p className="play-title">Awake.</p>
        <p className="play-sub">
          Five in <span className="num">{(ms / 1000).toFixed(1)}s</span>. Now the easy part: go and tick something.
        </p>
      </div>
      <button className="btn btn--accent btn--wide" onClick={onDone}>Open my day</button>
    </motion.div>
  )
}
