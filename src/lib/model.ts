import { keyOf } from './date'
import { OUTFITS, type Outfit } from './shappo'
import type { AccentId, ThemeMode } from './theme'

export type Habit = {
  id: string
  name: string
  days: number[]
  created: string
  icon: string
  /** Optional note shown on the habit's own screen. */
  note?: string
  archived?: boolean
}

/** Something Shappo was asked to remember. Not a habit: it happens once. */
export type Task = {
  id: string
  text: string
  /** Day key it belongs to, or null for "whenever". */
  day: string | null
  /** "HH:MM" for a nudge, or null. */
  time: string | null
  /** Day key it was finished on, or null while it is open. */
  done: string | null
  created: string
}

export type Profile = {
  name: string
  /** A Shappo face ("s1" to "s6"), an emoji from older versions, or a data: URL for a picture the user picked. Stays inside the vault. */
  avatar: string | null
}

export const FOCUS_AREAS = [
  { id: 'fitness', label: 'Fitness', icon: '🏃' },
  { id: 'mind', label: 'Mind', icon: '🧘' },
  { id: 'sleep', label: 'Sleep', icon: '🌙' },
  { id: 'work', label: 'Deep work', icon: '🧠' },
  { id: 'learning', label: 'Learning', icon: '📚' },
  { id: 'food', label: 'Eating well', icon: '🍎' },
  { id: 'money', label: 'Money', icon: '🪙' },
  { id: 'creative', label: 'Making things', icon: '✍' },
] as const
export type FocusArea = (typeof FOCUS_AREAS)[number]['id']

/**
 * What signup asks. Deliberately flat and primitive-typed: each field becomes
 * one column when this moves to Postgres, with no translation layer in between.
 */
export type Onboarding = {
  done: boolean
  birthYear: number | null
  focusAreas: FocusArea[]
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete' | null
  fitnessGoal: 'lose' | 'maintain' | 'build' | 'endurance' | 'mobility' | null
  workoutDays: number | null
  trackCalories: boolean
  calorieTarget: number | null
  peakTime: 'early' | 'morning' | 'afternoon' | 'night' | null
  focusBlock: 25 | 45 | 90 | null
  wakeTarget: string | null
  sleepTarget: string | null
  /** Their own words for why they are here. Shown back to them when they wobble. */
  intention: string
}

export type Settings = {
  autoLock: 1 | 5 | 15 | 30
  theme: ThemeMode
  accent: AccentId
  weekStart: 0 | 1
  mascot: boolean
  mascotName: string
  /** What he wears. 'auto' follows the season. */
  outfit: Outfit | 'auto'
  haptics: boolean
  sound?: boolean
  motion: 'full' | 'calm'
  /** "HH:MM" for the daily nudge, or null for none. */
  reminder: string | null
  missedNudge: boolean
  backfillGate: 'off' | 'puzzle'
  lockOnBackground: boolean
  morningGame: boolean
}

export type Data = {
  v: 3
  profile: Profile
  onboarding: Onboarding
  habits: Habit[]
  logs: Record<string, string[]>
  tasks: Task[]
  settings: Settings
  /** Day keys where the morning warm-up was played. */
  warmups: string[]
}

export const uid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/
/** Ids are ours to mint, so anything outside this charset came from somewhere else. */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
/** Habits in use at once. Archived ones do not count, and keep their history. */
export const MAX_HABITS = 40
/** Everything kept, archived included. */
export const MAX_STORED = 400
export const MAX_NAME = 40
export const MAX_TASKS = 200
export const MAX_TASK_TEXT = 120
export const MAX_AVATAR_BYTES = 180_000

export const HABIT_ICONS = [
  '◎', '✦', '⚡', '🌙', '☀', '🏃', '💧', '📚', '🧘', '🛏', '🍎', '✍',
  '🎧', '🧊', '🚶', '💪', '🧠', '🌱', '🎯', '🕯', '🪙',
]

const DEFAULT_SETTINGS: Settings = {
  autoLock: 5,
  theme: 'auto',
  accent: 'lime',
  weekStart: 1,
  mascot: true,
  mascotName: 'Shappo',
  outfit: 'auto',
  haptics: true,
  sound: true,
  motion: 'full',
  reminder: null,
  missedNudge: true,
  backfillGate: 'puzzle',
  // Off by default: the idle timer plus a 45-second away-rule is enough for most
  // people, and locking on every app switch makes the app hostile to use.
  lockOnBackground: false,
  morningGame: true,
}

