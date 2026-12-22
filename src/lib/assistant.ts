import { addDays, DOW_SHORT, fmt, keyOf, pad } from './date'
import { MAX_HABITS, MAX_NAME, MAX_TASK_TEXT, MAX_TASKS, uid, type Data, type Habit, type Task } from './model'
import type { Act } from './shappo'
import { buildIndex, dayScore, isDoneIx, isScheduled, rolling, showingUpStreak } from './stats'

/* ============================================================
   What Shappo understands.

   This is a small set of patterns, not a language model, and it
   runs entirely on the phone: what someone types to him is as
   private as anything else in the vault, so it is never sent
   anywhere to be interpreted. He is a recorder. When he does not
   recognise a sentence he writes it down, and when he is asked
   something he cannot answer he says so.
   ============================================================ */

export type Reply = {
  say: string
  act: Act
  /** Applied to the data if present. The caller keeps the previous data for Undo. */
  apply?: (d: Data) => Data
}

const DAYS: [RegExp, number][] = [
  [/\bsun(day)?s?\b/i, 0], [/\bmon(day)?s?\b/i, 1], [/\btue(s|sday)?s?\b/i, 2], [/\bwed(nesday)?s?\b/i, 3],
  [/\bthu(r|rs|rsday)?s?\b/i, 4], [/\bfri(day)?s?\b/i, 5], [/\bsat(urday)?s?\b/i, 6],
]
const EVERY = [0, 1, 2, 3, 4, 5, 6]

/** Finds a clock time and returns it with the words that spelled it removed. */
export function takeTime(text: string): { time: string | null; rest: string } {
  const m =
    text.match(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i) ??
    text.match(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i) ??
    text.match(/\bat\s+(\d{1,2})\b(?!\s*(?:%|st|nd|rd|th|x))/i)
  if (!m) return { time: null, rest: text }
  let h = +m[1]
  const min = m[2] ? +m[2] : 0
  const mer = m[3]?.toLowerCase()
  if (mer) {
    if (h < 1 || h > 12) return { time: null, rest: text }
    h = (h % 12) + (mer === 'pm' ? 12 : 0)
  } else if (!m[2] && h >= 1 && h <= 7) h += 12 // "at 5" means the afternoon to nearly everyone
  if (h > 23 || min > 59) return { time: null, rest: text }
  return { time: `${pad(h)}:${pad(min)}`, rest: text.replace(m[0], ' ') }
}

/** Finds a single day: today, tomorrow, "in 3 days", "friday". */
export function takeDay(text: string, now: Date): { day: string | null; rest: string } {
  const cut = (re: RegExp, d: Date) => ({ day: keyOf(d), rest: text.replace(re, ' ') })
  const inN = text.match(/\bin\s+(\d{1,3})\s+(day|week)s?\b/i)
  if (inN) return cut(/\bin\s+\d{1,3}\s+(day|week)s?\b/i, addDays(now, +inN[1] * (/week/i.test(inN[2]) ? 7 : 1)))
  if (/\bday after tomorrow\b/i.test(text)) return cut(/\b(the\s+)?day after tomorrow\b/i, addDays(now, 2))
  if (/\b(tomorrow|tmrw|tmr)\b/i.test(text)) return cut(/\b(tomorrow|tmrw|tmr)( morning| evening| night| afternoon)?\b/i, addDays(now, 1))
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/i.test(text)) return cut(/\b(today|tonight|this (morning|afternoon|evening))\b/i, now)
  // Only a full weekday name, or a short one after "on": "sat" and "sun" are ordinary words too.
  const wd = text.match(/\b(?:(?:on|next|this|by)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i)
    ?? text.match(/\b(?:on|next|this|by)\s+(sun|mon|tue|wed|thu|fri|sat)\b/i)
  if (wd) {
    const n = DAYS.find(([re]) => re.test(wd[1]))![1]
    return { day: keyOf(addDays(now, ((n - now.getDay() + 7) % 7) || 7)), rest: text.replace(wd[0], ' ') }
  }
  return { day: null, rest: text }
}

