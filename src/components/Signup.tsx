import { AnimatePresence, motion } from 'motion/react'
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { haptic } from '../lib/haptics'
import { playChime, playStep } from '../lib/sound'
import {
  dataFrom, FOCUS_AREAS, habitsFrom, MAX_NAME,
  type Data, type FocusArea, type Onboarding, type Profile,
} from '../lib/model'
import { EASE, SPRING } from '../lib/motion'
import { createVault, type Session } from '../lib/vault'
import { OUTFITS, type Act } from '../lib/shappo'
import { Glyph } from './Glyph'
import { ChevronL, Minus, Plus } from './Icons'
import { isWeakPin, PIN_LEN, PinEntry, TICK_MS, type PinResult } from './Passcode'
import { RecoveryReveal } from './Recovery'
import { FACES, Shappo } from './Shappo'
import { OpenFile } from './DataFile'
import { TimeWheel } from './TimeWheel'
import { Switch } from './ui'

/* ============================================================
   Signup. Every answer here is optional except the passcode —
   a person who taps straight through still gets a working
   tracker. The questions exist to make the first screen feel
   like theirs, not to gate entry.

   The steps are a flat list rather than a nested wizard so that
   skipping one is just a filter, and the progress rail always
   knows how far along someone actually is.
   ============================================================ */

/** What Shappo does while each question is up. */
const ACTING: Record<StepId, Act> = {
  welcome: 'wave', name: 'write', focus: 'think', body: 'stretch', food: 'water', work: 'write',
  sleep: 'sleep', why: 'think', plan: 'cheer', passcode: 'hide', recovery: 'write',
}

type StepId =
  | 'welcome' | 'name' | 'focus' | 'body' | 'food'
  | 'work' | 'sleep' | 'why' | 'plan' | 'passcode' | 'recovery'

const EMPTY: Onboarding = {
  done: false, birthYear: null, focusAreas: [],
  activityLevel: null, fitnessGoal: null, workoutDays: null,
  trackCalories: false, calorieTarget: null,
  peakTime: null, focusBlock: null,
  wakeTarget: null, sleepTarget: null, intention: '',
}

