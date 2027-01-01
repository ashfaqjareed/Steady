import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Dashboard } from './components/Dashboard'
import { LockScreen } from './components/LockScreen'
import { Intro, introSeen } from './components/Intro'
import { Signup } from './components/Signup'
import { PinEntry, TICK_MS, type PinResult } from './components/Passcode'
import { Splash } from './components/Splash'
import { Sheet, Toaster } from './components/ui'
import { MaintenanceScreen, MovedScreen, UpdatedScreen, UpdateScreen } from './components/Updates'
import * as bio from './lib/biometric'
import { setHaptics } from './lib/haptics'
import { setSound } from './lib/sound'
import type { Data } from './lib/model'
import { keyOf } from './lib/date'
import { EASE } from './lib/motion'
import { clearNudges, isNative, sweepExports } from './lib/native'
import { beforeRestart, isApple, justUpdated, placeFor, settleIn, useUpdates } from './lib/updates'
import { clearWidget, publishWidget } from './lib/widget'
import {
  applyTheme, readLook, watchSystemTheme, writeLook,
  type AccentId, type ThemeMode,
} from './lib/theme'
import {
  hasVault, resealPasscode, saveVault, tryPasscode, wipeVault,
  type ChangePinResult, type Session,
} from './lib/vault'


type Phase = 'setup' | 'locked' | 'open'
/** How long the app may sit in the background before it locks itself. */
const AWAY_MS = 45_000

