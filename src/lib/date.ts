export const pad = (n: number) => String(n).padStart(2, '0')
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate()
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const startOfWeek = (d: Date, weekStart: 0 | 1 = 1) =>
  addDays(d, -((d.getDay() - weekStart + 7) % 7))
export const weekOrder = (weekStart: 0 | 1 = 1) =>
  Array.from({ length: 7 }, (_, i) => (i + weekStart) % 7)

export const DOW_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
export const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const fmt = {
  month: (y: number, m: number) => new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long' }),
  monthShort: (y: number, m: number) => new Date(y, m, 1).toLocaleDateString(undefined, { month: 'short' }),
  long: (d: Date) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
  medium: (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
  short: (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
  time: (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, ''),
  meridiem: (d: Date) => (d.toLocaleTimeString(undefined, { hour: 'numeric' }).match(/[AP]M/i)?.[0] ?? ''),
}

export function describeDays(days: number[], weekStart: 0 | 1 = 1): string {
  const s = [...days].sort().join('')
  if (s === '0123456') return 'Every day'
  if (s === '12345') return 'Weekdays'
  if (s === '06') return 'Weekends'
  return weekOrder(weekStart).filter((d) => days.includes(d)).map((d) => DOW_SHORT[d]).join(' · ')
}

/** The four moods of a day, used for greetings and for what the mascot is doing. */
export type Daypart = 'night' | 'morning' | 'afternoon' | 'evening'
export function daypart(d: Date): Daypart {
  const h = d.getHours()
  if (h < 5) return 'night'
  if (h < 12) return 'morning'
  if (h < 18) return 'afternoon'
  return h < 23 ? 'evening' : 'night'
}

export function greeting(d: Date, name?: string) {
  const part = daypart(d)
  const base =
    part === 'night' ? 'Still up' : part === 'morning' ? 'Good morning' : part === 'afternoon' ? 'Good afternoon' : 'Good evening'
  return name ? `${base}, ${name}` : base
}

/** "in 3 days" / "2 days ago" / "today", for streaks and nudges. */
export function relativeDays(from: Date, to: Date) {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  return Math.round((b - a) / 86_400_000)
}