const str = (v: unknown, max: number, fallback = '') =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback

const pick = <T,>(v: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly unknown[]).includes(v) ? (v as T) : fallback

/** Same, but an unrecognised value means "not answered" rather than a default. */
const pickOrNull = <T,>(v: unknown, allowed: readonly T[]): T | null =>
  (allowed as readonly unknown[]).includes(v) ? (v as T) : null

/**
 * Every path into app state goes through here: stored vaults, imported backups, migrations.
 * Anything unrecognised is dropped rather than trusted, so a hand-edited backup can't
 * smuggle in extra keys, oversized strings, or references to habits that don't exist.
 */
export function normalize(raw: unknown): Data {
  const x = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>

  const seen = new Set<string>()
  const habits: Habit[] = (Array.isArray(x.habits) ? x.habits : [])
    .filter((h): h is Record<string, unknown> => !!h && typeof h === 'object' && !Array.isArray(h) && typeof h.name === 'string')
    .map((h) => (typeof h.id === 'string' && ID_RE.test(h.id) ? h : { ...h, id: uid() }))
    .filter((h) => !seen.has(h.id as string) && !!seen.add(h.id as string))
    .map((h) => {
      const days = Array.isArray(h.days)
        ? [...new Set(h.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))]
        : []
      const icon = typeof h.icon === 'string' ? [...h.icon].slice(0, 2).join('') : ''
      return {
        id: h.id as string,
        name: str(h.name, MAX_NAME, 'Untitled'),
        days: days.length ? days.sort() : [0, 1, 2, 3, 4, 5, 6],
        created: typeof h.created === 'string' && KEY_RE.test(h.created) ? h.created : keyOf(new Date()),
        icon: HABIT_ICONS.includes(icon) ? icon : HABIT_ICONS[0],
        ...(typeof h.note === 'string' && h.note.trim() ? { note: h.note.trim().slice(0, 160) } : {}),
        ...(h.archived === true ? { archived: true as const } : {}),
      }
    })
    .slice(0, MAX_STORED)
  // Past the limit a habit is archived rather than dropped: its history is somebody's.
  let active = 0
  for (const h of habits) if (!h.archived && ++active > MAX_HABITS) h.archived = true

  const ids = new Set(habits.map((h) => h.id))
  const logs: Record<string, string[]> = {}
  if (x.logs && typeof x.logs === 'object' && !Array.isArray(x.logs)) {
    for (const [k, v] of Object.entries(x.logs as Record<string, unknown>)) {
      if (!KEY_RE.test(k) || !Array.isArray(v) || Number.isNaN(Date.parse(k))) continue
      const list = [...new Set(v.filter((id): id is string => typeof id === 'string' && ids.has(id)))]
      if (list.length) logs[k] = list
    }
  }

  const s = (x.settings && typeof x.settings === 'object' ? x.settings : {}) as Record<string, unknown>
  const settings: Settings = {
    autoLock: pick(s.autoLock, [1, 5, 15, 30] as const, DEFAULT_SETTINGS.autoLock),
    theme: pick(s.theme, ['auto', 'light', 'dark'] as const, DEFAULT_SETTINGS.theme),
    accent: pick(s.accent, ['lime', 'amber', 'coral', 'ocean', 'mint', 'iris'] as const, DEFAULT_SETTINGS.accent),
    weekStart: pick(s.weekStart, [0, 1] as const, DEFAULT_SETTINGS.weekStart),
    mascot: s.mascot !== false,
    // 'Pip' was the old default, so it was never anyone's choice.
    mascotName: str(s.mascotName === 'Pip' ? '' : s.mascotName, 16, DEFAULT_SETTINGS.mascotName),
    outfit: pick(s.outfit, ['auto', ...OUTFITS.map((x) => x.id)] as const, DEFAULT_SETTINGS.outfit),
    haptics: s.haptics !== false,
    sound: s.sound !== false,
    motion: pick(s.motion, ['full', 'calm'] as const, DEFAULT_SETTINGS.motion),
    reminder: typeof s.reminder === 'string' && TIME_RE.test(s.reminder) ? s.reminder : null,
    missedNudge: s.missedNudge !== false,
    backfillGate: pick(s.backfillGate, ['off', 'puzzle'] as const, DEFAULT_SETTINGS.backfillGate),
    lockOnBackground: s.lockOnBackground === true,
    morningGame: s.morningGame !== false,
  }

  const p = (x.profile && typeof x.profile === 'object' ? x.profile : {}) as Record<string, unknown>
  const avatar = typeof p.avatar === 'string' ? p.avatar : null
  const profile: Profile = {
    name: str(p.name, 24),
    // Only inline images are kept: a remote URL in a restored backup would phone out on render.
    avatar: avatar && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(avatar) && avatar.length < MAX_AVATAR_BYTES
      ? avatar
      : avatar && [...avatar].length <= 2 && !avatar.includes(':')
        ? avatar
        : null,
  }

  const warmups = (Array.isArray(x.warmups) ? x.warmups : [])
    .filter((k): k is string => typeof k === 'string' && KEY_RE.test(k))
    .slice(-400)

  const o = (x.onboarding && typeof x.onboarding === 'object' ? x.onboarding : {}) as Record<string, unknown>
  const thisYear = new Date().getFullYear()
  const areaIds = FOCUS_AREAS.map((a) => a.id) as readonly string[]
  const num = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null
  const onboarding: Onboarding = {
    done: o.done === true,
    birthYear: num(o.birthYear, 1900, thisYear - 5),
    focusAreas: Array.isArray(o.focusAreas)
      ? [...new Set(o.focusAreas.filter((a): a is FocusArea => typeof a === 'string' && areaIds.includes(a)))].slice(0, 8)
      : [],
    activityLevel: pickOrNull(o.activityLevel, ['sedentary', 'light', 'moderate', 'active', 'athlete'] as const),
    fitnessGoal: pickOrNull(o.fitnessGoal, ['lose', 'maintain', 'build', 'endurance', 'mobility'] as const),
    workoutDays: num(o.workoutDays, 0, 7),
    trackCalories: o.trackCalories === true,
    calorieTarget: num(o.calorieTarget, 800, 6000),
    peakTime: pickOrNull(o.peakTime, ['early', 'morning', 'afternoon', 'night'] as const),
    focusBlock: pickOrNull(o.focusBlock, [25, 45, 90] as const),
    wakeTarget: typeof o.wakeTarget === 'string' && TIME_RE.test(o.wakeTarget) ? o.wakeTarget : null,
    sleepTarget: typeof o.sleepTarget === 'string' && TIME_RE.test(o.sleepTarget) ? o.sleepTarget : null,
    intention: str(o.intention, 180),
  }

  const isDay = (v: unknown): v is string => typeof v === 'string' && KEY_RE.test(v) && !Number.isNaN(Date.parse(v))
  const taskIds = new Set<string>()
  const allTasks: Task[] = (Array.isArray(x.tasks) ? x.tasks : [])
    .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object' && !Array.isArray(t) && typeof t.text === 'string' && !!t.text.trim())
    .map((t) => ({
      id: typeof t.id === 'string' && ID_RE.test(t.id) ? t.id : uid(),
      text: str(t.text, MAX_TASK_TEXT),
      day: isDay(t.day) ? t.day : null,
      time: typeof t.time === 'string' && TIME_RE.test(t.time) ? t.time : null,
      done: isDay(t.done) ? t.done : null,
      created: isDay(t.created) ? t.created : keyOf(new Date()),
    }))
    .filter((t) => !taskIds.has(t.id) && !!taskIds.add(t.id))
  // When the list is over its limit, finished ones make room before open ones do.
  const openTasks = allTasks.filter((t) => !t.done)
  const tasks = allTasks.length <= MAX_TASKS
    ? allTasks
    : [...openTasks, ...allTasks.filter((t) => t.done).reverse()].slice(0, MAX_TASKS)

  return { v: 3, profile, onboarding, habits, logs, tasks, settings, warmups }
}

