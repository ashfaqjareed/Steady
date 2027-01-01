/* ============================================================
   Tactile sound effects, synthesized with Web Audio API.
   Zero external files, works offline, never throws.
   ============================================================ */

let ctx: AudioContext | null = null
let enabled = true

export const setSound = (on: boolean) => { enabled = on }
export const isSoundOn = () => enabled

function audio(): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AC) ctx = new AC()
    }
    if (ctx && ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch { return null }
}

/** Soft mechanical click for scroll-wheel ticks and habit taps. */
export function playTick(pitch = 920) {
  const c = audio()
  if (!c) return
  try {
    const t = c.currentTime
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(pitch, t)
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.022)
    gain.gain.setValueAtTime(0.08, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.024)
    osc.connect(gain)
    gain.connect(c.destination)
    osc.start(t)
    osc.stop(t + 0.026)
  } catch { /* ignore audio errors */ }
}

/** Warm two-note chime when confirming a time, saving, or completing. */
export function playChime() {
  const c = audio()
  if (!c) return
  try {
    const now = c.currentTime
    ;[523.25, 659.25].forEach((freq, i) => {
      const t = now + i * 0.075
      const osc = c.createOscillator()
      const gain = c.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.linearRampToValueAtTime(0.07, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
      osc.connect(gain)
      gain.connect(c.destination)
      osc.start(t)
      osc.stop(t + 0.24)
    })
  } catch { /* ignore audio errors */ }
}

/** Gentle step transition sound for onboarding. */
export function playStep() {
  const c = audio()
  if (!c) return
  try {
    const t = c.currentTime
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(380, t)
    osc.frequency.exponentialRampToValueAtTime(560, t + 0.06)
    gain.gain.setValueAtTime(0.045, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075)
    osc.connect(gain)
    gain.connect(c.destination)
    osc.start(t)
    osc.stop(t + 0.08)
  } catch { /* ignore audio errors */ }
}
