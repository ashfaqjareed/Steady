import { Preferences } from '@capacitor/preferences'
import { keyOf } from './date'
import type { Data } from './model'
import { buildIndex, isDoneIx, scheduledOn, showingUpStreak } from './stats'

/* ============================================================
   The home-screen widget.

   A widget is drawn by the launcher, in another process, while
   the app is shut and the passcode is nowhere. It therefore
   cannot decrypt the vault — and should not be able to.

   So the app publishes a deliberately thin summary that is
   worth nothing to someone holding the phone: how many of
   today's habits are ticked, out of how many, and the
   showing-up streak. No habit names. No dates beyond today. No
   history. Someone glancing at a locked phone learns "4 of 6",
   which they would learn from the app icon's badge anyway.

   This is the one place in Steady where something leaves the
   vault in the clear, so it is kept as small as it can be while
   still being a useful widget.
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
}

export function summarise(data: Data, now = new Date()): WidgetSummary {
  const day = keyOf(now)
  const ix = buildIndex(data.logs)
  const dow = now.getDay()
  const due = data.habits.filter((h) => scheduledOn(h, dow, day))
  const done = due.filter((h) => isDoneIx(ix, h.id, day)).length
  return {
    done,
    total: due.length,
    streak: showingUpStreak(data, now),
    pct: due.length ? Math.round((done / due.length) * 100) : 0,
    at: Date.now(),
    day,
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
