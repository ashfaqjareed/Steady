import { AnimatePresence, motion } from 'motion/react'
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react'
import { addDays, describeDays, DOW_LETTER, fmt, keyOf, pad } from '../lib/date'
import type { Data, Habit } from '../lib/model'
import { rise, SPRING } from '../lib/motion'
import { isDoneIx, isScheduled, scheduledOn, type HabitStat, type Index } from '../lib/stats'
import { Check, Close, Pencil, Plus } from './Icons'
import { whenOf, tasksForToday } from '../lib/assistant'
import { Glyph } from './Glyph'
import { ShappoSays } from './Shappo'
import { Num, Ring, useSize } from './ui'

export function Card({ className = '', i, children, label }: {
  className?: string; i: number; children: ReactNode; label: string
}) {
  return (
    <motion.section className={`card ${className}`} aria-label={label} {...rise(i)}>
      {children}
    </motion.section>
  )
}

/* ================= Today ================= */
export function TodayPanel({ data, now, ix, onToggle, onAdd, onEdit }: {
  data: Data; now: Date; ix: Index
  onToggle: (id: string, k: string, e?: { currentTarget: Element }) => void
  onAdd: (e: { currentTarget: Element }) => void
  onEdit: (h: Habit, e: { currentTarget: Element }) => void
}) {
  const k = keyOf(now)
  const due = data.habits.filter((h) => isScheduled(h, now))
  const rest = data.habits.filter((h) => !h.archived && !isScheduled(h, now))
  const done = due.filter((h) => isDoneIx(ix, h.id, k)).length
  const all = due.length > 0 && done === due.length
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(now, i - 6)), [k])

  return (
    <Card className="c-today" i={1} label="Today">
      <div className="card-head">
        <div>
          <p className="eyebrow">{fmt.long(now)}</p>
          <h2 className="card-title">Today's habits</h2>
        </div>
        {due.length > 0 && <span className="tag num">{done} of {due.length}</span>}
      </div>

      <AnimatePresence initial={false}>
        {all && (
          <motion.div
            className="today-banner"
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            transition={SPRING.glide}
          >
            <span><Check width={17} height={17} /> That is all of them for today.</span>
          </motion.div>
        )}
      </AnimatePresence>

      {data.habits.length === 0 ? (
        <div className="empty">
          <ShappoSays>Nothing here yet. What is one small thing you want to do every day?</ShappoSays>
          <button className="btn btn--accent" onClick={onAdd}><Plus width={17} height={17} /> Add a habit</button>
        </div>
      ) : (
        <ul className="today-list">
          {due.map((h) => {
            const on = isDoneIx(ix, h.id, k)
            return (
              <li key={h.id}>
                <motion.button
                  className={`today-row ${on ? 'is-on' : ''}`}
                  onClick={(e) => onToggle(h.id, k, e)}
                  onContextMenu={(e) => { e.preventDefault(); onEdit(h, e) }}
                  aria-pressed={on}
                  whileTap={{ scale: 0.985 }}
                  transition={SPRING.snap}
                >
                  <span className="today-icon"><Glyph icon={h.icon} /></span>
                  <span className="today-body">
                    <span className="today-name">{h.name}</span>
                    <span className="mini-week" aria-hidden="true">
                      {last7.map((d) => {
                        const dk = keyOf(d)
                        return <i key={dk} className={!isScheduled(h, d) ? 'off' : isDoneIx(ix, h.id, dk) ? 'on' : 'miss'} />
                      })}
                    </span>
                  </span>
                  <Ticked on={on} />
                </motion.button>
              </li>
            )
          })}
          {due.length === 0 && <li className="empty-line">Nothing scheduled today. Rest counts too.</li>}
        </ul>
      )}

      {rest.length > 0 && (
        <p className="rest-row">
          <span>Not today</span>
          {rest.map((h) => (
            <button key={h.id} className="chip" onClick={(e) => onEdit(h, e)}><Glyph icon={h.icon} size={17} /> {h.name}</button>
          ))}
        </p>
      )}
    </Card>
  )
}

