// One motion vocabulary for the whole app, so nothing feels borrowed from somewhere else.
export const SPRING = {
  /** Buttons, ticks, anything that should feel snappy under a finger. */
  snap: { type: 'spring', stiffness: 520, damping: 30, mass: 0.6 },
  /** Panels and sheets arriving. */
  glide: { type: 'spring', stiffness: 320, damping: 34 },
  /** Big values settling: slow, heavy, confident. */
  settle: { type: 'spring', stiffness: 90, damping: 20 },
  /** The blob that slides between tabs and pills. */
  blob: { type: 'spring', stiffness: 440, damping: 36 },
} as const

export const EASE = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.76, 0, 0.24, 1],
  back: [0.34, 1.56, 0.64, 1],
} as const

/** Panels entering a view, staggered down the page. */
export const rise = (i: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { ...SPRING.glide, delay: Math.min(i, 6) * 0.045 },
})
