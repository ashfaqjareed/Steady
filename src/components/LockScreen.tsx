import { motion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import * as bio from '../lib/biometric'
import { fmt } from '../lib/date'
import type { Data } from '../lib/model'
import { EASE } from '../lib/motion'
import { useNow } from '../lib/useNow'
import {
  clearGuard, hasRecovery, readGuard, recordFail, unlockVault, unlockWithRecovery,
  vaultPinLength, wipeVault, type Session,
} from '../lib/vault'
import { PinEntry, TICK_MS } from './Passcode'
import { RecoveryEntry } from './Recovery'
import { dress, Shappo } from './Shappo'
import { HoldButton, Sheet } from './ui'

type Props = {
  onUnlocked: (s: Session, d: Data) => void
  onErased: () => void
}

export function LockScreen({ onUnlocked, onErased }: Props) {
  const now = useNow()
  const [hint, setHint] = useState<string | null>(null)
  const [until, setUntil] = useState(() => readGuard().until)
  const [opened, setOpened] = useState(false)
  const [left, setLeft] = useState(0)
  const [forgot, setForgot] = useState(false)
  const [useRecovery, setUseRecovery] = useState(false)
  const [canBio, setCanBio] = useState(false)
  const [bioResult, setBioResult] = useState<'ok' | null>(null)
  // An existing vault decides its own passcode length — a 4-digit vault made by
  // an older build keeps working until its owner changes the code.
  const pinLen = vaultPinLength()

  useEffect(() => {
    if (!bio.isEnrolled()) return
    bio.isSupported().then(setCanBio)
  }, [])

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)))
    tick()
    if (until <= Date.now()) return
    const t = setInterval(tick, 500)
    return () => clearInterval(t)
  }, [until])

  const locked = left > 0

  const finish = useCallback((session: Session, data: Data) => {
    setTimeout(() => onUnlocked(session, data), TICK_MS)
  }, [onUnlocked])

  const tryPin = useCallback(async (pin: string): Promise<'ok' | 'bad'> => {
    if (readGuard().until > Date.now()) return 'bad'
    const res = await unlockVault(pin)
    if (!res) {
      const g = recordFail()
      setUntil(g.until)
      const tries = 5 - g.fails
      setHint(tries > 0 ? `Wrong passcode. ${tries} ${tries === 1 ? 'try' : 'tries'} left before a wait.` : 'Wrong passcode.')
      return 'bad'
    }
    clearGuard()
    setHint(null)
    setOpened(true)
    finish(res.session, res.data)
    return 'ok'
  }, [finish])

  /** The recovery code opens the same data key the passcode does, so this is a real unlock. */
  const onRecovery = useCallback(async (code: string): Promise<'ok' | 'bad'> => {
    const res = await unlockWithRecovery(code)
    if (!res) return 'bad'
    clearGuard()
    setForgot(false)
    setUseRecovery(false)
    onUnlocked(res.session, res.data)
    return 'ok'
  }, [onUnlocked])

  const onBiometric = useCallback(async () => {
    const pin = await bio.unlock()
    if (!pin) { setHint('Could not verify. Use your passcode.'); return }
    const res = await unlockVault(pin)
    if (!res) { bio.forget(); setCanBio(false); setHint('Saved unlock no longer matches. Use your passcode.'); return }
    clearGuard()
    setBioResult('ok')
    finish(res.session, res.data)
  }, [finish])

  const sub = locked
    ? `Too many tries. Wait ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
    : hint ?? 'Shappo is not looking.'

  return (
    <div className="lock">
      <div className="lock-top">
        <motion.p className="mega clock" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE.out }}>
          {fmt.time(now)}{fmt.meridiem(now) && <span className="clock-mer">{fmt.meridiem(now)}</span>}
        </motion.p>
        <p className="clock-date">{fmt.long(now)}</p>
        <Shappo
          act={bioResult === 'ok' || opened ? 'cheer' : hint || locked ? 'sad' : 'hide'}
          outfit={dress('auto', now)} className="lock-him"
        />
      </div>

      <div className="lock-deck deck">
        <h1 className="lock-title">Enter your passcode</h1>
        <p className={`lock-sub ${hint || locked ? 'is-warn' : ''}`} aria-live="polite">{sub}</p>
        <PinEntry
          onComplete={tryPin}
          length={pinLen}
          disabled={locked}
          verified={bioResult === 'ok'}
          onBiometric={canBio && !locked ? onBiometric : undefined}
        />
        <button className="link-btn lock-foot" onClick={() => setForgot(true)}>Forgot passcode?</button>
      </div>

      <Sheet open={forgot} onClose={() => { setForgot(false); setUseRecovery(false) }} title="Forgot your passcode">
        <p className="sheet-text">
          Your habits are encrypted with your passcode, and the passcode itself is never stored.
          Without it nobody can read them, and that includes us.
        </p>

        {useRecovery && hasRecovery() ? (
          <RecoveryEntry onSubmit={onRecovery} />
        ) : (
          <div className="stack">
            {hasRecovery() && (
              <button className="btn btn--accent btn--wide" onClick={() => setUseRecovery(true)}>
                I have my recovery code
              </button>
            )}
            <p className="sheet-text" style={{ marginBottom: 0 }}>
              {hasRecovery()
                ? 'No code either? The only way back in is to erase this device and start again.'
                : 'This vault was made before recovery codes existed, so there is no code to fall back on. The only way back in is to erase this device and start again.'}
            </p>
            <HoldButton onConfirm={() => { wipeVault(); bio.forget(); setForgot(false); onErased() }}>
              Hold to erase and start over
            </HoldButton>
          </div>
        )}
      </Sheet>

    </div>
  )
}
