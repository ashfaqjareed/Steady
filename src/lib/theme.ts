export type ThemeMode = 'auto' | 'light' | 'dark'
export type AccentId = 'lime' | 'amber' | 'coral' | 'ocean' | 'mint' | 'iris'

export const ACCENTS: { id: AccentId; label: string; dark: string; light: string; ink: string }[] = [
  { id: 'lime', label: 'Lime', dark: '#d4f64d', light: '#4c6407', ink: '#1b2614' },
  { id: 'amber', label: 'Amber', dark: '#ffc24d', light: '#8a5200', ink: '#1a1203' },
  { id: 'coral', label: 'Coral', dark: '#ff8e6e', light: '#a23c1c', ink: '#1f0c06' },
  { id: 'ocean', label: 'Ocean', dark: '#6ec8ff', light: '#0b5f8f', ink: '#04131d' },
  { id: 'mint', label: 'Mint', dark: '#6ef0c2', light: '#067055', ink: '#04170f' },
  { id: 'iris', label: 'Iris', dark: '#b3b9ff', light: '#3b41a8', ink: '#0b0d1f' },
]

const FALLBACK = ACCENTS[0]
export const accentOf = (id: AccentId) => ACCENTS.find((a) => a.id === id) ?? FALLBACK

/** Resolves 'auto' against the OS setting. */
export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode !== 'auto') return mode
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/**
 * Writes the theme to <html> as attributes plus the accent as custom properties.
 * Everything else in the stylesheet keys off these, so a switch is one style recalc.
 */
export function applyTheme(mode: ThemeMode, accent: AccentId) {
  const resolved = resolveTheme(mode)
  const a = accentOf(accent)
  const root = document.documentElement
  root.dataset.theme = resolved
  root.dataset.accent = accent
  // One fill everywhere, with two text shades: lime on white is unreadable, so
  // each surface in base.css picks the shade that has contrast on it.
  root.style.setProperty('--accent', a.dark)
  root.style.setProperty('--accent-ink', a.ink)
  root.style.setProperty('--accent-on-light', a.light)
  root.style.setProperty('--accent-on-dark', a.dark)
  root.style.colorScheme = resolved
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#1b2614' : '#cbd8b9')
  return resolved
}

export function watchSystemTheme(onChange: () => void) {
  try {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  } catch {
    return () => {}
  }
}

// Theme and accent are also mirrored outside the vault so the very first paint
// (splash + lock, before any passcode) already matches. They reveal nothing private.
const PREF = 'steady.look.v1'
export function readLook(): { theme: ThemeMode; accent: AccentId } {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF) || '{}')
    const theme: ThemeMode = raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'auto'
    const accent: AccentId = ACCENTS.some((a) => a.id === raw.accent) ? raw.accent : 'lime'
    return { theme, accent }
  } catch {
    return { theme: 'auto', accent: 'lime' }
  }
}
export function writeLook(theme: ThemeMode, accent: AccentId) {
  try { localStorage.setItem(PREF, JSON.stringify({ theme, accent })) } catch { /* private mode */ }
}