/** "every day", "weekdays", "every mon and thu" → the days, or null if it is not a repeat. */
export function takeRepeat(text: string): { days: number[] | null; rest: string } {
  const all = /\b(every ?day|daily|each day|every (morning|evening|night))\b/i
  if (all.test(text)) return { days: EVERY, rest: text.replace(all, ' ') }
  const wk = /\b(?:on\s+|every\s+)?(weekdays?|weekends?)\b/i
  const w = text.match(wk)
  if (w) return { days: /end/i.test(w[1]) ? [0, 6] : [1, 2, 3, 4, 5], rest: text.replace(wk, ' ') }
  const name = '(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*'
  const each = new RegExp(`\\b(?:every|each)\\s+(${name}(?:\\s*(?:,|and|&)\\s*${name})*)`, 'i')
  const m = text.match(each)
  if (m) {
    const days = DAYS.filter(([re]) => re.test(m[1])).map(([, n]) => n)
    if (days.length) return { days: days.sort(), rest: text.replace(m[0], ' ') }
  }
  return { days: null, rest: text }
}

const tidy = (s: string) => {
  const t = s.replace(/\s+/g, ' ').replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '').replace(/\s+(at|on|by|for)$/i, '')
  return t ? t[0].toUpperCase() + t.slice(1) : ''
}

const STOP = new Set(['the', 'a', 'an', 'my', 'to', 'of', 'for', 'and', 'i', 'it', 'in', 'on', 'with', 'some'])
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((w) => !STOP.has(w)) ?? []

/** Share of the spoken words found in a name. Prefixes count, so "walk" finds "Walking". */
function score(said: string[], name: string) {
  if (!said.length) return 0
  const have = words(name)
  const hit = said.filter((w) => have.some((h) => h === w || (w.length > 2 && (h.startsWith(w) || w.startsWith(h) && h.length > 2)))).length
  return hit / said.length
}
function best<T>(said: string[], list: T[], nameOf: (t: T) => string): T | null {
  let top: T | null = null, s = 0
  for (const t of list) { const v = score(said, nameOf(t)); if (v > s) { s = v; top = t } }
  return s >= 0.5 ? top : null
}

/** Picks a mark for a new habit from what it is called. */
const HINTS: [RegExp, string][] = [
  [/water|drink|hydrat/i, '💧'], [/read|book|page|study|learn/i, '📚'], [/walk|steps/i, '🚶'], [/run|jog|cardio/i, '🏃'],
  [/gym|lift|strength|push.?up|workout|train/i, '💪'], [/meditat|breath|quiet|pray|yoga|stretch/i, '🧘'], [/sleep|bed|lights out/i, '🌙'],
  [/wake|morning/i, '☀'], [/write|journal|draw/i, '✍'], [/eat|breakfast|fruit|kcal|meal|vegetable/i, '🍎'], [/spend|save|money|budget/i, '🪙'],
  [/code|focus|deep work|work/i, '🧠'], [/music|practi[cs]e|listen/i, '🎧'], [/plant|garden|water the/i, '🌱'],
]
const markFor = (name: string) => HINTS.find(([re]) => re.test(name))?.[1] ?? '✦'

export const openTasks = (data: Data) => data.tasks.filter((t) => !t.done)
/** Due today, overdue, or not tied to a day. Timed ones first, then in the order they were told. */
export const tasksForToday = (data: Data, todayK: string) =>
  data.tasks
    .filter((t) => (t.done ? t.done === todayK : !t.day || t.day <= todayK))
    .sort((a, b) => Number(!!a.done) - Number(!!b.done) || (a.time ?? '99').localeCompare(b.time ?? '99'))

