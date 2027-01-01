import { useEffect, useRef, useState } from 'react'
import { haptic } from '../lib/haptics'
import { playChime, playTick } from '../lib/sound'

const ITEM_H = 44
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)
const PERIODS = ['AM', 'PM'] as const

function parse24(value: string | null) {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return { h12: 8, min: 0, period: 'AM' as 'AM' | 'PM' }
  const [hh, mm] = value.split(':').map(Number)
  const period: 'AM' | 'PM' = hh >= 12 ? 'PM' : 'AM'
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return { h12, min: mm, period }
}

function to24(h12: number, min: number, period: 'AM' | 'PM') {
  let h = h12 % 12
  if (period === 'PM') h += 12
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

function WheelCol<T extends string | number>({ items, value, onChange, format, label }: {
  items: readonly T[]; value: T; onChange: (v: T) => void; format?: (v: T) => string; label: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const lastIdx = useRef(items.indexOf(value))
  const lockScroll = useRef(false)

  useEffect(() => {
    const idx = items.indexOf(value)
    if (idx < 0 || !ref.current) return
    lastIdx.current = idx
    lockScroll.current = true
    ref.current.scrollTo({ top: idx * ITEM_H, behavior: 'auto' })
    const t = setTimeout(() => { lockScroll.current = false }, 60)
    return () => clearTimeout(t)
  }, [value, items])

  const onScroll = () => {
    if (!ref.current || lockScroll.current) return
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(ref.current.scrollTop / ITEM_H)))
    if (idx !== lastIdx.current) {
      lastIdx.current = idx
      haptic('tick')
      playTick(880 + (idx % 4) * 45)
      onChange(items[idx])
    }
  }

  return (
    <div
      ref={ref}
      className="tw-col"
      role="listbox"
      aria-label={label}
      onScroll={onScroll}
    >
      <div className="tw-pad" aria-hidden="true" />
      {items.map((item, idx) => {
        const active = item === value
        return (
          <button
            key={String(item)}
            type="button"
            role="option"
            aria-selected={active}
            className={`tw-item num ${active ? 'is-on' : ''}`}
            onClick={() => {
              haptic('tick')
              playTick(960)
              onChange(item)
              ref.current?.scrollTo({ top: idx * ITEM_H, behavior: 'smooth' })
            }}
          >
            {format ? format(item) : String(item)}
          </button>
        )
      })}
      <div className="tw-pad" aria-hidden="true" />
    </div>
  )
}

/**
 * Custom scroll-wheel time picker. Scrolls only inside itself (overscroll-behavior: contain),
 * plays tactile ticks as values pass the center band, and formats to 24h "HH:MM".
 */
export function TimeWheel({ value, onChange, onDone, onClear, label = 'Pick time' }: {
  value: string | null
  onChange: (next: string) => void
  onDone?: () => void
  onClear?: () => void
  label?: string
}) {
  const parsed = parse24(value)
  const [h12, setH12] = useState(parsed.h12)
  const [min, setMin] = useState(parsed.min)
  const [period, setPeriod] = useState<'AM' | 'PM'>(parsed.period)

  useEffect(() => {
    const p = parse24(value)
    setH12(p.h12); setMin(p.min); setPeriod(p.period)
  }, [value])

  const commit = (nh: number, nm: number, np: 'AM' | 'PM') => {
    setH12(nh); setMin(nm); setPeriod(np)
    onChange(to24(nh, nm, np))
  }

  return (
    <div className="tw" role="group" aria-label={label}>
      <div className="tw-drum">
        <div className="tw-band" aria-hidden="true" />
        <WheelCol label="Hour" items={HOURS} value={h12} onChange={(v) => commit(v, min, period)} format={(v) => String(v).padStart(2, '0')} />
        <span className="tw-sep num" aria-hidden="true">:</span>
        <WheelCol label="Minute" items={MINUTES} value={min} onChange={(v) => commit(h12, v, period)} format={(v) => String(v).padStart(2, '0')} />
        <WheelCol label="AM or PM" items={PERIODS} value={period} onChange={(v) => commit(h12, min, v)} />
      </div>
      {(onDone || onClear) && (
        <div className="tw-actions">
          {onClear && (
            <button type="button" className="btn btn--ghost" onClick={() => { haptic('tap'); onClear() }}>
              Turn off
            </button>
          )}
          {onDone && (
            <button type="button" className="btn btn--accent" onClick={() => { haptic('success'); playChime(); onDone() }}>
              Set {String(h12).padStart(2, '0')}:{String(min).padStart(2, '0')} {period}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