export default function App() {
  const [booting, setBooting] = useState(true)
  const [phase, setPhase] = useState<Phase>(() => (hasVault() ? 'locked' : 'setup'))
  // The opening sequence runs once on every device, new vault or not.
  const [intro, setIntro] = useState(() => !introSeen())
  const [data, setDataState] = useState<Data | null>(null)
  const [askPin, setAskPin] = useState(false)
  const pinResolver = useRef<((v: string | null) => void) | null>(null)
  const session = useRef<Session | null>(null)
  const dataRef = useRef<Data | null>(null)
  const saveTimer = useRef(0)
  const reduce = useReducedMotion()

  /* ---------- look, applied before anything is unlocked ---------- */
  const look = useRef(readLook())
  useEffect(() => {
    applyTheme(look.current.theme, look.current.accent)
    return watchSystemTheme(() => applyTheme(look.current.theme, look.current.accent))
  }, [])

  useEffect(() => {
    if (!data) return
    const { theme, accent, haptics, sound, motion } = data.settings
    look.current = { theme, accent }
    applyTheme(theme, accent)
    writeLook(theme, accent)
    setHaptics(haptics)
    setSound(sound !== false)
    document.documentElement.dataset.motion = motion
  }, [data?.settings.theme, data?.settings.accent, data?.settings.haptics, data?.settings.sound, data?.settings.motion])

  /* ---------- new versions and messages ---------- */
  const { notice } = useUpdates()
  const [fresh, setFresh] = useState(() => justUpdated(hasVault()))
  // A message is shown again tomorrow, or if it changes, but never twice in a sitting.
  const [passed, setPassed] = useState(() => { try { return localStorage.getItem('steady.passed') } catch { return null } })
  const place = notice && placeFor(notice, isNative(), isApple())
  const stamp = notice && `${notice.id} ${keyOf(new Date())}`
  const pass = () => { setPassed(stamp); try { localStorage.setItem('steady.passed', stamp!) } catch { /* private mode */ } }
  useEffect(settleIn, [])

  /* ---------- splash ---------- */
  useEffect(() => { void sweepExports() }, [])
  useEffect(() => {
    const done = () => setTimeout(() => setBooting(false), 650)
    if (document.fonts?.ready) document.fonts.ready.then(done)
    else done()
    const bail = setTimeout(() => setBooting(false), 2200)
    return () => clearTimeout(bail)
  }, [])

  /* ---------- encrypted, debounced persistence ---------- */
  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current)
    const s = session.current, d = dataRef.current
    if (!s || !d) return
    try { await saveVault(s, d) } catch { /* surfaced by the caller that matters */ }
    // Refresh the home-screen widget on the same beat as the save, so the two
    // can never disagree. Counts only — see lib/widget.ts.
    void publishWidget(d)
  }, [])

  useEffect(() => beforeRestart(flush), [flush])

  const setData = useCallback((fn: (d: Data) => Data) => {
    setDataState((prev) => {
      if (!prev) return prev
      const next = fn(prev)
      if (next === prev) return prev
      dataRef.current = next
      clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(flush, 220)
      return next
    })
  }, [flush])

  const lock = useCallback(async () => {
    await flush()
    session.current = null
    dataRef.current = null
    setAskPin(false)
    pinResolver.current?.(null)
    pinResolver.current = null
    setDataState(null)
    setPhase(hasVault() ? 'locked' : 'setup')
  }, [flush])

  const onUnlocked = useCallback((s: Session, d: Data) => {
    session.current = s
    dataRef.current = d
    setDataState(d)
    setPhase('open')
    void publishWidget(d)
  }, [])

  const erase = useCallback(() => {
    clearTimeout(saveTimer.current)
    session.current = null
    dataRef.current = null
    wipeVault()
    bio.forget()
    void clearWidget()
    void clearNudges()
    setDataState(null)
    setPhase('setup')
  }, [])

  const changePin = useCallback(async (oldPin: string, newPin: string): Promise<ChangePinResult> => {
    await flush()
    const check = await tryPasscode(oldPin)
    if (!check) return { status: 'wrong' }
    // The data key itself is untouched — only the two seals over it are
    // rewritten — so nothing has to be decrypted and re-encrypted here.
    const session_ = session.current ?? check.session
    const recovery = await resealPasscode(session_, newPin)
    session.current = session_
    // Any fingerprint unlock still holds the old passcode, so it has to go.
    if (bio.isEnrolled()) bio.forget()
    return { status: 'ok', recovery }
  }, [flush])

  /** Asks for the passcode and hands it back once verified — used to enrol biometrics. */
  const verifyPin = useCallback(() => new Promise<string | null>((resolve) => {
    pinResolver.current = resolve
    setAskPin(true)
  }), [])

  const onVerify = useCallback(async (pin: string): Promise<PinResult> => {
    if (!(await tryPasscode(pin))) return 'bad'
    setTimeout(() => {
      setAskPin(false)
      pinResolver.current?.(pin)
      pinResolver.current = null
    }, TICK_MS)
    return 'ok'
  }, [])

  /* ---------- auto-lock ---------- */
  useEffect(() => {
    if (phase !== 'open' || !data) return
    const ms = data.settings.autoLock * 60_000
    const onBackground = data.settings.lockOnBackground
    let idle = window.setTimeout(lock, ms)
    let hiddenAt = 0
    const bump = () => { clearTimeout(idle); idle = window.setTimeout(lock, ms) }
    const onVis = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); flush() }
      else if (hiddenAt && (onBackground || Date.now() - hiddenAt > AWAY_MS)) lock()
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    return () => {
      clearTimeout(idle)
      events.forEach((e) => window.removeEventListener(e, bump))
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', flush)
    }
  }, [phase, data?.settings.autoLock, data?.settings.lockOnBackground, lock, flush])

  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return (
      <div className="insecure">
        <h1>Open this over HTTPS</h1>
        <p>
          Your habits are encrypted with the browser's crypto engine, which only runs on a secure
          connection: an https address, or localhost while developing.
        </p>
      </div>
    )
  }

  const open = phase === 'open' && !!data
  const mending = !fresh && !booting && notice?.kind === 'maintenance' && passed !== stamp
  const moving = !fresh && open && notice?.kind === 'moved' && !!place && passed !== stamp
  // While one of those screens is up, what is behind it cannot be reached by a keyboard or a screen reader.
  const behind = (!!fresh && !booting) || mending || moving

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="dash"
            inert={behind}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: EASE.out }}
            className="dash-wrap"
          >
            <Dashboard
              data={data} setData={setData} onLock={lock} onErase={erase}
              onChangePin={changePin} verifyPin={verifyPin}
            />
          </motion.div>
        ) : (
          <motion.div
            key={`lock-${phase}-${intro ? 'intro' : 'x'}`}
            className="lock-wrap"
            inert={behind}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -28 }}
            transition={{ duration: 0.32, ease: EASE.out }}
          >
            {intro
              ? <Intro onDone={() => setIntro(false)} returning={phase === 'locked'} />
              : phase === 'setup'
                ? <Signup onReady={onUnlocked} />
                : <LockScreen onUnlocked={onUnlocked} onErased={erase} />}
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet
        open={askPin}
        onClose={() => { setAskPin(false); pinResolver.current?.(null); pinResolver.current = null }}
        title="Confirm your passcode"
      >
        <div className="play">
          <p className="play-sub">Enter it once so the fingerprint can be tied to it.</p>
          <PinEntry onComplete={onVerify} compact resetKey={askPin ? 1 : 0} />
        </div>
      </Sheet>

      <AnimatePresence>
        {fresh && !booting && <UpdatedScreen key="new" {...fresh} onDone={() => setFresh(null)} />}
        {mending && notice && <MaintenanceScreen key="fix" notice={notice} onPass={pass} />}
        {moving && notice && data && place && <MovedScreen key="move" notice={notice} to={place} data={data} onPass={pass} />}
      </AnimatePresence>
      <UpdateScreen />

      <AnimatePresence>{booting && <Splash key="splash" />}</AnimatePresence>
      <Toaster />
    </MotionConfig>
  )
}