/**
 * Turns the signup answers into a starting set of habits, so the first screen
 * is already theirs rather than a demo someone else filled in.
 */
export function habitsFrom(o: Onboarding, now = new Date()): Habit[] {
  const created = keyOf(now)
  const every = [0, 1, 2, 3, 4, 5, 6]
  const weekdays = [1, 2, 3, 4, 5]
  const out: { name: string; days: number[]; icon: string }[] = []
  const add = (name: string, days: number[], icon: string) => {
    if (!out.some((h) => h.name === name)) out.push({ name, days, icon })
  }

  // Spread the chosen workout days across the week rather than bunching them.
  const spread = (n: number) => {
    if (n <= 0) return []
    if (n >= 7) return every
    const picks = [1, 3, 5, 6, 2, 4, 0]
    return picks.slice(0, n).sort()
  }

  if (o.focusAreas.includes('fitness')) {
    const label =
      o.fitnessGoal === 'lose' ? 'Move for 40 minutes'
        : o.fitnessGoal === 'build' ? 'Strength session'
          : o.fitnessGoal === 'endurance' ? 'Run or ride'
            : o.fitnessGoal === 'mobility' ? 'Stretch and mobilise'
              : 'Train'
    add(label, spread(o.workoutDays ?? 3), '💪')
    add('Walk 8,000 steps', every, '🚶')
  }
  // Calorie tracking is offered to anyone on the fitness branch too, so it earns
  // a habit on its own rather than only when "Eating well" was picked.
  if (o.trackCalories && o.calorieTarget) add(`Stay under ${o.calorieTarget} kcal`, every, '🍎')
  if (o.focusAreas.includes('food')) {
    if (!o.trackCalories) add('Eat a real breakfast', every, '🍎')
    add('Drink 2L water', every, '💧')
  }
  if (o.focusAreas.includes('sleep')) {
    if (o.sleepTarget) add(`Lights out by ${o.sleepTarget}`, every, '🌙')
    if (o.wakeTarget) add(`Wake at ${o.wakeTarget}`, every, '☀')
    if (!o.sleepTarget && !o.wakeTarget) add('No screens after 22:30', every, '🌙')
  }
  if (o.focusAreas.includes('work')) {
    add(o.focusBlock ? `${o.focusBlock} minutes of deep work` : 'Deep work block', weekdays, '🧠')
    add('Plan tomorrow before closing', weekdays, '🎯')
  }
  if (o.focusAreas.includes('mind')) {
    add('Ten minutes of quiet', every, '🧘')
  }
  if (o.focusAreas.includes('learning')) {
    add('Read 20 pages', every, '📚')
  }
  if (o.focusAreas.includes('money')) {
    add('Log what I spent', every, '🪙')
  }
  if (o.focusAreas.includes('creative')) {
    add('Make something, however small', weekdays, '✍')
  }
  if (!out.length) {
    add('One thing that matters', every, '🎯')
    add('Walk 8,000 steps', every, '🚶')
  }

  return out.slice(0, 10).map((h) => ({ id: uid(), name: h.name, days: h.days, icon: h.icon, created }))
}

