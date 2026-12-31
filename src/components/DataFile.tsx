import { useRef, useState, type ReactNode } from 'react'
import { lockFile, MAX_FILE, MIN_PASSWORD, readFile, unlockFile, type Opened } from '../lib/datafile'
import { keyOf } from '../lib/date'
import type { Data } from '../lib/model'
import { saveText } from '../lib/native'
import { Sheet, toast } from './ui'

/** Saves everything to one file the person can carry to another phone, address or store. */
export function SaveFileSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: Data }) {
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const short = pass.length < MIN_PASSWORD
  const hint = !pass ? `At least ${MIN_PASSWORD} letters or numbers. Three odd words work well.`
    : short ? `${MIN_PASSWORD - pass.length} more to go.`
      : again && again !== pass ? 'The two are not the same yet.' : 'Write it down. Nobody can open the file without it.'
  const close = () => { setPass(''); setAgain(''); onClose() }

  const save = async (locked: boolean) => {
    setBusy(true)
    try {
      const text = locked ? await lockFile(data, pass) : JSON.stringify(data)
      const ok = await saveText(`steady-data-${keyOf(new Date())}.json`, text, 'application/json')
      if (!ok) return
      close()
      toast(locked ? 'Saved. Keep the file and its password.' : 'Saved without a lock. Keep it private.', locked ? 'good' : 'warn')
    } catch {
      toast('Could not save that file. Try again.', 'warn')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={close} title="Save my data file">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!short && pass === again) void save(true) }}>
        <p className="sheet-text" style={{ margin: 0 }}>
          One file with every habit, tick and setting. Open it in Steady on a new phone, or at a new address, and carry on.
        </p>
        <div className="field">
          <label className="field-label" htmlFor="df-pass">A password for the file</label>
          <input id="df-pass" type="password" value={pass} maxLength={128} autoComplete="new-password" onChange={(e) => setPass(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="df-again">The same password again</label>
          <input id="df-again" type="password" value={again} maxLength={128} autoComplete="new-password" onChange={(e) => setAgain(e.target.value)} />
        </div>
        <p className="group-note" aria-live="polite">{hint}</p>
        <button className="btn btn--accent btn--wide" disabled={busy || short || pass !== again}>{busy ? 'Locking it…' : 'Save locked file'}</button>
        <button type="button" className="link-btn" disabled={busy} onClick={() => void save(false)}>Save it without a lock</button>
      </form>
    </Sheet>
  )
}

/** Opens a data file and hands over what is inside. `children` is given the function that asks for the file. */
export function OpenFile({ onData, children }: { onData: (d: Data) => void; children: (ask: () => void) => ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<Extract<Opened, { kind: 'locked' }>['file'] | null>(null)
  const [pass, setPass] = useState('')
  const [state, setState] = useState<'' | 'busy' | 'wrong'>('')
  const done = () => { setFile(null); setPass(''); setState('') }

  const pick = async (f?: File) => {
    if (input.current) input.current.value = ''
    if (!f) return
    if (f.size > MAX_FILE) { toast('That file is too large to be from Steady.', 'warn'); return }
    const got = readFile(await f.text())
    if (got.kind === 'bad') toast(got.why, 'warn')
    else if (got.kind === 'locked') setFile(got.file)
    else onData(got.data)
  }

  return (
    <>
      {children(() => input.current?.click())}
      <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      <Sheet open={!!file} onClose={done} title="Open my data file">
        <form className="stack" onSubmit={async (e) => {
          e.preventDefault()
          if (!file) return
          setState('busy')
          const data = await unlockFile(file, pass)
          if (!data) { setState('wrong'); return }
          done()
          onData(data)
        }}>
          <div className="field">
            <label className="field-label" htmlFor="df-open">The password you gave this file</label>
            <input id="df-open" type="password" value={pass} maxLength={128} autoComplete="off" onChange={(e) => { setPass(e.target.value); setState('') }} />
          </div>
          <p className="group-note" aria-live="polite">{state === 'wrong' ? 'That password does not open it. Check capitals and spaces.' : 'It is not your passcode. It is the longer one from when you saved the file.'}</p>
          <button className="btn btn--accent btn--wide" disabled={!pass || state === 'busy'}>{state === 'busy' ? 'Opening it…' : 'Open it'}</button>
        </form>
      </Sheet>
    </>
  )
}
