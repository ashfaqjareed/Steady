import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { interpret } from '../lib/assistant'
import { haptic } from '../lib/haptics'
import type { Data } from '../lib/model'
import { SPRING } from '../lib/motion'
import type { Act } from '../lib/shappo'
import { ArrowUp, Undo } from './Icons'
import { dress, Shappo } from './Shappo'
import { Sheet, type Origin } from './ui'

type Line = { id: number; from: 'you' | 'him'; text: string }
type Before = Pick<Data, 'habits' | 'logs' | 'tasks'>
const TRY = ['What is left today?', 'Call mum tomorrow at 5pm', 'Read 10 pages every day', 'How am I doing?']
let lineId = 0

/** The conversation with Shappo. It lives in memory only and is gone when the app locks. */
export function AssistantSheet({ open, onClose, data, setData, origin }: {
  open: boolean; onClose: () => void; data: Data; origin: Origin
  setData: (fn: (d: Data) => Data) => void
}) {
  const [lines, setLines] = useState<Line[]>([])
  const [text, setText] = useState('')
  const [act, setAct] = useState<Act>('wave')
  const [before, setBefore] = useState<Before | null>(null)
  const log = useRef<HTMLDivElement>(null)

  useEffect(() => { if (open) { setAct('wave'); setBefore(null) } }, [open])
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [lines])

  const say = (raw: string) => {
    const said = raw.trim()
    if (!said) return
    const r = interpret(said, data)
    haptic(r.apply ? 'success' : 'tap')
    if (r.apply) {
      setBefore({ habits: data.habits, logs: data.logs, tasks: data.tasks })
      setData(r.apply)
    } else setBefore(null)
    setAct(r.act)
    setText('')
    setLines((l) => [...l, { id: lineId++, from: 'you' as const, text: said }, { id: lineId++, from: 'him' as const, text: r.say }].slice(-40))
  }

  const undo = () => {
    if (!before) return
    setData((d) => ({ ...d, ...before }))
    setBefore(null)
    setAct('think')
    haptic('tick')
    setLines((l) => [...l, { id: lineId++, from: 'him', text: 'Undone. As if it never happened.' }])
  }

  const name = data.settings.mascotName
  return (
    <Sheet open={open} onClose={onClose} title={name} origin={origin} className="sheet--ask">
      <div className="ask">
        <div className="ask-stage"><Shappo act={act} outfit={dress(data.settings.outfit, new Date())} /></div>
        <div className="ask-log" ref={log} role="log" aria-live="polite">
          {lines.length === 0 && (
            <p className="ask-line from-him">Tell me what to remember, what you finished, or what you want to start. I write it all down, on this device only.</p>
          )}
          <AnimatePresence initial={false}>
            {lines.map((l) => (
              <motion.p
                key={l.id} className={`ask-line from-${l.from}`}
                initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={SPRING.glide}
              >{l.text}</motion.p>
            ))}
          </AnimatePresence>
          {before && <button className="chip ask-undo" onClick={undo}><Undo width={15} height={15} /> Undo that</button>}
        </div>
        {lines.length === 0 && (
          <div className="ask-try">
            {TRY.map((t) => <button key={t} className="chip" onClick={() => say(t)}>{t}</button>)}
          </div>
        )}
        <form className="ask-form" onSubmit={(e) => { e.preventDefault(); say(text) }}>
          <label className="sr-only" htmlFor="ask-in">Tell {name}</label>
          <input
            id="ask-in" type="text" value={text} maxLength={240} autoComplete="off" enterKeyHint="send"
            placeholder={`Tell ${name} something`} onChange={(e) => setText(e.target.value)}
          />
          <button className="ask-send" type="submit" disabled={!text.trim()} aria-label="Send"><ArrowUp /></button>
        </form>
      </div>
    </Sheet>
  )
}
