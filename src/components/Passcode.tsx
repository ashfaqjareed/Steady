import { AnimatePresence, motion, useAnimationControls } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { haptic } from '../lib/haptics'
import { EASE, SPRING } from '../lib/motion'
import { Backspace, Finger } from './Icons'

export type PinResult = 'ok' | 'bad' | 'next'
export const PIN_LEN = 6
/** Time the success animation needs before the screen behind it should change. */
export const TICK_MS = 1100

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'] as const

const WEAK_SETS = [
  '000000', '111111', '123456', '654321', '121212', '112233', '123123',
  '696969', '101010', '258258', '147258', '159753', '000111', '123321',
  '1234', '4321', '1212', '2121', '6969', '1004', '2000', '2580', '0852', '1313',
]

/** Rejects the codes attackers try first: repeats, runs, and the common list. */
export function isWeakPin(p: string) {
  if (new Set(p).size === 1) return true
  const d = [...p].map(Number)
  const step = d[1] - d[0]
  if (Math.abs(step) === 1 && d.every((n, i) => i === 0 || n - d[i - 1] === step)) return true
  // A date read as DDMMYY or a year repeated is guessable from a birthday.
  if (/^(19|20)\d{2}(19|20)\d{2}$/.test(p)) return true
  if (new Set(p).size === 2 && p.length >= 6) return true
  return WEAK_SETS.includes(p)
}

/**
 * Six dots and a keypad. The parent decides what a full code means; this owns
 * only the digits and the feel: a ripple under each key, a shake on a wrong code,
 * and on success the dots gather into a disc with a tick on it before handing over.
 */
export function PinEntry({ onComplete, disabled, compact, resetKey, onBiometric, verified, length = PIN_LEN }: {
  onComplete: (pin: string) => Promise<PinResult>
  disabled?: boolean
  compact?: boolean
  resetKey?: string | number
  onBiometric?: () => void
  /** Unlocked another way (a fingerprint): play the same tick. */
  verified?: boolean
  /** Existing vaults made with a four-digit code keep unlocking at their own length. */
  length?: number
}) {
  const len = length
  const [value, setValue] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'bad' | 'ok'>('idle')
  const [flash, setFlash] = useState<string | null>(null)
  const shake = useAnimationControls()
  const busy = useRef(false)
  const valueRef = useRef('')
  const flashT = useRef(0)

  useEffect(() => { valueRef.current = ''; setValue(''); setState('idle'); busy.current = false }, [resetKey])
  useEffect(() => () => clearTimeout(flashT.current), [])

  const submit = useCallback(async (pin: string) => {
    setState('busy')
    const res = await onComplete(pin)
    if (res === 'ok') { setState('ok'); haptic('success'); return }
    if (res === 'bad') {
      setState('bad')
      haptic('error')
      shake.start({ x: [0, -15, 13, -9, 6, -2, 0], transition: { duration: 0.46, ease: 'easeOut' } })
      // Never await the animation: it pauses in a background tab and would hang the form.
      await new Promise((r) => setTimeout(r, 460))
    }
    valueRef.current = ''
    setValue('')
    setState('idle')
    busy.current = false
  }, [onComplete, shake])

  const press = useCallback((k: string) => {
    if (disabled || busy.current) return
    setFlash(k + Math.random())
    clearTimeout(flashT.current)
    flashT.current = window.setTimeout(() => setFlash(null), 430)
    if (k === 'del') {
      if (!valueRef.current) return
      haptic('tick')
      valueRef.current = valueRef.current.slice(0, -1)
      setValue(valueRef.current)
      return
    }
    if (valueRef.current.length >= len) return
    haptic('tap')
    const next = valueRef.current + k
    valueRef.current = next
    setValue(next)
    if (next.length === len) { busy.current = true; setTimeout(() => submit(next), 110) }
  }, [disabled, submit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key) }
      else if (e.key === 'Backspace') { e.preventDefault(); press('del') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  const gap = compact ? 32 : 35
  const ok = state === 'ok' || !!verified

  return (
    <div className={`pin ${compact ? 'pin--compact' : ''}`}>
      <div className="pin-stage">
        <AnimatePresence>
          {!ok && (
            <motion.div
              className={`dots dots--${state}`} animate={shake} exit={{ opacity: 0 }}
              role="status" aria-live="polite"
              aria-label={`${value.length} of ${len} digits entered`}
            >
              {Array.from({ length: len }, (_, i) => {
                const filled = i < value.length
                return (
                  <motion.span
                    key={i}
                    className={`dot ${filled ? 'is-on' : ''}`}
                    animate={
                      state === 'busy'
                        ? { scale: [1, 0.7, 1], opacity: 1 }
                        : { scale: filled ? 1 : 0.84, opacity: 1 }
                    }
                    transition={
                      state === 'busy'
                        ? { duration: 0.85, repeat: Infinity, delay: i * 0.1, ease: 'easeInOut' }
                        : SPRING.snap
                    }
                  />
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Success: the dots run together, become the disc, and the check is drawn on it. */}
        <AnimatePresence>
          {ok && (
            <motion.div className="tick-stage" exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              {Array.from({ length: len }, (_, i) => (
                <motion.span
                  key={i}
                  className="tick-dot"
                  initial={{ x: (i - (len - 1) / 2) * gap, scale: 1, opacity: 1 }}
                  animate={{ x: 0, scale: 0.3, opacity: 0 }}
                  transition={{ duration: 0.24, ease: EASE.inOut }}
                />
              ))}
              <svg viewBox="0 0 64 64" className="tick-svg" aria-hidden="true">
                <motion.circle
                  className="tick-pulse" cx="32" cy="32" r="28"
                  initial={{ r: 28, opacity: 0 }} animate={{ r: 46, opacity: [0, 0.7, 0] }}
                  transition={{ duration: 0.55, delay: 0.42, ease: EASE.out }}
                />
                {/* The radius grows, not a scale: a scaled SVG node picks its own
                    origin per browser, and this mark has to sit dead centre. */}
                <motion.circle
                  className="tick-disc" cx="32" cy="32"
                  initial={{ r: 6 }} animate={{ r: 28 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22, delay: 0.16 }}
                />
                <motion.path
                  className="tick-check" d="M20.5 32.8l7.700 7.700L43.500 24.500"
                  initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ pathLength: { duration: 0.28, delay: 0.38, ease: EASE.out }, opacity: { duration: 0.01, delay: 0.38 } }}
                />
              </svg>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="keypad" role="group" aria-label="Passcode keypad">
        {KEYS.map((k) => {
          if (k === 'bio') {
            return onBiometric ? (
              <motion.button
                key="bio" type="button" className="key key--bio"
                onClick={() => { haptic('tap'); onBiometric() }}
                disabled={disabled || ok}
                aria-label="Unlock with fingerprint or face"
                whileTap={{ scale: 0.88 }} transition={SPRING.snap}
              >
                <Finger width={26} height={26} />
              </motion.button>
            ) : <span key="bio" aria-hidden="true" />
          }
          return (
            <motion.button
              key={k} type="button"
              className={`key ${k === 'del' ? 'key--del' : ''} ${flash?.startsWith(k) ? 'is-flash' : ''}`}
              onClick={() => press(k)}
              disabled={disabled || ok || (k === 'del' && !value.length)}
              aria-label={k === 'del' ? 'Delete last digit' : k}
              whileTap={{ scale: 0.9 }}
              transition={SPRING.snap}
            >
              <span className="key-ripple" aria-hidden="true" />
              <span className="key-ink">{k === 'del' ? <Backspace width={24} height={24} /> : k}</span>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}
