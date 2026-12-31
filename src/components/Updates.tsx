import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { haptic } from '../lib/haptics'
import type { Data } from '../lib/model'
import { EASE, SPRING } from '../lib/motion'
import {
  allowInstalls, heardPutBack, install, leaveUpdate, update, useUpdates, type Notice,
} from '../lib/updates'
import { SaveFileSheet } from './DataFile'
import { dress, Shappo } from './Shappo'
import { toast } from './ui'

/** One small line with one button. Sits above the tabs, and on the lock screen. */
export function UpdateBar({ inline = false }: { inline?: boolean }) {
  const { offer, step } = useUpdates()
  return (
    <AnimatePresence>
      {offer && !step && (
        <motion.div
          className={`up-bar ${inline ? 'is-inline' : ''}`} role="status"
          initial={{ opacity: 0, y: inline ? -10 : 18, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10 }} transition={SPRING.glide}
        >
          <span>Steady {offer.version} is ready</span>
          <button onClick={() => { haptic('tap'); void update() }}>Update</button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** The number on screen follows the real one, but never jumps. */
function useSmooth(target: number) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let id = 0, at = 0, now = v
    const go = (t: number) => {
      const dt = at ? Math.min(60, t - at) : 16
      at = t
      now = Math.min(target, now + dt / 2100)
      setV(now)
      if (now < target) id = requestAnimationFrame(go)
    }
    id = requestAnimationFrame(go)
    return () => cancelAnimationFrame(id)
  }, [target]) // eslint-disable-line react-hooks/exhaustive-deps
  return v
}

/** He waters it while it arrives. The plant is the progress. */
export function UpdateScreen() {
  const { step, done, offer, putBack } = useUpdates()
  useEffect(() => {
    if (!putBack) return
    toast('The new version would not start, so the last one is back.', 'warn')
    heardPutBack()
  }, [putBack])
  return <AnimatePresence>{step && offer && <Growing key="up" step={step} done={done} version={offer.version} />}</AnimatePresence>
}

function Growing({ step, done, version }: { step: NonNullable<ReturnType<typeof useUpdates>['step']>; done: number; version: string }) {
  const v = useSmooth(step === 'get' ? Math.max(done, 0.08) : step === 'failed' ? 0 : 1)
  const pct = Math.round(v * 100)
  const now = new Date()
  const says = {
    get: { big: `${pct}%`, line: pct < 97 ? `Fetching Steady ${version}` : 'Checking it is really ours' },
    starting: { big: 'Ready', line: 'One moment. Your habits stay where they are.' },
    permit: { big: 'One OK', line: 'Android wants to know that Steady may install its own updates. Turn it on, then come back.' },
    confirm: { big: 'Tap Update', line: 'Android asks you once more. Then tap Open. Your habits stay where they are.' },
    failed: { big: 'Not yet', line: 'The update did not come through. Nothing was changed. Check your internet and try again.' },
  }[step]
  return (
    <motion.div
      className="up" role="dialog" aria-modal="true" aria-label={`Updating to Steady ${version}`}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
    >
      <div className="up-rise" style={{ transform: `scaleY(${step === 'starting' ? 1 : 0.24 + v * 0.3})` }} aria-hidden="true" />
      <div className="up-in">
        <Shappo act={step === 'failed' ? 'sad' : 'grow'} level={step === 'failed' ? undefined : v} outfit={dress('auto', now)} className="up-him" />
        <h1 className="mega up-big num">{says.big}</h1>
        <p className="up-line" aria-live="polite">{says.line}</p>
      </div>
      <div className="up-act">
        {step === 'permit' && <button className="btn btn--wide" onClick={allowInstalls}>Open that setting</button>}
        {step === 'confirm' && <button className="btn btn--wide" onClick={() => void install()}>Ask me again</button>}
        {step === 'failed' && <button className="btn btn--wide" onClick={() => void update()}>Try again</button>}
        {(step === 'permit' || step === 'confirm' || step === 'failed') && <button className="link-btn" onClick={leaveUpdate}>Later</button>}
      </div>
    </motion.div>
  )
}

/** After an update: him, pleased, and one line about it. */
export function UpdatedScreen({ version, news, onDone }: { version: string; news: string; onDone: () => void }) {
  const reduce = useReducedMotion()
  useEffect(() => haptic('success'), [])
  const rise = (delay: number) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 40 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay, ease: EASE.out },
  })
  return (
    <motion.div className="up is-new" role="dialog" aria-modal="true" aria-label="Steady was updated" exit={{ opacity: 0, y: -30 }} transition={{ duration: 0.3 }}>
      {!reduce && <Leaves />}
      <div className="up-in">
        <motion.p className="up-bubble" {...rise(0.75)}>You have the latest Steady.</motion.p>
        <motion.div initial={reduce ? { opacity: 0 } : { y: 220, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 210, damping: 15, delay: 0.1 }}>
          <Shappo act="cheer" outfit={dress('auto', new Date())} className="up-him" />
        </motion.div>
        <motion.h1 className="mega up-big" {...rise(0.35)}>All new</motion.h1>
        <motion.p className="up-line" {...rise(0.45)}>{news ? `${version}: ${news}` : `Version ${version}`}</motion.p>
      </div>
      <motion.div className="up-act" {...rise(0.6)}><button className="btn btn--wide" onClick={() => { haptic('tap'); onDone() }}>Carry on</button></motion.div>
    </motion.div>
  )
}

