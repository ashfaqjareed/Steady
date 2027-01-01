import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { daypart, fmt, greeting, keyOf } from '../lib/date'
import { haptic } from '../lib/haptics'
import { MAX_HABITS, type Data, type Habit } from '../lib/model'
import { EASE } from '../lib/motion'
import { isNative, planNudges } from '../lib/native'
import * as notify from '../lib/notify'
import { buildIndex, dayScore, isDoneIx, lastMissedDay, lifetime, monthStats, rolling, showingUpStreak, weekScores } from '../lib/stats'
import { useNow } from '../lib/useNow'
import type { ChangePinResult } from '../lib/vault'
import { AssistantSheet } from './Assistant'
import { ChevronL, ChevronR, ClockIcon, Grid, Lock, Pencil, Person, Plus, Spark, Sun } from './Icons'
import { actsFor, Avatar, dress, linesFor, Shappo, type Ctx } from './Shappo'
import { ConsistencyPanel, MonthGrid, TasksPanel, TodayPanel, TopPanel, TrendPanel, WeekPanel } from './Panels'
import { AboutCard, AppearanceCard, DataCard, ProfileCard, RhythmCard, SecurityCard, WidgetsCard, YouHeroCard } from './pages/You'
import { BackfillGate, MorningWarmup } from './play/Puzzle'
import { VERSION } from '../lib/updates'
import { UpdateBar } from './Updates'
import { ChangePinSheet, HabitSheet, InstallSheet } from './Sheets'
import { TimeWheel } from './TimeWheel'
import { FitTitle, Num, originOf, Sheet, Switch, toast, type Origin } from './ui'

type View = 'today' | 'month' | 'stats' | 'you'
const TABS: { id: View; label: string; Icon: typeof Sun }[] = [
  { id: 'today', label: 'Today', Icon: Sun },
  { id: 'month', label: 'Month', Icon: Grid },
  { id: 'stats', label: 'Insights', Icon: Spark },
  { id: 'you', label: 'You', Icon: Person },
]

type Pending = { id: string; k: string; habit: Habit; date: Date } | null

