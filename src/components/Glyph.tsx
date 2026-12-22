import type { ReactNode } from 'react'

/**
 * Habit marks. The vault stores a short symbol per habit (it always has, so old
 * backups keep working); this turns that symbol into a drawn icon, so the same
 * habit looks the same on every phone instead of borrowing its emoji font.
 */
const ICONS: Record<string, { label: string; d: ReactNode }> = {
  '◎': { label: 'Target ring', d: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></> },
  '✦': { label: 'Star', d: <path d="M12 3.5l2.2 6.3 6.3 2.2-6.3 2.2L12 20.500l-2.2-6.3L3.500 12l6.300-2.200z" /> },
  '⚡': { label: 'Bolt', d: <path d="M13 3L5.500 13.500H12L11 21l7.500-10.500H12z" /> },
  '🌙': { label: 'Moon', d: <path d="M20 14.500A8.500 8.500 0 1 1 9.500 4 6.800 6.800 0 0 0 20 14.500z" /> },
  '☀': { label: 'Sun', d: <><circle cx="12" cy="12" r="4" /><path d="M12 2.500v2M12 19.500v2M4.600 4.600L6 6M18 18l1.400 1.400M2.500 12h2M19.500 12h2M4.600 19.400L6 18M18 6l1.400-1.400" /></> },
  '🏃': { label: 'Running', d: <><circle cx="14.500" cy="4.500" r="1.800" /><path d="M7 9.500l4-2 3 2-2.500 4.500 3.500 2.500-1 4.500M11.500 14L8.500 17.500H5M14 9.500l1.800 2 2.700-.5" /></> },
  '💧': { label: 'Water', d: <path d="M12 3.500s6 6.600 6 10.800a6 6 0 0 1-12 0C6 10.100 12 3.500 12 3.500z" /> },
  '📚': { label: 'Book', d: <><path d="M12 6.500C10.300 5.300 7.500 4.800 4 5v13c3.500-.2 6.300.3 8 1.500 1.700-1.200 4.500-1.700 8-1.500V5c-3.500-.2-6.300.3-8 1.500z" /><path d="M12 6.500v13" /></> },
  '🧘': { label: 'Stillness', d: <><circle cx="12" cy="5" r="2" /><path d="M12 9v5M12 10l-4.500 4M12 10l4.500 4M4.500 18.500c2.500 1.300 5 .5 7.500-1.500 2.500 2 5 2.800 7.500 1.500" /></> },
  '🛏': { label: 'Bed', d: <path d="M3.500 18.500v-12M3.500 15.500h17v3M20.500 15.500V12a2.500 2.500 0 0 0-2.500-2.500h-7.500v6M7 12.300a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z" /> },
  '🍎': { label: 'Food', d: <><path d="M12 8c-1.500-1.300-6.500-1.500-6.500 4.200 0 4 2.700 7.800 4.500 7.800 1 0 1.200-.5 2-.5s1 .5 2 .5c1.800 0 4.500-3.800 4.500-7.800C18.500 6.500 13.500 6.700 12 8z" /><path d="M12 8c0-2 .8-3.700 2.500-4.500" /></> },
  '✍': { label: 'Pencil', d: <path d="M4 20l1-4.500L16 4.500a2 2 0 0 1 2.800 0l.7.700a2 2 0 0 1 0 2.800L8.500 19zM14 6.500l3.500 3.500" /> },
  '🎧': { label: 'Headphones', d: <><path d="M4.500 15v-2.500a7.500 7.500 0 0 1 15 0V15" /><rect x="3.500" y="14" width="4" height="6" rx="1.800" /><rect x="16.500" y="14" width="4" height="6" rx="1.800" /></> },
  '🧊': { label: 'Ice', d: <path d="M12 3.500l7.500 4.200v8.600L12 20.500l-7.500-4.200V7.700zM4.500 7.700L12 12l7.500-4.300M12 12v8.500" /> },
  '🚶': { label: 'Steps', d: <><path d="M8.500 4C6.500 4 6 6.500 6.300 8.500c.2 1.300.7 2.500.7 3.500h3.500c.3-1.300.8-2.500.8-4 0-2-.8-4-2.800-4zM7 14.500h3.500a1.750 1.750 0 1 1-3.500 0z" /><path d="M15.500 8c2 0 2.500 2.500 2.200 4.500-.2 1.300-.7 2-.7 3h-3.500c-.3-1.200-.8-2-.8-3.500 0-2 .8-4 2.800-4zM17 18h-3.500a1.750 1.750 0 1 0 3.500 0z" /></> },
  '💪': { label: 'Dumbbell', d: <path d="M8.500 12h7M6 7.500v9M8.500 6v12M15.500 6v12M18 7.500v9M3.500 10.500v3M20.500 10.500v3" /> },
  '🧠': { label: 'Deep work', d: <><path d="M12 5a3 3 0 0 0-5.500 1.500A3.200 3.200 0 0 0 4.500 12 3.200 3.200 0 0 0 7 17.200 2.700 2.700 0 0 0 12 18z" /><path d="M12 5a3 3 0 0 1 5.500 1.500 3.200 3.200 0 0 1 2 5.500 3.200 3.200 0 0 1-2.500 5.200A2.700 2.700 0 0 1 12 18M8 10.500c1 0 1.800.6 2 1.500M16 10.500c-1 0-1.800.6-2 1.500" /></> },
  '🌱': { label: 'Sprout', d: <path d="M12 20.500V12M12 13c0-3.500-2.500-5.500-7.500-5.500C4.500 11.500 7 13 12 13zM12 11c0-4 2.500-6.500 7.500-6.500 0 4.500-2.500 6.500-7.500 6.500z" /> },
  '🎯': { label: 'Aim', d: <><circle cx="11" cy="13" r="7.500" /><circle cx="11" cy="13" r="3" /><path d="M11 13l6-6M17 7V4l3-1M17 7h3l1-3" /></> },
  '🕯': { label: 'Candle', d: <path d="M8.500 11.500h7v9h-7zM12 11.500V9M12 3.500s2 2 2 3.500a2 2 0 0 1-4 0c0-1.500 2-3.500 2-3.500zM6 20.500h12" /> },
  '🪙': { label: 'Coins', d: <><ellipse cx="12" cy="6.500" rx="7" ry="3" /><path d="M5 6.500v5.500c0 1.700 3.100 3 7 3s7-1.300 7-3V6.500M5 12v5.500c0 1.700 3.100 3 7 3s7-1.300 7-3V12" /></> },
}

export const glyphLabel = (icon: string) => ICONS[icon]?.label ?? 'Mark'

export function Glyph({ icon, size = 20 }: { icon: string; size?: number }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    >
      {(ICONS[icon] ?? ICONS['◎']).d}
    </svg>
  )
}