/** The round tick at the end of a row. */
function Ticked({ on }: { on: boolean }) {
  return (
    <span className="tick" aria-hidden="true">
      <AnimatePresence initial={false}>
        {on && (
          <motion.span
            initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }}
            transition={SPRING.snap} style={{ display: 'grid' }}
          >
            <Check />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}

/* ================= What Shappo wrote down ================= */
export function TasksPanel({ data, now, name, onToggle, onRemove, onAsk }: {
  data: Data; now: Date; name: string
  onToggle: (id: string) => void; onRemove: (id: string) => void; onAsk: (e: { currentTarget: Element }) => void
}) {
  const k = keyOf(now)
  const today = tasksForToday(data, k)
  const later = data.tasks.filter((t) => !t.done && t.day && t.day > k).sort((a, b) => (a.day! + (a.time ?? '')).localeCompare(b.day! + (b.time ?? '')))
  const [all, setAll] = useState(false)
  const row = (t: Data['tasks'][number]) => (
    <li key={t.id} className="task">
      <button className={`today-row ${t.done ? 'is-on' : ''}`} aria-pressed={!!t.done} onClick={() => onToggle(t.id)}>
        <Ticked on={!!t.done} />
        <span className="today-body" style={{ gap: 1 }}>
          <span className="today-name">{t.text}</span>
          <span className={`today-sub ${!t.done && t.day && t.day < k ? 'is-late' : ''}`}>{whenOf(t, now)}</span>
        </span>
      </button>
      <button className="icon-btn task-x" onClick={() => onRemove(t.id)} aria-label={`Remove ${t.text}`}><Close width={17} height={17} /></button>
    </li>
  )
  return (
    <Card className="c-tasks" i={2} label="Your list">
      <div className="card-head">
        <div>
          <p className="eyebrow">Written down by {name}</p>
          <h2 className="card-title">Your list</h2>
        </div>
        <button className="icon-btn icon-btn--accent" onClick={onAsk} aria-label={`Tell ${name} something`}><Pencil /></button>
      </div>
      {today.length + later.length === 0 ? (
        <ShappoSays act="write">Tell me one thing you must not forget. I will keep it here.</ShappoSays>
      ) : (
        <>
          <ul className="today-list">
            {today.map(row)}
            {(all ? later : later.slice(0, 3)).map(row)}
          </ul>
          {later.length > 3 && !all && <button className="chip" onClick={() => setAll(true)}>{later.length - 3} more to come</button>}
        </>
      )}
    </Card>
  )
}

/* ================= Week ================= */
type WeekDay = { date: Date; future: boolean; today: boolean; pct: number; done: number; scheduled: number }
export function WeekPanel({ week }: { week: WeekDay[] }) {
  const doneAll = week.reduce((a, d) => a + d.done, 0)
  const schedAll = week.filter((d) => !d.future).reduce((a, d) => a + d.scheduled, 0)
  return (
    <Card className="c-week feature" i={3} label="This week">
      <div className="card-head">
        <div>
          <p className="eyebrow">This week</p>
          <h2 className="card-title"><Num value={schedAll ? (doneAll / schedAll) * 100 : 0} suffix="%" /> kept so far</h2>
        </div>
        <span className="tag num">{doneAll} of {schedAll}</span>
      </div>
      <div className="bars" role="list">
        {week.map((d, i) => (
          <div
            key={i} className={`bar ${d.today ? 'is-today' : ''} ${d.future ? 'is-future' : ''}`} role="listitem"
            aria-label={`${fmt.long(d.date)}: ${d.future ? 'upcoming' : `${d.done} of ${d.scheduled}`}`}
          >
            <div className="bar-track">
              {!d.future && (
                <motion.div
                  className="bar-fill"
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(d.pct * 100, d.scheduled ? 4 : 0)}%` }}
                  transition={{ ...SPRING.settle, delay: 0.2 + i * 0.035 }}
                />
              )}
            </div>
            <span className="bar-day">{DOW_LETTER[d.date.getDay()]}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

/* ================= Consistency ================= */
export function ConsistencyPanel({ pct, done, scheduled, perfect, streak, monthName }: {
  pct: number; done: number; scheduled: number; perfect: number; streak: number; monthName: string
}) {
  return (
    <Card className="c-cons feature" i={1} label="Month consistency">
      <div className="cons">
        <Ring value={pct} size={144} stroke={11} label={`${Math.round(pct * 100)} percent of scheduled checks done in ${monthName}`}>
          <span className="ring-lg"><Num value={pct * 100} suffix="%" /></span>
          <span className="ring-cap num">{done} of {scheduled}</span>
        </Ring>
        <div className="cons-side">
          <p className="eyebrow">{monthName} consistency</p>
          <dl className="facts">
            <div>
              <dt>Showing up</dt>
              <dd><Num value={streak} /> <small>{streak === 1 ? 'day' : 'days'} in a row</small></dd>
            </div>
            <div>
              <dt>Full days</dt>
              <dd><Num value={perfect} /> <small>everything ticked</small></dd>
            </div>
          </dl>
        </div>
      </div>
    </Card>
  )
}

/* ================= Month grid ================= */
export function MonthGrid({ data, y, m, now, ix, onToggle, onEdit, onAdd, stats }: {
  data: Data; y: number; m: number; now: Date; stats: HabitStat[]; ix: Index
  onToggle: (id: string, k: string, e?: { currentTarget: Element }) => void
  onEdit: (h: Habit, e: { currentTarget: Element }) => void
  onAdd: (e: { currentTarget: Element }) => void
}) {
  const dim = new Date(y, m + 1, 0).getDate()
  const todayK = keyOf(now)
  const days = useMemo(() => Array.from({ length: dim }, (_, i) => new Date(y, m, i + 1)), [y, m, dim])
  const prefix = `${y}-${pad(m + 1)}-`
  const scroller = useRef<HTMLDivElement>(null)
  const visible = data.habits.filter((h) => !h.archived)

  // Centre today the first time the grid is really on screen (it can mount behind a tab).
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let done = false
    const ro = new ResizeObserver(() => {
      if (done || !el.clientWidth) return
      done = true
      const t = el.querySelector<HTMLElement>('.mg-head.is-today')
      if (t && el.scrollWidth > el.clientWidth) el.scrollLeft = t.offsetLeft - el.clientWidth * 0.62
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [y, m, visible.length > 0])

  return (
    <Card className="c-grid" i={1} label="Month grid">
      <div className="card-head">
        <div>
          <p className="eyebrow">{fmt.month(y, m)} {y}</p>
          <h2 className="card-title">Every check, every day</h2>
        </div>
        <button className="btn btn--ghost" onClick={onAdd}><Plus width={17} height={17} /> Habit</button>
      </div>
      {visible.length === 0 ? (
        <ShappoSays act="water">Your month grows here once you have a habit.</ShappoSays>
      ) : (
        <div className="mg-scroll" ref={scroller}>
          <div className="mg" style={{ ['--n' as string]: dim }}>
            <div className="mg-corner" />
            {days.map((d) => {
              const k = keyOf(d)
              return (
                <div key={k} className={`mg-head ${k === todayK ? 'is-today' : ''} ${d.getDay() % 6 === 0 ? 'is-wkend' : ''}`}>
                  <span>{DOW_LETTER[d.getDay()]}</span><b className="num">{d.getDate()}</b>
                </div>
              )
            })}
            <div className="mg-tail-h">Done</div>

            {visible.map((h) => {
              const st = stats.find((s) => s.habit.id === h.id)
              // Read straight off this habit's own day set rather than scanning the month.
              const hits = ix.get(h.id)
              const doneDays = hits
                ? [...hits].filter((k) => k.startsWith(prefix)).map((k) => +k.slice(8)).sort((a, b) => a - b).join(',')
                : ''
              return (
                <GridRow
                  key={h.id} h={h} days={days} todayK={todayK} doneDays={doneDays}
                  onToggle={onToggle} onEdit={onEdit} pct={st?.pct ?? 0}
                />
              )
            })}
          </div>
        </div>
      )}
      <div className="legend" aria-hidden="true">
        <span><i className="c done" /> Done</span>
        <span><i className="c miss" /> Missed</span>
        <span><i className="c off" /> Rest day</span>
      </div>
    </Card>
  )
}

/** Memoised so one tap repaints one row, not the whole month. */
const GridRow = memo(function GridRow({ h, days, todayK, doneDays, onToggle, onEdit, pct }: {
  h: Habit; days: Date[]; todayK: string; doneDays: string; pct: number
  onToggle: (id: string, k: string, e?: { currentTarget: Element }) => void
  onEdit: (h: Habit, e: { currentTarget: Element }) => void
}) {
  const doneSet = useMemo(() => new Set(doneDays.split(',')), [doneDays])
  return (
    <>
      <button className="mg-name" onClick={(e) => onEdit(h, e)} title={`${h.name}, ${describeDays(h.days)}`}>
        <span className="mg-icon"><Glyph icon={h.icon} size={17} /></span>
        <span className="mg-label">{h.name}</span>
      </button>
      {days.map((d) => {
        const k = keyOf(d)
        const sched = scheduledOn(h, d.getDay(), k)
        const future = k > todayK
        const done = doneSet.has(String(d.getDate()))
        const isToday = k === todayK
        const cls = !sched ? 'off' : done ? 'done' : future ? 'fut' : isToday ? 'open' : 'miss'
        const wk = d.getDay() % 6 === 0 ? 'is-wkend' : ''
        if (!sched || future) {
          return <div key={k} className={`mg-cell ${isToday ? 'is-today' : ''} ${wk}`}><span className={`c ${cls}`} /></div>
        }
        return (
          <div key={k} className={`mg-cell ${isToday ? 'is-today' : ''} ${wk}`}>
            <button
              className={`c ${cls}`} onClick={(e) => onToggle(h.id, k, e)} aria-pressed={done}
              aria-label={`${h.name}, ${fmt.short(d)}${done ? ', done' : ''}`}
            >
              {done && <Check width={12} height={12} strokeWidth={3.4} />}
            </button>
          </div>
        )
      })}
      <div className="mg-tail num">{Math.round(pct * 100)}%</div>
    </>
  )
})

/* ================= Trend ================= */
export function TrendPanel({ series, y, m }: { series: (number | null)[]; y: number; m: number }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const H = Math.max(186, Math.min(h, 330)), T = 14, B = 26, L = 4, R = 4
  const n = series.length

  const pts = useMemo(
    () => series
      .map((v, i) => (v == null ? null : {
        i, v,
        x: L + (i * (w - L - R)) / Math.max(n - 1, 1),
        y: T + (1 - v) * (H - T - B),
      }))
      .filter((p): p is { i: number; v: number; x: number; y: number } => !!p),
    [series, w, H, n],
  )

  const path = useMemo(() => {
    if (pts.length < 2) return ''
    const clamp = (v: number) => Math.max(T, Math.min(H - B, v))
    let d = `M${pts[0].x},${pts[0].y}`
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
      d += ` C${p1.x + (p2.x - p0.x) / 6},${clamp(p1.y + (p2.y - p0.y) / 6)} ${p2.x - (p3.x - p1.x) / 6},${clamp(p2.y - (p3.y - p1.y) / 6)} ${p2.x},${p2.y}`
    }
    return d
  }, [pts, H])

  const area = path ? `${path} L${pts[pts.length - 1].x},${H - B} L${pts[0].x},${H - B} Z` : ''
  const avg = pts.length ? pts.reduce((a, p) => a + p.v, 0) / pts.length : 0
  const hp = hover != null ? pts.find((p) => p.i === hover) : null

  const onMove = (e: RPE<SVGSVGElement>) => {
    if (!pts.length) return
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left
    let best = pts[0]
    for (const p of pts) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p
    setHover(best.i)
  }

  return (
    <Card className="c-trend feature" i={2} label="Daily completion trend">
      <div className="card-head">
        <div>
          <p className="eyebrow">Daily completion</p>
          <h2 className="card-title">
            {hp
              ? <>{fmt.short(new Date(y, m, hp.i + 1))}, <span className="num">{Math.round(hp.v * 100)}%</span></>
              : <>Average <span className="num">{Math.round(avg * 100)}%</span></>}
          </h2>
        </div>
      </div>
      <div className="trend" ref={ref}>
        {pts.length < 2 ? (
          <p className="empty-line">The line starts after your second day of checks.</p>
        ) : w > 0 && (
          <svg
            width={w} height={H} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img"
            style={{ overflow: 'visible' }}
            aria-label={`Daily completion for ${fmt.month(y, m)}, average ${Math.round(avg * 100)} percent`}
          >
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" stopOpacity=".26" />
                <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((g) => (
              <g key={g}>
                <line x1={0} x2={w} y1={T + (1 - g) * (H - T - B)} y2={T + (1 - g) * (H - T - B)} className="grid-line" />
                <text x={w - 2} y={T + (1 - g) * (H - T - B) - 5} className="axis" textAnchor="end">{g * 100}%</text>
              </g>
            ))}
            {[1, 5, 10, 15, 20, 25, n].map((d) => (
              <text
                key={d} x={L + ((d - 1) * (w - L - R)) / Math.max(n - 1, 1)} y={H - 6} className="axis"
                textAnchor={d === 1 ? 'start' : d === n ? 'end' : 'middle'}
              >{d}</text>
            ))}
            <motion.path d={area} fill="url(#trendFill)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45, duration: 0.7 }} />
            <motion.path d={path} className="trend-line" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} />
            {hp && (
              <g>
                <line x1={hp.x} x2={hp.x} y1={T} y2={H - B} className="hover-line" />
                <circle cx={hp.x} cy={hp.y} r={5} className="hover-dot" />
              </g>
            )}
          </svg>
        )}
      </div>
    </Card>
  )
}

/* ================= Ranked habits ================= */
export function TopPanel({ stats, monthName, onEdit }: {
  stats: HabitStat[]; monthName: string; onEdit: (h: Habit, e: { currentTarget: Element }) => void
}) {
  const ranked = [...stats]
    .filter((s) => s.scheduled > 0 && !s.habit.archived)
    .sort((a, b) => b.pct - a.pct || b.done - a.done)
  return (
    <Card className="c-top" i={3} label="Habits ranked">
      <div className="card-head">
        <div>
          <p className="eyebrow">{monthName}</p>
          <h2 className="card-title">Habits, best first</h2>
        </div>
      </div>
      {ranked.length === 0 ? (
        <p className="empty-line">Rankings appear once a habit has a scheduled day.</p>
      ) : (
        <ol className="toplist">
          {ranked.map((s, i) => (
            <li key={s.habit.id}>
              <button className="top-row" onClick={(e) => onEdit(s.habit, e)}>
                <span className="top-icon"><Glyph icon={s.habit.icon} /></span>
                <span className="top-name">{s.habit.name}</span>
                <span className="num top-pct">{Math.round(s.pct * 100)}%</span>
                <span className="top-bar" aria-hidden="true">
                  <motion.i
                    initial={{ width: 0 }} animate={{ width: `${s.pct * 100}%` }}
                    transition={{ ...SPRING.settle, delay: 0.3 + i * 0.04 }}
                  />
                </span>
                <span className="num top-frac">{s.streak > 2 ? `${s.streak} in a row` : `${s.done}/${s.scheduled}`}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}
