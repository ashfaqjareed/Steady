import { addDays, daysInMonth, keyOf, startOfWeek } from './date'
import type { Data, Habit } from './model'

/**
 * logs are stored day → [habitId], which is the right shape on disk but the
 * wrong one to read: every lookup was scanning an array, and a month view does
 * that tens of thousands of times. This flips it once per change into
 * habitId → Set(dayKey), so every question below is an O(1) hit.
 */
export type Index = Map<string, Set<string>>

export function buildIndex(logs: Data['logs']): Index {
  const m: Index = new Map()
  for (const k in logs) {
    for (const id of logs[k]) {
      let s = m.get(id)
      if (!s) { s = new Set(); m.set(id, s) }
      s.add(k)
    }
  }
  return m
}

export const isDoneIx = (ix: Index, id: string, k: string) => ix.get(id)?.has(k) === true
export const isDone = (data: Data, id: string, k: string) => !!data.logs[k]?.includes(id)
export const activeHabits = (data: Data) => data.habits.filter((h) => !h.archived)

/** Scheduled on this weekday, and on or after the day the habit was created. */
export const scheduledOn = (h: Habit, dow: number, k: string) =>
  !h.archived && h.days.includes(dow) && k >= h.created
export const isScheduled = (h: Habit, d: Date) => scheduledOn(h, d.getDay(), keyOf(d))

export function dayScore(data: Data, d: Date, ix: Index) {
  const k = keyOf(d)
  const dow = d.getDay()
  let s = 0, c = 0
  for (const h of data.habits) {
    if (!scheduledOn(h, dow, k)) continue
    s++
    if (isDoneIx(ix, h.id, k)) c++
  }
  return { scheduled: s, done: c, pct: s ? c / s : 0 }
}

export type HabitStat = { habit: Habit; done: number; scheduled: number; pct: number; streak: number }

/** Consecutive scheduled days, counting back, that this habit was checked. */
export function habitStreak(ix: Index, h: Habit, now: Date) {
  const hits = ix.get(h.id)
  if (!hits?.size) return 0
  let d = now
  let n = 0
  let guard = 0
  if (scheduledOn(h, d.getDay(), keyOf(d)) && !hits.has(keyOf(d))) d = addDays(d, -1)
  while (guard++ < 1200) {
    const k = keyOf(d)
    if (k < h.created) break
    if (scheduledOn(h, d.getDay(), k)) {
      if (!hits.has(k)) break
      n++
    }
    d = addDays(d, -1)
  }
  return n
}

export function monthStats(data: Data, y: number, m: number, now: Date, ix: Index) {
  const dim = daysInMonth(y, m)
  const todayK = keyOf(now)
  const per = new Map<string, { done: number; scheduled: number }>()
  for (const h of data.habits) per.set(h.id, { done: 0, scheduled: 0 })
  let S = 0, C = 0, perfect = 0
  const series: (number | null)[] = []
  for (let day = 1; day <= dim; day++) {
    const d = new Date(y, m, day)
    const k = keyOf(d)
    if (k > todayK) { series.push(null); continue }
    const dow = d.getDay()
    let s = 0, c = 0
    for (const h of data.habits) {
      if (!scheduledOn(h, dow, k)) continue
      const p = per.get(h.id)!
      s++; p.scheduled++
      if (isDoneIx(ix, h.id, k)) { c++; p.done++ }
    }
    S += s; C += c
    if (s && c === s) perfect++
    // Today is still in progress: plot it once something is checked, so the line
    // doesn't dive to zero every morning.
    series.push(s && (k !== todayK || c > 0) ? c / s : null)
  }
  const habits: HabitStat[] = data.habits.map((habit) => {
    const p = per.get(habit.id)!
    return { habit, ...p, pct: p.scheduled ? p.done / p.scheduled : 0, streak: habitStreak(ix, habit, now) }
  })
  return { dim, scheduled: S, done: C, pct: S ? C / S : 0, series, habits, perfect }
}

/** Days in a row with at least one habit checked. Today counts once it has a check. */
export function showingUpStreak(data: Data, now: Date) {
  let d = now
  if (!data.logs[keyOf(d)]?.length) d = addDays(d, -1)
  let n = 0
  while (data.logs[keyOf(d)]?.length && n < 3650) { n++; d = addDays(d, -1) }
  return n
}

export function bestStreak(data: Data) {
  const keys = Object.keys(data.logs).filter((k) => data.logs[k].length).sort()
  let best = 0, run = 0, prev: string | null = null
  for (const k of keys) {
    run = prev && (Date.parse(k) - Date.parse(prev)) / 86_400_000 === 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = k
  }
  return best
}

export function lifetime(data: Data, now: Date) {
  let checks = 0
  let days = 0
  for (const k in data.logs) { checks += data.logs[k].length; if (data.logs[k].length) days++ }
  return { checks, days, best: bestStreak(data), current: showingUpStreak(data, now) }
}

export function weekScores(data: Data, now: Date, weekStart: 0 | 1, ix: Index) {
  const first = startOfWeek(now, weekStart)
  const todayK = keyOf(now)
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(first, i)
    return { date: d, future: keyOf(d) > todayK, today: keyOf(d) === todayK, ...dayScore(data, d, ix) }
  })
}

/**
 * The most recent finished day that had habits scheduled and none ticked.
 * Drives the "what happened yesterday?" nudge, looking back at most two weeks.
 */
export function lastMissedDay(data: Data, now: Date, ix: Index): Date | null {
  for (let i = 1; i <= 14; i++) {
    const d = addDays(now, -i)
    const { scheduled, done } = dayScore(data, d, ix)
    if (scheduled > 0 && done === 0) return d
  }
  return null
}

/** Rolling 30-day completion: a calmer headline than "this month" on day two. */
export function rolling(data: Data, now: Date, ix: Index, days = 30) {
  let s = 0, c = 0
  for (let i = 0; i < days; i++) {
    const r = dayScore(data, addDays(now, -i), ix)
    s += r.scheduled; c += r.done
  }
  return { scheduled: s, done: c, pct: s ? c / s : 0 }
}

export type Achievement = { id: string; label: string; detail: string; earned: boolean; progress: number }

export function achievements(data: Data, now: Date, ix: Index): Achievement[] {
  const lt = lifetime(data, now)
  let perfect = 0
  for (const k in data.logs) {
    const d = new Date(`${k}T00:00:00`)
    const r = dayScore(data, d, ix)
    if (r.scheduled > 0 && r.done === r.scheduled) perfect++
  }
  const mk = (id: string, label: string, detail: string, have: number, need: number): Achievement => ({
    id, label, detail, earned: have >= need, progress: Math.min(1, need ? have / need : 0),
  })
  return [
    mk('first', 'First check', 'Tick one habit', lt.checks, 1),
    mk('week', 'Seven days', 'Show up seven days in a row', lt.best, 7),
    mk('month', 'Thirty days', 'Show up thirty days in a row', lt.best, 30),
    mk('hundred', 'Century', 'Log one hundred checks', lt.checks, 100),
    mk('flawless', 'Flawless five', 'Five days with every habit done', perfect, 5),
    mk('devoted', 'Devoted', 'Five hundred checks', lt.checks, 500),
  ]
}
