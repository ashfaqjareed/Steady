import { Preferences } from '@capacitor/preferences'
import { addDays, keyOf } from './date'
import type { Data } from './model'
import { OUTFITS, seasonal } from './shappo'
import { bestStreak, buildIndex, dayScore, showingUpStreak } from './stats'
import { accentOf } from './theme'

/* ============================================================
   The home-screen widget.

   A widget is drawn by the launcher, in another process, while
   the app is shut and the passcode is nowhere. It therefore
   cannot decrypt the vault — and should not be able to.

   So the app publishes a thin note of numbers: how many of today's
   habits are ticked, the run of days, and how much of each recent day
   was kept. No habit, task or name is in it. Somebody holding the
   phone learns "4 of 6 today", which is what the widget shows anyway.

   This is the one place in Steady where something leaves the vault in
   the clear, so nothing with a name may ever be added to it.
   ============================================================ */

const KEY = 'steady.widget.v1'

export type WidgetSummary = {
  done: number
  total: number
  streak: number
  /** 0–100, pre-computed so the widget does no arithmetic. */
  pct: number
  /** Epoch ms, so a stale widget can say so rather than lie. */
  at: number
  /** Today's key, so the widget knows the numbers are for today. */
  day: string
  /** The longest run of days so far. */
  best: number
  /** How much of each of the last 26 weeks' days was kept, 0 to 100, or -1 where nothing was due. Today is last. */
  days: number[]
  /** The colour picked in settings, and which hat he has on. */
  accent: string
  outfit: number
}
const WEEKS = 26

export function summarise(data: Data, now = new Date()): WidgetSummary {
  const ix = buildIndex(data.logs)
  const today = dayScore(data, now, ix)
  const s = data.settings
  return {
    done: today.done,
    total: today.scheduled,
    streak: showingUpStreak(data, now),
    pct: Math.round(today.pct * 100),
    at: Date.now(),
    day: keyOf(now),
    best: bestStreak(data),
    days: Array.from({ length: WEEKS * 7 }, (_, i) => {
      const d = dayScore(data, addDays(now, i + 1 - WEEKS * 7), ix)
      return d.scheduled ? Math.round(d.pct * 100) : -1
    }),
    accent: accentOf(s.accent).dark,
    outfit: OUTFITS.findIndex((o) => o.id === (s.outfit === 'auto' ? seasonal(now) : s.outfit)),
  }
}

const isNative = () =>
  typeof window !== 'undefined' &&
  // Capacitor sets this on the native WebView only; on the web it is absent.
  !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor?.isNativePlatform?.()

/** Writes the summary where the Android widget can read it. A no-op on the web. */
export async function publishWidget(data: Data, now = new Date()) {
  if (!isNative()) return
  try {
    await Preferences.set({ key: KEY, value: JSON.stringify(summarise(data, now)) })
  } catch {
    // A widget that fails to update is a cosmetic problem. It must never be
    // able to take the app down with it.
  }
}

/** Clears the summary — on erase, and on lock if the user asked for that. */
export async function clearWidget() {
  if (!isNative()) return
  try { await Preferences.remove({ key: KEY }) } catch { /* see above */ }
}
