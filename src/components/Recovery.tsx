import { motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { saveText } from '../lib/native'
import { EASE, rise } from '../lib/motion'
import { haptic } from '../lib/haptics'
import { canonicalRecovery, isRecoveryShaped } from '../lib/vault'
import { Check, Copy, Download, Shield } from './Icons'
import { toast } from './ui'

/* ============================================================
   The recovery code is the second key to the vault. It is shown
   exactly once, at the moment it is minted, because the only copy
   that can open anything is derived from it — we keep a one-way
   seal, never the code. Everything here is built around that: the
   code is big, selectable, copyable and downloadable, and the user
   has to tick a box saying they have it before they can move on.
   ============================================================ */

const groupsOf = (code: string) => code.split('-')

/** Shows a freshly minted recovery code and makes the user confirm they kept it. */
export function RecoveryReveal({ code, onDone, cta = 'I have saved it' }: {
  code: string
  onDone: () => void
  cta?: string
}) {
  const [kept, setKept] = useState(false)
  const [copied, setCopied] = useState(false)

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      haptic('success')
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast('Could not reach the clipboard. Write it down instead.', 'warn')
    }
  }, [code])

  // A plain text file, built in the page — nothing is uploaded anywhere.
  const save = useCallback(() => {
    const body = [
      'Steady recovery code',
      '',
      code,
      '',
      'This is the only way back into your habits if you forget your passcode.',
      'Keep it somewhere private. Anyone who has it can open your data.',
      `Created ${new Date().toLocaleString()}`,
      '',
    ].join('\n')
    void saveText('steady-recovery-code.txt', body, 'text/plain').then((ok) => ok && haptic('success'))
  }, [code])

  return (
    <div className="stack">
      <motion.div className="rec-badge" {...rise(0)}>
        <Shield width={18} height={18} />
        <span>Write this down</span>
      </motion.div>

      <motion.p className="sheet-text" {...rise(1)}>
        Your passcode is never stored, so it cannot be looked up or reset. This code is the only
        other key to your habits. Keep it somewhere private. <strong>Anyone who has it can open
        your data.</strong>
      </motion.p>

      <motion.div className="rec-code" {...rise(2)}>
        {groupsOf(code).map((g, i) => (
          <motion.span
            key={i}
            className="rec-group"
            initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ delay: 0.12 + i * 0.05, duration: 0.42, ease: EASE.out }}
          >
            {g}
          </motion.span>
        ))}
      </motion.div>

      <motion.div className="rec-actions" {...rise(3)}>
        <button className="btn btn--ghost" onClick={copy}>
          {copied ? <Check width={16} height={16} /> : <Copy width={16} height={16} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button className="btn btn--ghost" onClick={save}>
          <Download width={16} height={16} />
          Save as file
        </button>
      </motion.div>

      <motion.label className="rec-keep" {...rise(4)}>
        <input
          type="checkbox"
          checked={kept}
          onChange={(e) => { setKept(e.target.checked); haptic('tick') }}
        />
        <span>I have written it down or saved it somewhere safe.</span>
      </motion.label>

      <motion.div {...rise(5)}>
        <button className="btn btn--accent btn--wide" disabled={!kept} onClick={onDone}>{cta}</button>
      </motion.div>

      <motion.p className="rec-beta" {...rise(6)}>
        <strong>Recovery is in beta.</strong> It works on this device and on any device you type the
        code into, but it cannot bring back data that was never synced, and losing both the passcode
        and the code means the habits are gone for good. There is no email reset and no back door.
      </motion.p>
    </div>
  )
}

/* ================= Typing a recovery code back in ================= */

/** Formats as the user types: uppercase, grouped in fours, 24 characters. */
const shape = (raw: string) => {
  const clean = canonicalRecovery(raw).slice(0, 24)
  return clean.replace(/(.{4})(?=.)/g, '$1-')
}

export function RecoveryEntry({ onSubmit, busy }: {
  onSubmit: (code: string) => Promise<'ok' | 'bad'>
  busy?: boolean
}) {
  const [value, setValue] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => { ref.current?.focus() }, [])

  const ready = isRecoveryShaped(value) && !working && !busy

  const go = useCallback(async () => {
    if (!ready) return
    setWorking(true)
    setErr(null)
    const r = await onSubmit(value)
    setWorking(false)
    if (r === 'bad') {
      setErr('That code does not open this vault. Check for a mistyped character.')
      haptic('error')
    }
  }, [ready, onSubmit, value])

  return (
    <div className="stack">
      <p className="sheet-text">
        Type the recovery code you saved when you set Steady up. Letters and numbers only. The
        dashes fill themselves in.
      </p>
      <div className="field">
        <label className="field-label" htmlFor="rec-input">Recovery code</label>
        <input
          id="rec-input"
          ref={ref}
          className="code-input"
          value={value}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          onChange={(e) => { setValue(shape(e.target.value)); setErr(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') void go() }}
          aria-invalid={!!err}
        />
        <p className="field-error" aria-live="polite">{err}</p>
      </div>
      <button className="btn btn--accent btn--wide" disabled={!ready} onClick={() => void go()}>
        {working ? 'Checking…' : 'Unlock with this code'}
      </button>
    </div>
  )
}
