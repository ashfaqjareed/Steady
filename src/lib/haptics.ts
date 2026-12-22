let enabled = true
export const setHaptics = (on: boolean) => { enabled = on }

type Kind = 'tick' | 'tap' | 'select' | 'success' | 'warn' | 'error'
const PATTERN: Record<Kind, number | number[]> = {
  tick: 4,
  tap: 8,
  select: 12,
  success: [14, 40, 22],
  warn: [20, 60, 20],
  error: [30, 50, 30, 50, 60],
}

/** Vibration where the device has it; silently nothing where it doesn't (all desktops, all iPhones). */
export function haptic(kind: Kind = 'tap') {
  if (!enabled) return
  try { navigator.vibrate?.(PATTERN[kind]) } catch { /* unsupported */ }
}
