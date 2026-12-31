import { animate, AnimatePresence, motion, useDragControls, useReducedMotion } from 'motion/react'
import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '../lib/haptics'
import { EASE, SPRING } from '../lib/motion'
import { Check, Close } from './Icons'

/* ---------- Counting number ---------- */
export function Num({ value, suffix = '', decimals = 0 }: { value: number; suffix?: string; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const from = useRef(0)
  const reduce = useReducedMotion()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const show = (v: number) => { el.textContent = v.toFixed(decimals) + suffix }
    if (reduce || Math.abs(value - from.current) < 0.005) { show(value); from.current = value; return }
    const c = animate(from.current, value, {
      duration: 0.85, ease: EASE.out,
      onUpdate: (v) => { show(v); from.current = v },
    })
    return () => c.stop()
  }, [value, suffix, decimals, reduce])
  return <span ref={ref} className="num">{from.current.toFixed(decimals)}{suffix}</span>
}

/* ---------- Progress ring ---------- */
export function Ring({ value, size = 130, stroke = 10, children, label }: {
  value: number; size?: number; stroke?: number; children?: ReactNode; label: string
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, value))
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v), opacity: v > 0 ? 1 : 0 }}
          transition={SPRING.settle}
          className="ring-bar"
        />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  )
}

/* ---------- Size observer ---------- */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

/* ---------- Headline that always fits ----------
   Measured, not guessed: it is set at a known size, its real width is read, and it is
   scaled to the space there is. Again when the font arrives and when the space changes. */
export function FitTitle({ children, max = 148 }: { children: string; max?: number }) {
  const box = useRef<HTMLSpanElement>(null)
  const words = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const b = box.current, w = words.current
    if (!b || !w) return
    const fit = () => {
      w.style.fontSize = '100px'
      const wide = w.getBoundingClientRect().width / (b.getBoundingClientRect().width / b.offsetWidth || 1)
      if (wide) w.style.fontSize = `${Math.min(max, Math.floor((b.offsetWidth - 2) / wide * 1000) / 10)}px`
    }
    fit()
    void document.fonts?.ready.then(fit)
    const ro = new ResizeObserver(fit)
    ro.observe(b)
    return () => ro.disconnect()
  }, [children, max])
  return <span ref={box} className="fit"><span ref={words}>{children}</span></span>
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; tone?: 'good' | 'warn' }
let toasts: Toast[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
let nextId = 1

export function toast(text: string, tone?: 'good' | 'warn') {
  const id = nextId++
  toasts = [...toasts, { id, text, tone }].slice(-3)
  emit()
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit() }, 3400)
}