export function Dashboard({ data, setData, onLock, onErase, onChangePin, verifyPin }: {
  data: Data
  setData: (fn: (d: Data) => Data) => void
  onLock: () => void
  onErase: () => void
  onChangePin: (o: string, n: string) => Promise<ChangePinResult>
  verifyPin: () => Promise<string | null>
}) {
  const now = useNow()
  const [cursor, setCursor] = useState(() => ({ y: now.getFullYear(), m: now.getMonth() }))
  const [view, setView] = useState<View>('today')
  const [editing, setEditing] = useState<Habit | null>(null)
  const [habitOpen, setHabitOpen] = useState(false)
  const [origin, setOrigin] = useState<Origin>(null)
  const [pinOpen, setPinOpen] = useState(false)
  const [installOpen, setInstallOpen] = useState(false)
  const [pending, setPending] = useState<Pending>(null)
  const [warmup, setWarmup] = useState(false)
  const [ask, setAsk] = useState(false)
  const [clockOpen, setClockOpen] = useState(false)

  const s = data.settings
  const isCurrent = cursor.y === now.getFullYear() && cursor.m === now.getMonth()
  const monthName = fmt.month(cursor.y, cursor.m)
  const todayK = keyOf(now)

  // One inverted index per data change; everything below reads from it.
  const ix = useMemo(() => buildIndex(data.logs), [data.logs])
  const stats = useMemo(() => monthStats(data, cursor.y, cursor.m, now, ix), [data.habits, ix, cursor, todayK])
  const week = useMemo(() => weekScores(data, now, s.weekStart, ix), [data.habits, ix, todayK, s.weekStart])
  const streak = useMemo(() => showingUpStreak(data, now), [data.logs, todayK])
  const today = useMemo(() => dayScore(data, now, ix), [data.habits, ix, todayK])
  const missed = useMemo(
    () => (s.missedNudge ? lastMissedDay(data, now, ix) : null),
    [data.habits, ix, todayK, s.missedNudge],
  )

  const lt = useMemo(() => lifetime(data, now), [data.logs, todayK])
  const r30 = useMemo(() => rolling(data, now, ix, 30), [data.habits, ix, todayK])

  const shift = (d: number) => setCursor(({ y, m }) => {
    const t = new Date(y, m + d, 1)
    return { y: t.getFullYear(), m: t.getMonth() }
  })

  /* ---- ticking ---- */
  const commit = useCallback((id: string, k: string) => {
    setData((d) => {
      const list = d.logs[k] ?? []
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
      const logs = { ...d.logs }
      if (next.length) logs[k] = next
      else delete logs[k]
      return { ...d, logs }
    })
  }, [setData])

  /**
   * Read through a ref so this callback keeps one identity for the life of the
   * screen. It is handed to every one of the ~1000 grid cells; if it changed on
   * each tick, every memoised row would re-render and a tap would cost ~270ms
   * instead of ~10ms.
   */
  const live = useRef({ data, ix, todayK, gate: s.backfillGate })
  live.current = { data, ix, todayK, gate: s.backfillGate }

  const toggle = useCallback((id: string, k: string) => {
    const { data: d, ix: index, todayK: today, gate } = live.current
    if (k > keyOf(new Date())) return
    const habit = d.habits.find((h) => h.id === id)
    if (!habit) return
    // Closed days are guarded: ticking one is a decision, not a reflex.
    const already = isDoneIx(index, id, k)
    if (k < today && !already && gate === 'puzzle') {
      haptic('select')
      setPending({ id, k, habit, date: new Date(`${k}T00:00:00`) })
      return
    }
    haptic(already ? 'tick' : 'select')
    commit(id, k)
  }, [commit])

  /* ---- the list Shappo keeps ---- */
  const toggleTask = useCallback((id: string) => {
    haptic('select')
    setData((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: t.done ? null : keyOf(new Date()) } : t)) }))
  }, [setData])
  const removeTask = useCallback((id: string) => {
    haptic('tick')
    setData((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) }))
  }, [setData])
  const openAsk = useCallback((e: { currentTarget: Element }) => { haptic('tap'); setOrigin(originOf(e)); setAsk(true) }, [])

  /* ---- habits ---- */
  const openAdd = useCallback((e: { currentTarget: Element }) => {
    setOrigin(originOf(e)); setEditing(null); setHabitOpen(true)
  }, [])
  const openEdit = useCallback((h: Habit, e: { currentTarget: Element }) => {
    setOrigin(originOf(e)); setEditing(h); setHabitOpen(true)
  }, [])

  const save = useCallback((h: Habit) => {
    let full = false
    setData((d) => {
      const exists = d.habits.some((x) => x.id === h.id)
      if (!exists && d.habits.filter((x) => !x.archived).length >= MAX_HABITS) { full = true; return d }
      return { ...d, habits: exists ? d.habits.map((x) => (x.id === h.id ? h : x)) : [...d.habits, h] }
    })
    setHabitOpen(false)
    setTimeout(() => toast(full ? `That is the limit of ${MAX_HABITS} habits.` : 'Saved.', full ? 'warn' : 'good'), 120)
  }, [setData])

  const remove = useCallback((id: string) => {
    setData((d) => {
      const logs: Data['logs'] = {}
      for (const [k, v] of Object.entries(d.logs)) { const n = v.filter((x) => x !== id); if (n.length) logs[k] = n }
      return { ...d, habits: d.habits.filter((h) => h.id !== id), logs }
    })
    setHabitOpen(false)
    setTimeout(() => toast('Habit deleted.'), 120)
  }, [setData])

  const archive = useCallback((id: string, v: boolean) => {
    setData((d) => ({ ...d, habits: d.habits.map((h) => (h.id === id ? { ...h, archived: v || undefined } : h)) }))
    setHabitOpen(false)
    setTimeout(() => toast(v ? 'Archived. Its history is kept.' : 'Back in your list.'), 120)
  }, [setData])

  /* ---- the morning warm-up, once a day ---- */
  useEffect(() => {
    if (!s.morningGame || warmup) return
    if (daypart(now) !== 'morning') return
    if (data.warmups.includes(todayK)) return
    const t = setTimeout(() => setWarmup(true), 900)
    return () => clearTimeout(t)
  }, [s.morningGame, todayK, data.warmups, warmup])

  const finishWarmup = useCallback(() => {
    setWarmup(false)
    setData((d) => (d.warmups.includes(todayK) ? d : { ...d, warmups: [...d.warmups, todayK].slice(-400) }))
  }, [setData, todayK])

  /* ---- reminders ----
     The Android app hands them to the system; a browser can only check while open. */
  const [perm, setPerm] = useState(0)
  useEffect(() => {
    const t = setTimeout(() => planNudges(data), 600)
    return () => clearTimeout(t)
  }, [data.tasks, s.reminder, s.missedNudge, s.mascotName, perm])

  const timed = useRef(data.tasks)
  timed.current = data.tasks
  useEffect(() => {
    if (isNative()) return
    const check = () => {
      const at = new Date().toTimeString().slice(0, 5)
      for (const t of timed.current) {
        if (t.done || t.time !== at || t.day !== keyOf(new Date()) || !notify.onceToday(t.id)) continue
        void notify.show(s.mascotName, 'You asked me to remind you about something.', t.id)
      }
    }
    const t = setInterval(check, 20_000)
    return () => clearInterval(t)
  }, [s.mascotName])

  useEffect(() => {
    if (!s.reminder || isNative()) return
    const check = () => {
      const [h, m] = s.reminder!.split(':').map(Number)
      const d = new Date()
      if (d.getHours() !== h || Math.abs(d.getMinutes() - m) > 1) return
      const left = today.scheduled - today.done
      if (left <= 0) return
      if (!notify.onceToday('daily')) return
      notify.show('Steady', `${left} habit${left === 1 ? '' : 's'} still open today.`, 'daily')
    }
    check()
    const t = setInterval(check, 60_000)
    return () => clearInterval(t)
  }, [s.reminder, today.scheduled, today.done])

  useEffect(() => {
    if (!s.missedNudge || !missed || isNative()) return
    if (!notify.onceToday('missed')) return
    notify.show('Steady', `Nothing was ticked on ${fmt.medium(missed)}. Today is still open.`, 'missed')
  }, [s.missedNudge, missed && keyOf(missed)])

  /* ---- dev helper for stress testing ---- */
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as Record<string, unknown>).__steadyDemo = (months = 5) => setData((d) => {
      const logs = { ...d.logs }
      const t = new Date()
      for (let i = 1; i < months * 30; i++) {
        const day = new Date(t.getFullYear(), t.getMonth(), t.getDate() - i)
        const ids = d.habits.filter(() => Math.random() < 0.76).map((h) => h.id)
        if (ids.length) logs[keyOf(day)] = ids
      }
      const habits = d.habits.map((h) => ({ ...h, created: keyOf(new Date(t.getFullYear(), t.getMonth() - months, 1)) }))
      return { ...d, habits, logs }
    })
  }, [setData])

  const ctx: Ctx = {
    name: data.profile.name,
    part: daypart(now),
    doneToday: today.done,
    dueToday: today.scheduled,
    streak,
    hasMissed: !!missed,
    tasks: data.tasks.filter((t) => !t.done).length,
    intention: data.onboarding.intention,
  }
  const lines = linesFor(ctx)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTurn((n) => n + 1), 12_000)
    return () => clearInterval(t)
  }, [])
  const line = lines[turn % lines.length]
  const acts = useMemo(() => actsFor(ctx, now), [ctx.part, ctx.dueToday, ctx.doneToday, ctx.hasMissed, todayK])

  const name = data.profile.name
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' })
  const title = view === 'today' ? weekday : view === 'month' ? monthName : view === 'stats' ? 'Insights' : name || 'You'
  const pct = (v: number) => <Num value={v * 100} suffix="%" />
  const trio: [React.ReactNode, string][] =
    view === 'today' ? [[<Num value={today.scheduled - today.done} />, 'left today'], [<Num value={streak} />, 'days in a row'], [pct(r30.pct), 'last 30 days']]
      : view === 'you' ? [[<Num value={lt.checks} />, 'ticks in all'], [<Num value={lt.best} />, 'best run of days'], [<Num value={lt.days} />, 'days shown up']]
        : [[pct(stats.pct), 'of the month kept'], [<Num value={stats.perfect} />, 'full days'], [<Num value={stats.done} />, 'ticks']]

  return (
    <div className="app">
      <header className="hero">
        <div className="topbar">
          <button className="topbar-id" onClick={() => setView('you')} aria-label="Open your profile">
            <span className="avatar"><Avatar value={data.profile.avatar} name={name} /></span>
            <span className="topbar-lines">
              <span className="eyebrow">{greeting(now)}</span>
              <strong>{name || 'Friend'}</strong>
            </span>
          </button>
          <div className="topbar-actions">
            <button className="icon-btn icon-btn--solid" onClick={openAdd} aria-label="Add a habit"><Plus /></button>
            <button className="icon-btn icon-btn--solid" onClick={onLock} aria-label="Lock now"><Lock /></button>
          </div>
        </div>

        <div className="hero-title">
          <motion.h1
            key={title} className="mega"
            initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.38, ease: EASE.out }}
          ><FitTitle>{title}</FitTitle></motion.h1>
        </div>

        <div className="hero-foot">
          <div className="hero-side">
            {view === 'today' && s.mascot && (
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={line} className="bubble" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                >{line}</motion.p>
              </AnimatePresence>
            )}
            {view === 'today' && (
              <div className="hero-tags">
                <span className="tag">{fmt.short(now)}</span>
                <button
                  type="button"
                  className="tag tag--btn"
                  onClick={(e) => { haptic('tap'); setOrigin(originOf(e)); setClockOpen(true) }}
                  aria-label="Open clock and 1-on-1 messages"
                >
                  <ClockIcon width={14} height={14} />
                  <span>{s.reminder ? s.reminder : 'Clock'}</span>
                </button>
              </div>
            )}
            {view === 'you' && <span className="tag">{data.habits.filter((h) => !h.archived).length} habits on the go</span>}
            {(view === 'month' || view === 'stats') && (
              <>
                <span className="tag num">{view === 'stats' ? `${monthName} ` : ''}{cursor.y}</span>
                <div className="month-switch" role="group" aria-label="Change month">
                  <button className="icon-btn icon-btn--solid" onClick={() => shift(-1)} aria-label="Previous month"><ChevronL /></button>
                  <button className="icon-btn icon-btn--solid" onClick={() => shift(1)} disabled={isCurrent} aria-label="Next month"><ChevronR /></button>
                  {!isCurrent && (
                    <button className="month-back" onClick={() => { haptic('tap'); setCursor({ y: now.getFullYear(), m: now.getMonth() }) }}>
                      Back to now
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {s.mascot && (
            <button className="hero-him" onClick={openAsk} aria-label={`Talk to ${s.mascotName}`}>
              <Shappo act={acts} outfit={dress(s.outfit, now)} />
            </button>
          )}
        </div>
      </header>

      <div className="deck">
        <div className="deck-in">
          <dl className="trio">
            {trio.map(([v, l]) => <div key={l} className="card"><dt>{l}</dt><dd className="num">{v}</dd></div>)}
          </dl>

          <main className="bento" key={view}>
            {view === 'today' && (
              <>
                <TodayPanel data={data} now={now} ix={ix} onToggle={toggle} onAdd={openAdd} onEdit={openEdit} />
                <TasksPanel data={data} now={now} name={s.mascotName} onToggle={toggleTask} onRemove={removeTask} onAsk={openAsk} />
                <WeekPanel week={week} />
              </>
            )}
            {view === 'month' && (
              <MonthGrid
                data={data} y={cursor.y} m={cursor.m} now={now} ix={ix} stats={stats.habits}
                onToggle={toggle} onEdit={openEdit} onAdd={openAdd}
              />
            )}
            {view === 'stats' && (
              <>
                <ConsistencyPanel
                  pct={stats.pct} done={stats.done} scheduled={stats.scheduled}
                  perfect={stats.perfect} streak={streak} monthName={monthName}
                />
                <TrendPanel series={stats.series} y={cursor.y} m={cursor.m} />
                <TopPanel stats={stats.habits} monthName={monthName} onEdit={openEdit} />
              </>
            )}
            {view === 'you' && (
              <>
                <YouHeroCard data={data} set={setData} streak={streak} />
                <ProfileCard data={data} set={setData} now={now} ix={ix} />
                <AppearanceCard data={data} set={setData} />
                <RhythmCard data={data} set={setData} onNotify={() => setPerm((n) => n + 1)} />
                <SecurityCard data={data} set={setData} onChangePin={() => setPinOpen(true)} getPin={verifyPin} />
                <DataCard data={data} set={setData} onInstall={() => setInstallOpen(true)} onErase={onErase} onEditHabit={openEdit} />
                <WidgetsCard />
                <AboutCard version={VERSION} />
              </>
            )}
          </main>
        </div>
      </div>

      {createPortal(
        <div className="dock">
          <UpdateBar />
          <nav className="tabbar" aria-label="Views">
            {/* The highlight is one element moved by whole tab widths. It cannot leave
                the bar or sit low in it, whatever the page is doing underneath. */}
            <div className="tabs" style={{ ['--at' as string]: TABS.findIndex((t) => t.id === view) }}>
              <span className="tab-blob" aria-hidden="true" />
              {TABS.map(({ id, label, Icon }) => (
                <button
                  key={id} className={`tab ${view === id ? 'is-on' : ''}`}
                  aria-current={view === id ? 'page' : undefined}
                  onClick={() => { haptic('select'); setView(id); window.scrollTo(0, 0) }}
                >
                  <Icon width={20} height={20} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </nav>
          <button className="ask-btn" onClick={openAsk} aria-label={`Tell ${s.mascotName} something`}>
            {s.mascot ? <Shappo act="idle" head outfit={dress(s.outfit, now)} /> : <Pencil width={22} height={22} />}
          </button>
        </div>,
        document.body,
      )}

      <AssistantSheet open={ask} onClose={() => setAsk(false)} data={data} setData={setData} origin={origin} />

      <HabitSheet
        open={habitOpen} habit={editing} weekStart={s.weekStart} origin={origin}
        onClose={() => setHabitOpen(false)} onSave={save} onDelete={remove} onArchive={archive}
      />
      <ChangePinSheet open={pinOpen} onClose={() => setPinOpen(false)} onChangePin={onChangePin} />
      <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />

      <Sheet open={!!pending} onClose={() => setPending(null)} title="Back-dating">
        {pending && (
          <BackfillGate
            dateLabel={fmt.medium(pending.date)}
            habitName={pending.habit.name}
            onSolved={() => { commit(pending.id, pending.k); setPending(null); haptic('success') }}
            onCancel={() => setPending(null)}
          />
        )}
      </Sheet>

      <Sheet open={warmup} onClose={finishWarmup} title="Morning warm-up">
        <MorningWarmup name={data.profile.name} onDone={finishWarmup} />
      </Sheet>

      <Sheet open={clockOpen} onClose={() => setClockOpen(false)} title="Clock and messages" origin={origin}>
        <div className="stack">
          <div className="board-msg-toggle">
            <div className="row-main">
              <span className="row-title">1-on-1 messages on board</span>
              <span className="row-sub">Show {s.mascotName} and his daily notes on Today</span>
            </div>
            <Switch
              checked={s.mascot}
              onChange={(v) => setData((d) => ({ ...d, settings: { ...d.settings, mascot: v } }))}
              label="Toggle 1-on-1 messages on board"
            />
          </div>
          {s.mascot && (
            <button
              type="button"
              className="btn btn--ghost btn--wide"
              onClick={(e) => { setClockOpen(false); openAsk(e) }}
            >
              Open 1-on-1 chat with {s.mascotName}
            </button>
          )}
          <div className="group">
            <p className="group-label">Daily reminder clock</p>
            <TimeWheel
              value={s.reminder}
              label="Daily reminder clock"
              onChange={(v) => setData((d) => ({ ...d, settings: { ...d.settings, reminder: v } }))}
              onDone={() => { setClockOpen(false); toast('Reminder clock updated.', 'good') }}
              onClear={s.reminder ? () => { setData((d) => ({ ...d, settings: { ...d.settings, reminder: null } })); setClockOpen(false); toast('Reminder turned off.') } : undefined}
            />
          </div>
        </div>
      </Sheet>
    </div>
  )
}