/** A handful of his own leaves, thrown once. */
function Leaves() {
  return (
    <div className="up-leaves" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => {
        const a = (i / 18) * Math.PI * 2, far = 130 + (i % 4) * 46
        return (
          <motion.i
            key={i} style={{ background: ['#3f8638', '#5fae4c', '#ff7d5c', '#ffffff'][i % 4] }}
            initial={{ x: 0, y: 0, rotate: 0, scale: 0 }}
            animate={{ x: Math.cos(a) * far, y: [0, Math.sin(a) * far - 60, Math.sin(a) * far + 180], rotate: 200 + i * 40, scale: [0, 1, 0.7], opacity: [1, 1, 0] }}
            transition={{ duration: 1.7, delay: 0.28 + (i % 3) * 0.05, ease: 'easeOut' }}
          />
        )
      })}
    </div>
  )
}

/** Something is being worked on. It says so and gets out of the way: the habits are on this device. */
export function MaintenanceScreen({ notice, onPass }: { notice: Notice; onPass: () => void }) {
  return (
    <motion.div className="up is-fix" role="dialog" aria-modal="true" aria-label={notice.title} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -24 }} transition={{ duration: 0.3 }}>
      <div className="up-tape" aria-hidden="true" />
      <div className="up-in">
        <Shappo act="fix" className="up-him" />
        <h1 className="mega up-big">{notice.title}</h1>
        <p className="up-line">{notice.text}</p>
        <UpdateBar inline />
      </div>
      <div className="up-act">
        <button className="btn btn--wide" onClick={onPass}>Open Steady anyway</button>
        <p className="up-note">Your habits are on this device, so they still work.</p>
      </div>
    </motion.div>
  )
}

/** Steady has a new address or is in a store. Take the file, go there, open it. */
export function MovedScreen({ notice, to, data, onPass }: { notice: Notice; to: string; data: Data; onPass: () => void }) {
  const [saving, setSaving] = useState(false)
  return (
    <motion.div className="up is-move" role="dialog" aria-modal="true" aria-label={notice.title} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -24 }} transition={{ duration: 0.3 }}>
      <div className="up-in">
        <Shappo act="move" outfit={dress('auto', new Date())} className="up-him" />
        <h1 className="mega up-big">{notice.title}</h1>
        <p className="up-line">{notice.text}</p>
        <ol className="up-steps">
          <li>Save your data file.</li>
          <li>Open the new Steady.</li>
          <li>There, choose "I already use Steady" and pick the file.</li>
        </ol>
      </div>
      <div className="up-act">
        <button className="btn btn--wide" onClick={() => setSaving(true)}>Save my data file</button>
        <a className="btn btn--wide up-second" href={to} target="_blank" rel="noopener noreferrer">Open the new Steady</a>
        <button className="link-btn" onClick={onPass}>Later</button>
      </div>
      <SaveFileSheet open={saving} onClose={() => setSaving(false)} data={data} />
    </motion.div>
  )
}
