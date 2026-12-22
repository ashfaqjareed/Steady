import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DOW_SHORT, keyOf, weekOrder } from '../lib/date'
import { haptic } from '../lib/haptics'
import { HABIT_ICONS, MAX_NAME, uid, type Habit } from '../lib/model'
import { isNative, SITE } from '../lib/native'
import type { ChangePinResult } from '../lib/vault'
import { isWeakPin, PinEntry, TICK_MS, type PinResult } from './Passcode'
import { Glyph, glyphLabel } from './Glyph'
import { RecoveryReveal } from './Recovery'
import { Sheet, toast } from './ui'

const PRESETS: [string, number[]][] = [
  ['Every day', [0, 1, 2, 3, 4, 5, 6]],
  ['Weekdays', [1, 2, 3, 4, 5]],
  ['Weekends', [0, 6]],
]
const same = (a: number[], b: number[]) => [...a].sort().join() === [...b].sort().join()

/* ================= Add / edit a habit ================= */
export function HabitSheet({ open, habit, weekStart, origin, onClose, onSave, onDelete, onArchive }: {
  open: boolean; habit: Habit | null; weekStart: 0 | 1; origin: { x: number; y: number } | null
  onClose: () => void; onSave: (h: Habit) => void; onDelete: (id: string) => void; onArchive: (id: string, v: boolean) => void
}) {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState(HABIT_ICONS[0])
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6])
  const [confirmDel, setConfirmDel] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setName(habit?.name ?? '')
    setIcon(habit?.icon ?? HABIT_ICONS[0])
    setDays(habit?.days ?? [0, 1, 2, 3, 4, 5, 6])
    setConfirmDel(false)
    setError('')
  }, [open, habit])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('Give the habit a name.')
    if (!days.length) return setError('Pick at least one day.')
    haptic('success')
    onSave({
      id: habit?.id ?? uid(),
      name: n.slice(0, MAX_NAME),
      days,
      icon,
      created: habit?.created ?? keyOf(new Date()),
      ...(habit?.archived ? { archived: true as const } : {}),
    })
  }

  return (
    <Sheet open={open} onClose={onClose} title={habit ? 'Edit habit' : 'New habit'} origin={origin}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text" value={name} onChange={(e) => { setName(e.target.value); setError('') }} maxLength={MAX_NAME}
            placeholder="e.g. Walk 8,000 steps" autoComplete="off" enterKeyHint="done" spellCheck={false}
            aria-invalid={!!error && !name.trim()} aria-describedby="habit-err"
          />
          <span className="field-count num" aria-hidden="true">{name.length}/{MAX_NAME}</span>
        </label>

        <fieldset className="field">
          <legend className="field-label">Mark</legend>
          <div className="icon-pick">
            {HABIT_ICONS.map((ic) => (
              <button
                key={ic} type="button" className={`icon-opt ${ic === icon ? 'is-on' : ''}`}
                onClick={() => { haptic('tick'); setIcon(ic) }} aria-pressed={ic === icon} aria-label={glyphLabel(ic)}
              ><Glyph icon={ic} /></button>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend className="field-label">Repeats on</legend>
          <div className="presets">
            {PRESETS.map(([label, set]) => (
              <button
                key={label} type="button" className={`seg ${same(days, set) ? 'is-on' : ''}`}
                onClick={() => { haptic('select'); setDays(set); setError('') }} aria-pressed={same(days, set)}
              >
                
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="days">
            {weekOrder(weekStart).map((d) => (
              <button
                key={d} type="button" className={`day ${days.includes(d) ? 'is-on' : ''}`}
                onClick={() => {
                  haptic('tick'); setError('')
                  setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]))
                }}
                aria-pressed={days.includes(d)} aria-label={DOW_SHORT[d]}
              >{DOW_SHORT[d].slice(0, 2)}</button>
            ))}
          </div>
        </fieldset>

        <p id="habit-err" className="field-error" role="alert">{error}</p>

        <div className="form-actions">
          <button type="submit" className="btn btn--accent btn--wide">{habit ? 'Save changes' : 'Add habit'}</button>
          {habit && (
            <>
              <button type="button" className="btn btn--ghost btn--wide" onClick={() => onArchive(habit.id, !habit.archived)}>
                {habit.archived ? 'Bring it back' : 'Archive and keep the history'}
              </button>
              <button
                type="button" className={`btn btn--danger btn--wide ${confirmDel ? 'is-armed' : ''}`}
                onClick={() => (confirmDel ? onDelete(habit.id) : setConfirmDel(true))}
              >
                {confirmDel ? 'Tap again to delete it and its history' : 'Delete habit'}
              </button>
            </>
          )}
        </div>
      </form>
    </Sheet>
  )
}

/* ================= Change passcode ================= */
export function ChangePinSheet({ open, onClose, onChangePin }: {
  open: boolean; onClose: () => void; onChangePin: (o: string, n: string) => Promise<ChangePinResult>
}) {
  const [step, setStep] = useState<'old' | 'new' | 'again' | 'recovery'>('old')
  const [msg, setMsg] = useState('')
  const [recovery, setRecovery] = useState('')
  const old = useRef(''), next = useRef('')

  useEffect(() => {
    if (!open) return
    setStep('old'); setMsg(''); setRecovery('')
    old.current = ''; next.current = ''
  }, [open])

  const titles = { old: 'Your current passcode', new: 'Choose a new one', again: 'Type the new one again' }

  const onComplete = async (pin: string): Promise<PinResult> => {
    if (step === 'old') { old.current = pin; setStep('new'); setMsg(''); return 'next' }
    if (step === 'new') {
      if (isWeakPin(pin)) { setMsg('Too easy to guess. Try another.'); return 'bad' }
      if (pin === old.current) { setMsg('That is the one you already have.'); return 'bad' }
      next.current = pin; setStep('again'); setMsg(''); return 'next'
    }
    if (pin !== next.current) { setMsg("Those didn't match."); setStep('new'); return 'bad' }
    const r = await onChangePin(old.current, pin)
    if (r.status === 'wrong') { setMsg('Your current passcode was wrong.'); setStep('old'); return 'bad' }
    // The old recovery code sealed the old passcode, so it stopped working the
    // moment this one was written. Show the replacement before closing.
    old.current = ''; next.current = ''
    setRecovery(r.recovery)
    setTimeout(() => setStep('recovery'), TICK_MS)
    return 'ok'
  }

  const title = step === 'recovery' ? 'Your new recovery code' : 'Change passcode'

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {step === 'recovery' ? (
        <RecoveryReveal
          code={recovery}
          cta="Done"
          onDone={() => { toast('Passcode changed.', 'good'); onClose() }}
        />
      ) : (
        <div className="play">
          <p className="play-title">{titles[step]}</p>
          <p className="lock-sub is-warn" aria-live="polite" style={{ minHeight: 20 }}>{msg}</p>
          <PinEntry onComplete={onComplete} compact resetKey={step} />
        </div>
      )}
    </Sheet>
  )
}

/* ================= Put it on a phone ================= */
export function InstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Inside the Android app the page's own address is a private one, so point at the site.
  const url = isNative() ? SITE : location.origin
  const isLocal = !isNative() && /^(localhost|127\.|\[?::1)/.test(location.hostname)

  const svg = useMemo(() => {
    if (!url) return ''
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    const n = qr.getModuleCount()
    let path = ''
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c},${r}h1v1h-1z`
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><path fill="#15171a" d="${path}"/></svg>`
  }, [url])

  const ios = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)

  return (
    <Sheet open={open} onClose={onClose} title="Put Steady on your phone">
      <div className="stack">
        {isLocal ? (
          <p className="sheet-text">
            This is the development copy. Scan the published address instead. A phone will not accept
            the encryption on a plain local address.
          </p>
        ) : (
          <div className="qr-box">
            <div dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="qr-cap">{url.replace(/^https?:\/\//, '')}</p>
          </div>
        )}
        <div className="group">
          <p className="group-label">{ios ? 'On this iPhone' : 'On iPhone'}</p>
          <p className="group-note">Open the link in Safari, tap Share, then Add to Home Screen.</p>
        </div>
        <div className="group">
          <p className="group-label">On Android</p>
          <p className="group-note">Open the link in Chrome, then the menu, then Install app. Or download the Android app below.</p>
        </div>
        {!isNative() && <a className="btn btn--accent btn--wide" href="/download/steady.apk" download>Download for Android</a>}
        <button
          className="btn btn--ghost btn--wide"
          onClick={async () => {
            try {
              if (navigator.share) await navigator.share({ title: 'Steady', url })
              else { await navigator.clipboard.writeText(url); toast('Link copied.', 'good') }
            } catch { /* dismissed */ }
          }}
        >
          Share the link
        </button>
        <p className="group-note">
          Each device keeps its own passcode and its own encrypted habits. Nothing syncs between them yet.
        </p>
      </div>
    </Sheet>
  )
}