export function Signup({ onReady }: { onReady: (s: Session, d: Data) => void }) {
  const [profile, setProfile] = useState<Profile>({ name: '', avatar: null })
  const [o, setO] = useState<Onboarding>(EMPTY)
  const [i, setI] = useState(0)
  const [dir, setDir] = useState(1)
  const [pinStep, setPinStep] = useState<'choose' | 'confirm'>('choose')
  const [pinHint, setPinHint] = useState<string | null>(null)
  const [minted, setMinted] = useState<{ code: string; session: Session; data: Data } | null>(null)
  /** Everything from another Steady, when they brought a file. */
  const [brought, setBrought] = useState<Data | null>(null)
  const first = useRef('')

  const set = useCallback(<K extends keyof Onboarding>(k: K, v: Onboarding[K]) => {
    haptic('select')
    setO((p) => ({ ...p, [k]: v }))
  }, [])

  // Only ask about what they said they care about.
  const steps = useMemo<StepId[]>(() => {
    const has = (a: FocusArea) => o.focusAreas.includes(a)
    if (brought) return ['welcome', 'passcode']
    return [
      'welcome', 'name', 'focus',
      ...(has('fitness') ? ['body' as const] : []),
      ...(has('food') || has('fitness') ? ['food' as const] : []),
      ...(has('work') ? ['work' as const] : []),
      ...(has('sleep') ? ['sleep' as const] : []),
      'why', 'plan', 'passcode',
    ]
  }, [o.focusAreas, brought])

  const step: StepId = minted ? 'recovery' : (steps[Math.min(i, steps.length - 1)] ?? 'welcome')

  const go = useCallback((n: number) => {
    haptic('tap')
    playStep()
    setDir(n)
    setI((p) => Math.max(0, p + n))
  }, [])

  const preview = useMemo(() => habitsFrom(o), [o])

  const onPin = useCallback(async (pin: string): Promise<PinResult> => {
    if (pinStep === 'choose') {
      if (isWeakPin(pin)) { setPinHint('Too easy to guess. Pick six other digits.'); return 'bad' }
      first.current = pin
      setPinHint(null)
      setPinStep('confirm')
      return 'next'
    }
    if (pin !== first.current) {
      first.current = ''
      setPinStep('choose')
      setPinHint("Those didn't match. Start again.")
      return 'bad'
    }
    const data = brought ?? dataFrom(profile, o)
    const { session, recovery } = await createVault(pin, data)
    first.current = ''
    playChime()
    setTimeout(() => setMinted({ code: recovery, session, data }), TICK_MS)
    return 'ok'
  }, [pinStep, profile, o, brought])

  /* ---------- per-step content ---------- */
  const body = (() => {
    switch (step) {
      case 'welcome':
        return (
          <Step
            title="First, a few questions"
            sub="About a minute. Skip any you like. Your answers stay on this device."
          >
            <ul className="su-plan">
              {[['✍', 'Tell Shappo what you want to keep up'], ['🎯', 'He turns it into your first habits'], ['🕯', 'You lock it all with six digits']].map(([ic, t], idx) => (
                <motion.li
                  key={t}
                  initial={{ opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.36, delay: 0.08 * idx, ease: EASE.out }}
                >
                  <span className="su-plan-icon"><Glyph icon={ic} /></span>
                  <span className="su-plan-name">{t}</span>
                </motion.li>
              ))}
            </ul>
            <p className="su-note">Free for now. A fair price comes later on Google Play and the App Store.</p>
            <div className="su-start">
              <button className="btn btn--accent btn--wide" onClick={() => { setBrought(null); go(1) }}>Start</button>
              <OpenFile onData={(d) => { setBrought(d); go(1) }}>
                {(ask) => <button className="link-btn" onClick={ask}>I already use Steady</button>}
              </OpenFile>
            </div>
          </Step>
        )

      case 'name':
        return (
          <Step title="What do I call you?" sub="Only Shappo uses it, to say good morning.">
            <div className="field">
              <label className="field-label" htmlFor="su-name">Your name</label>
              <input
                id="su-name" type="text" value={profile.name} maxLength={MAX_NAME}
                placeholder="First name or nickname" autoComplete="given-name"
                onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                onKeyDown={(e) => { if (e.key === 'Enter') go(1) }}
              />
            </div>
            <div className="group">
              <span className="field-label">Pick your Shappo</span>
              <div className="faces" role="group" aria-label="Pick your Shappo">
                {FACES.map((f) => (
                  <button
                    key={f.id} type="button" className="face-btn"
                    aria-pressed={profile.avatar === f.id} aria-label={OUTFITS.find((x) => x.id === f.outfit)!.label}
                    onClick={() => { haptic('select'); setProfile((p) => ({ ...p, avatar: p.avatar === f.id ? null : f.id })) }}
                  >
                    <span className="face" style={{ background: f.bg }}><Shappo act="idle" outfit={f.outfit} head still /></span>
                  </button>
                ))}
              </div>
            </div>
            <Next onClick={() => go(1)}>{profile.name.trim() ? 'Next' : 'Skip'}</Next>
          </Step>
        )

      case 'focus':
        return (
          <Step title="What matters now?" sub="Pick as many as you like. Each one becomes a first habit.">
            <div className="su-chips" role="group" aria-label="Focus areas">
              {FOCUS_AREAS.map((a) => {
                const on = o.focusAreas.includes(a.id)
                return (
                  <button
                    key={a.id} type="button"
                    className={`su-chip ${on ? 'is-on' : ''}`} aria-pressed={on}
                    onClick={() => set('focusAreas', on
                      ? o.focusAreas.filter((x) => x !== a.id)
                      : [...o.focusAreas, a.id])}
                  >
                    <span className="su-chip-icon"><Glyph icon={a.icon} size={22} /></span>
                    {a.label}
                  </button>
                )
              })}
            </div>
            <Next onClick={() => go(1)}>{o.focusAreas.length ? 'Next' : 'Skip'}</Next>
          </Step>
        )

      case 'body':
        return (
          <Step title="How do you move?" sub="So the training habit fits the week you really have.">
            <Pick
              label="Right now you are"
              value={o.activityLevel}
              onChange={(v) => set('activityLevel', v)}
              options={[
                ['sedentary', 'Mostly sitting'], ['light', 'Lightly active'],
                ['moderate', 'Moderately active'], ['active', 'Very active'], ['athlete', 'Training hard'],
              ]}
            />
            <Pick
              label="What you want from it"
              value={o.fitnessGoal}
              onChange={(v) => set('fitnessGoal', v)}
              options={[
                ['lose', 'Lose weight'], ['maintain', 'Stay as I am'], ['build', 'Build strength'],
                ['endurance', 'Go further'], ['mobility', 'Move more freely'],
              ]}
            />
            <Counter
              label="Sessions a week" value={o.workoutDays ?? 3} min={0} max={7}
              onChange={(v) => set('workoutDays', v)}
            />
            <Next onClick={() => go(1)}>Next</Next>
          </Step>
        )

      case 'food':
        return (
          <Step title="Food and water" sub="Counting is optional. Leave it off if it does not help you.">
            <div className="su-switch-row">
              <span className="row-main">
                <span className="row-title">Track calories</span>
                <span className="row-sub">Adds a daily target you can tick off</span>
              </span>
              {/* Switching this on has to carry a target with it: accepting the
                  default without touching the counter is the common path. */}
              <Switch
                label="Track calories" checked={o.trackCalories}
                onChange={(on) => setO((p) => ({ ...p, trackCalories: on, calorieTarget: on ? (p.calorieTarget ?? 2000) : null }))}
              />
            </div>
            <AnimatePresence initial={false}>
              {o.trackCalories && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.32, ease: EASE.inOut }}
                  style={{ overflow: 'hidden' }}
                >
                  <Counter
                    label="Daily target (kcal)" value={o.calorieTarget ?? 2000}
                    min={1200} max={4000} step={50}
                    onChange={(v) => set('calorieTarget', v)}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            <Next onClick={() => go(1)}>Next</Next>
          </Step>
        )

      case 'work':
        return (
          <Step title="When are you sharp?" sub="Your focus habit is built around this.">
            <Pick
              label="Sharpest at"
              value={o.peakTime}
              onChange={(v) => set('peakTime', v)}
              options={[['early', 'Before 7am'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['night', 'Late night']]}
            />
            <Pick
              label="A block of focus is"
              value={o.focusBlock}
              onChange={(v) => set('focusBlock', v)}
              options={[[25, '25 minutes'], [45, '45 minutes'], [90, '90 minutes']]}
            />
            <Next onClick={() => go(1)}>Next</Next>
          </Step>
        )

      case 'sleep':
        return <SleepStep wake={o.wakeTarget} sleep={o.sleepTarget} onWake={(v) => set('wakeTarget', v)} onSleep={(v) => set('sleepTarget', v)} onNext={() => go(1)} />

      case 'why':
        return (
          <Step title="Why bother?" sub="One line in your own words. Shappo says it back after a day you missed.">
            <div className="field">
              <label className="field-label" htmlFor="su-why">In one line</label>
              <textarea
                id="su-why" rows={3} maxLength={180} value={o.intention}
                placeholder="I want to keep up with my kids"
                onChange={(e) => setO((p) => ({ ...p, intention: e.target.value }))}
              />
              <span className="field-count">{o.intention.length}/180</span>
            </div>
            <Next onClick={() => go(1)}>{o.intention.trim() ? 'Next' : 'Skip'}</Next>
          </Step>
        )

      case 'plan':
        return (
          <Step
            title="Your first week"
            sub={`${preview.length} ${preview.length === 1 ? 'habit' : 'habits'} from your answers. Change any of them later.`}
          >
            <ul className="su-plan">
              {preview.map((h, n) => (
                <motion.li
                  key={h.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 + n * 0.045, ...SPRING.glide }}
                >
                  <span className="su-plan-icon"><Glyph icon={h.icon} /></span>
                  <span className="su-plan-name">{h.name}</span>
                  <span className="su-plan-days">{h.days.length === 7 ? 'Daily' : `${h.days.length} a week`}</span>
                </motion.li>
              ))}
            </ul>
            <Next onClick={() => go(1)}>Looks right</Next>
          </Step>
        )

      case 'passcode':
        return (
          <Step
            deck
            title={pinStep === 'choose' ? 'Pick six digits' : 'Once more'}
            sub={pinHint ?? (pinStep === 'choose'
              ? `${brought ? `Found ${brought.habits.length} ${brought.habits.length === 1 ? 'habit' : 'habits'}. ` : ''}Please remember this. It is the only everyday key to your tracker.`
              : 'Type the same six digits again.')}
            warn={!!pinHint}
          >
            <PinEntry onComplete={onPin} length={PIN_LEN} resetKey={pinStep} />
            <p className="su-note">
              Your habits are encrypted with this code on this device. It is never sent
              anywhere and never stored, so nobody can look it up for you.
            </p>
          </Step>
        )

      case 'recovery':
        return (
          <Step title="Your spare key" sub="The way back in if you forget the six digits.">
            {minted && (
              <RecoveryReveal
                code={minted.code}
                cta="Open Steady"
                onDone={() => onReady(minted.session, minted.data)}
              />
            )}
          </Step>
        )
    }
  })()

  const pct = minted ? 1 : (i + 1) / (steps.length + 1)

  return (
    <div className="su">
      <header className="su-top">
        <button className="icon-btn su-back" onClick={() => go(-1)} disabled={i === 0 || !!minted || pinStep === 'confirm'} aria-label="Back">
          <ChevronL />
        </button>
        <div className="su-rail" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress">
          <motion.i initial={false} animate={{ scaleX: pct }} transition={SPRING.glide} />
        </div>
        <span className="su-count num">{minted ? steps.length + 1 : i + 1}/{steps.length + 1}</span>
      </header>

      <div className="su-body">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            className="su-slide"
            initial={{ opacity: 0, x: dir * 36 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -36 }}
            transition={{ duration: 0.2, ease: EASE.out }}
          >
            <ActCtx.Provider value={ACTING[step]}>{body}</ActCtx.Provider>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

/* ================= small pieces ================= */

function Step({ title, sub, warn, deck, children }: {
  title: string; sub: string; warn?: boolean; deck?: boolean; children: React.ReactNode
}) {
  const act = useContext(ActCtx)
  return (
    <section className="su-step">
      <div className="su-head">
        <div className="su-words">
          <h1 className="mega su-title">{title}</h1>
          <p className={`su-sub ${warn ? 'is-warn' : ''}`} aria-live="polite">{sub}</p>
        </div>
        <Shappo act={act} className="su-him" />
      </div>
      <div className={`su-panel ${deck ? 'deck' : ''}`}>{children}</div>
    </section>
  )
}

const ActCtx = createContext<Act>('idle')

function Next({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button className="btn btn--accent btn--wide su-next" onClick={onClick}>{children}</button>
}

/** A single-choice list. Values stay null until something is tapped. */
function Pick<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T | null; options: [T, string][]; onChange: (v: T | null) => void
}) {
  return (
    <div className="su-pick" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      <div className="su-pick-list">
        {options.map(([v, text]) => {
          const on = value === v
          return (
            <button
              key={String(v)} type="button"
              className={`su-opt ${on ? 'is-on' : ''}`} aria-pressed={on}
              onClick={() => onChange(on ? null : v)}
            >
              {text}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Counter({ label, value, min, max, step = 1, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  return (
    <div className="su-counter">
      <span className="field-label">{label}</span>
      <div className="su-counter-ctl">
        <button type="button" onClick={() => onChange(clamp(value - step))} disabled={value <= min} aria-label={`Fewer: ${label}`}><Minus /></button>
        <motion.output key={value} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          {value}
        </motion.output>
        <button type="button" onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label={`More: ${label}`}><Plus /></button>
      </div>
    </div>
  )
}

function SleepStep({ wake, sleep, onWake, onSleep, onNext }: {
  wake: string | null; sleep: string | null; onWake: (v: string | null) => void; onSleep: (v: string | null) => void; onNext: () => void
}) {
  const [tab, setTab] = useState<'wake' | 'sleep'>('wake')
  const val = tab === 'wake' ? wake : sleep
  const setVal = tab === 'wake' ? onWake : onSleep
  return (
    <Step title="Your nights" sub="Scroll the wheel, or skip if you would rather not commit.">
      <div className="su-pick-list" role="tablist" aria-label="Sleep or wake time">
        <button type="button" role="tab" aria-selected={tab === 'wake'} className={`su-opt ${tab === 'wake' ? 'is-on' : ''}`} onClick={() => setTab('wake')}>
          Wake by {wake ? `(${wake})` : ''}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'sleep'} className={`su-opt ${tab === 'sleep' ? 'is-on' : ''}`} onClick={() => setTab('sleep')}>
          Lights out {sleep ? `(${sleep})` : ''}
        </button>
      </div>
      <TimeWheel
        value={val}
        label={tab === 'wake' ? 'Wake by' : 'Lights out by'}
        onChange={(v) => setVal(v)}
        onClear={val ? () => setVal(null) : undefined}
      />
      <Next onClick={onNext}>Next</Next>
    </Step>
  )
}