export function Toaster() {
  const list = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => toasts,
    () => toasts,
  )
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {list.map((t) => (
          <motion.div
            key={t.id}
            className={`toast ${t.tone ? `is-${t.tone}` : ''}`}
            initial={{ opacity: 0, y: 16, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={SPRING.glide}
            layout
          >
            {t.tone === 'good' && <Check width={15} height={15} />}
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  )
}

/* ---------- Sheet ----------
   Opens from wherever it was summoned: the scrim lights up at the origin point
   and the panel springs up from it, so the plus button visibly becomes the sheet. */
export type Origin = { x: number; y: number } | null
export function originOf(e: { currentTarget: Element }): Origin {
  const r = e.currentTarget.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

export function Sheet({ open, onClose, title, origin, children, foot, locked = false, className = '' }: {
  open: boolean; onClose: () => void; title: string; origin?: Origin
  children: ReactNode; foot?: ReactNode
  /** A sheet the user must answer: no scrim tap, no swipe, no Escape, no close button. */
  locked?: boolean
  className?: string
}) {
  const panel = useRef<HTMLDivElement>(null)
  const controls = useDragControls()
  const reduce = useReducedMotion()

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); if (!locked) onClose(); return }
      if (e.key !== 'Tab' || !panel.current) return
      const f = [...panel.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]),input:not([disabled]),textarea,select,[tabindex="0"]',
      )].filter((el) => el.offsetParent !== null)
      if (!f.length) return
      const first = f[0], last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey, true)
    const lock = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const t = requestAnimationFrame(() =>
      panel.current?.querySelector<HTMLElement>('input,textarea,button:not(.sheet-x)')?.focus({ preventScroll: true }),
    )
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = lock
      cancelAnimationFrame(t)
      prev?.focus?.()
    }
  }, [open, onClose, locked])

  const glow = origin
    ? { background: `radial-gradient(42vmax 42vmax at ${origin.x}px ${origin.y}px, color-mix(in oklab, var(--accent) 22%, transparent), transparent 70%)` }
    : undefined

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="sheet-root">
          <motion.div
            className="scrim" onClick={locked ? undefined : onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
          />
          {glow && !reduce && (
            <motion.div
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...glow }}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.7, ease: EASE.out }}
            />
          )}
          <motion.div
            ref={panel} className={`sheet ${className}`} role="dialog" aria-modal="true" aria-label={title}
            initial={reduce ? { opacity: 0 } : { y: '14%', opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { y: '12%', opacity: 0, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            drag={locked ? false : 'y'} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.03, bottom: 0.55 }}
            dragListener={false} dragControls={controls}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 650) onClose() }}
          >
            {!locked && (
              <div className="sheet-grip" aria-hidden="true" onPointerDown={(e) => controls.start(e)}><span /></div>
            )}
            <header className={`sheet-head${locked ? ' is-locked' : ''}`}>
              <h2>{title}</h2>
              {!locked && (
                <button className="icon-btn sheet-x" onClick={onClose} aria-label="Close"><Close /></button>
              )}
            </header>
            <div>{children}</div>
            {foot}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/* ---------- Hold to confirm ---------- */
export function HoldButton({ onConfirm, children, ms = 1500 }: { onConfirm: () => void; children: ReactNode; ms?: number }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(0)
  const start = useCallback(() => {
    setHolding(true)
    haptic('warn')
    timer.current = window.setTimeout(() => { setHolding(false); haptic('error'); onConfirm() }, ms)
  }, [ms, onConfirm])
  const stop = useCallback(() => { setHolding(false); clearTimeout(timer.current) }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      className={`hold ${holding ? 'is-holding' : ''}`}
      style={{ ['--hold' as string]: `${ms}ms` }}
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start() } }}
      onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') stop() }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="hold-fill" aria-hidden="true" />
      <span className="hold-text">{holding ? 'Keep holding…' : children}</span>
    </button>
  )
}

/* ---------- Switch ---------- */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} className="switch"
      onClick={() => { haptic('select'); onChange(!checked) }}
    >
      <i />
    </button>
  )
}

/* ---------- Settings row ---------- */
export function Row({ title, sub, value, onClick, danger, children }: {
  title: string; sub?: string; value?: ReactNode; onClick?: () => void; danger?: boolean; children?: ReactNode
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`row ${danger ? 'row--danger' : ''}`} {...(onClick ? { onClick, type: 'button' as const } : {})}>
      <span className="row-main">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub">{sub}</span>}
      </span>
      {children ?? (value != null && <span className="row-value">{value}</span>)}
    </Tag>
  )
}

/* ---------- Segmented control ---------- */
export function Segment<T extends string | number>({ value, options, onChange, name }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; name: string
}) {
  return (
    <div className="segment" role="group" aria-label={name} style={{ ['--n' as string]: options.length, ['--at' as string]: Math.max(0, options.findIndex((o) => o.v === value)) }}>
      {/* Placed by index in plain CSS. Measuring its old and new boxes instead lets
          a page that scrolls mid-animation throw it out of its own track. */}
      <span className="seg-blob" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={String(o.v)} type="button" className={`seg ${o.v === value ? 'is-on' : ''}`}
          aria-pressed={o.v === value}
          onClick={() => { haptic('select'); onChange(o.v) }}
        >
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}