export function starterData(now = new Date()): Data {
  const created = keyOf(new Date(now.getFullYear(), now.getMonth(), 1))
  const every = [0, 1, 2, 3, 4, 5, 6]
  const weekdays = [1, 2, 3, 4, 5]
  const list: [string, number[], string][] = [
    ['Deep work', weekdays, '🧠'],
    ['Move for 30 min', [1, 3, 5, 6], '🏃'],
    ['Wake at 06:00', every, '☀'],
    ['Lights out by 23:00', every, '🌙'],
    ['Read 20 pages', every, '📚'],
    ['Drink 2L water', every, '💧'],
  ]
  return {
    ...normalize({}),
    habits: list.map(([name, days, icon]) => ({ id: uid(), name, days, created, icon })),
  }
}

/** Builds a first vault from what signup collected. */
export function dataFrom(profile: Profile, onboarding: Onboarding, now = new Date()): Data {
  const base = normalize({})
  return {
    ...base,
    profile: { name: str(profile.name, MAX_NAME), avatar: profile.avatar },
    onboarding: { ...onboarding, done: true },
    habits: habitsFrom(onboarding, now),
    settings: {
      ...base.settings,
      // Someone who told us when they wake wants the nudge near that hour.
      reminder: onboarding.wakeTarget ?? base.settings.reminder,
    },
  }
}