export const whenOf = (t: Task, now: Date) => {
  const todayK = keyOf(now)
  const day = !t.day ? '' : t.day === todayK ? 'Today' : t.day === keyOf(addDays(now, 1)) ? 'Tomorrow'
    : t.day < todayK ? `Since ${fmt.short(new Date(`${t.day}T00:00:00`))}` : fmt.medium(new Date(`${t.day}T00:00:00`))
  return [day, t.time].filter(Boolean).join(', ') || 'Whenever'
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function interpret(raw: string, data: Data, now = new Date()): Reply {
  const text = raw.trim().slice(0, 240)
  const todayK = keyOf(now)
  const ix = buildIndex(data.logs)
  const due = data.habits.filter((h) => isScheduled(h, now))
  const left = due.filter((h) => !isDoneIx(ix, h.id, todayK))
  const open = openTasks(data)

  if (!text) return { say: 'I am listening.', act: 'idle' }

  if (/^(hi|hey|hello|yo|salaam|salam|as+alamu? ?alai?kum|good (morning|afternoon|evening))\b[\s!.,]*(shappo)?[\s!.]*$/i.test(text)) {
    return { say: `Hello${data.profile.name ? `, ${data.profile.name}` : ''}. What shall I write down?`, act: 'wave' }
  }
  if (/^(thanks?|thank you|cheers|ty)\b/i.test(text)) return { say: 'Any time.', act: 'cheer' }
  if (/^help\b|what can you do|how do (i|you) (use|work)/i.test(text)) {
    return { say: 'Tell me a thing to remember, like "call mum tomorrow at 5pm". Say "read every day" for a new habit, or "done reading" to tick one. Ask "what is left" or "how am I doing".', act: 'write' }
  }

  if (/\b(what('?s| is)? (left|next|today|on|up)|to ?do today|my (list|day)|what do i have)\b/i.test(text)) {
    const todo = tasksForToday(data, todayK).filter((t) => !t.done)
    if (!left.length && !todo.length) return { say: due.length ? 'Nothing. Every habit is ticked and your list is clear.' : 'Nothing is planned for today.', act: 'cheer' }
    const names = [...left.map((h) => h.name), ...todo.map((t) => t.text)]
    return { say: `${plural(names.length, 'thing')} left: ${names.slice(0, 5).join(', ')}${names.length > 5 ? `, and ${names.length - 5} more` : ''}.`, act: 'write' }
  }

  if (/\b(how am i|my (streak|progress|stats|score)|how('?s| is) (it|my))\b/i.test(text)) {
    const r = rolling(data, now, ix, 30)
    const t = dayScore(data, now, ix)
    const s = showingUpStreak(data, now)
    if (!r.done) return { say: 'We are just starting. Tick one habit and I will have something to tell you.', act: 'think' }
    return { say: `${t.done} of ${t.scheduled} today, ${plural(s, 'day')} in a row, and ${Math.round(r.pct * 100)}% over the last 30 days.`, act: r.pct >= 0.6 ? 'cheer' : 'think' }
  }

  /* ---- forgetting something ---- */
  const drop = text.match(/^(?:delete|remove|forget|cancel|scrap)\s+(.+)$/i)
  if (drop) {
    const t = best(words(drop[1]), open, (x) => x.text)
    if (t) return { say: `Crossed out: ${t.text}.`, act: 'write', apply: (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== t.id) }) }
    // Habits carry history, so removing one stays a deliberate act on its own screen.
    if (best(words(drop[1]), data.habits, (h) => h.name)) return { say: 'That one is a habit, with its history. Open it from the Month page to archive or delete it.', act: 'think' }
    return { say: 'I cannot find that on your list.', act: 'think' }
  }

  /* ---- ticking something ---- */
  const did = text.match(/^(?:i(?:'ve| have)?\s+)?(?:just\s+)?(?:done|did|finished|completed?|tick(?:ed)?|check(?:ed)?(?: off)?)\s*(?:with\s+|my\s+)?(.*)$/i)
    ?? text.match(/^(.+?)\s+(?:is\s+)?(?:done|finished|completed)$/i)
  if (did) {
    const said = words(did[1])
    if (!said.length || /^(all|everything)$/i.test(did[1].trim())) {
      return { say: 'Which one? Say its name, like "done reading".', act: 'think' }
    }
    const h = best(said, left, (x) => x.name)
    const t = best(said, open, (x) => x.text)
    if (t && (!h || score(said, t.text) > score(said, h.name))) {
      return { say: `Done: ${t.text}.`, act: 'cheer', apply: (d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, done: todayK } : x)) }) }
    }
    if (h) {
      return {
        say: left.length === 1 ? `${h.name}, ticked. That was the last one.` : `${h.name}, ticked. ${left.length - 1} to go.`,
        act: 'cheer',
        apply: (d) => {
          const day = d.logs[todayK] ?? []
          return day.includes(h.id) ? d : { ...d, logs: { ...d.logs, [todayK]: [...day, h.id] } }
        },
      }
    }
    const already = best(said, due, (x) => x.name)
    if (already) return { say: `${already.name} is already ticked for today.`, act: 'cheer' }
    return { say: 'I cannot find that in today\'s habits or on your list.', act: 'think' }
  }

  // A question that got this far is not something he knows.
  if (/\?\s*$/.test(text) || /^(who|what|when|where|why|how|which|can|could|should|is|are|does|do you)\b/i.test(text)) {
    return { say: 'I cannot answer that one. I keep your habits and your list, and I can tell you how they are going.', act: 'think' }
  }

  /* ---- writing something down ---- */
  const lead = /^(?:please\s+)?(?:(?:can you\s+)?remind me (?:to|about)|remember (?:to|that)?|don'?t (?:let me )?forget (?:to)?|note(?: down)?(?: that)?:?|write down:?|record:?|add(?: a)?(?: new)?(?: (?:habit|task|reminder))?(?: (?:to|called|named))?:?|new (?:habit|task):?|i (?:need|want|have) to)\s+/i
  const asHabit = /\b(new|add(?: a)?(?: new)?) habit\b/i.test(text)
  const body = text.replace(lead, '')

  const rep = takeRepeat(body)
  if (rep.days || asHabit) {
    const clock = takeTime(rep.rest)
    const name = tidy(clock.time ? `${tidy(clock.rest)} at ${clock.time}` : clock.rest).slice(0, MAX_NAME)
    if (!name) return { say: 'A new habit. What is it called?', act: 'think' }
    if (data.habits.some((h) => !h.archived && h.name.toLowerCase() === name.toLowerCase())) return { say: `You already have ${name}.`, act: 'think' }
    if (data.habits.filter((h) => !h.archived).length >= MAX_HABITS) return { say: `You are at the limit of ${MAX_HABITS} habits. Archive one first.`, act: 'think' }
    const days = rep.days ?? EVERY
    const habit: Habit = { id: uid(), name, days, created: todayK, icon: markFor(name) }
    const when = days.length === 7 ? 'every day' : days.map((d) => DOW_SHORT[d]).join(', ')
    return { say: `New habit: ${name}, ${when}.`, act: 'water', apply: (d) => ({ ...d, habits: [...d.habits, habit] }) }
  }

  const clock = takeTime(body)
  const when = takeDay(clock.rest, now)
  const what = tidy(when.rest).slice(0, MAX_TASK_TEXT)
  if (!what) return { say: 'Remember what? Give me a few words.', act: 'think' }
  if (open.length >= MAX_TASKS) return { say: 'My notebook is full. Tick or remove a few things first.', act: 'think' }
  // A bare time means the next time that hour comes round.
  let day = when.day
  if (!day && clock.time) day = clock.time > `${pad(now.getHours())}:${pad(now.getMinutes())}` ? todayK : keyOf(addDays(now, 1))
  const task: Task = { id: uid(), text: what, day, time: clock.time, done: null, created: todayK }
  return {
    say: `Written down: ${what}${day || clock.time ? `. ${whenOf(task, now)}.` : '.'}`,
    act: 'write',
    apply: (d) => {
      // A full notebook makes room by letting go of the oldest finished thing.
      const full = d.tasks.length >= MAX_TASKS
      const old = full ? d.tasks.findIndex((t) => t.done) : -1
      return { ...d, tasks: [...d.tasks.filter((_, i) => i !== old), task] }
    },
  }
}
