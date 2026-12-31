import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useSyncExternalStore } from 'react'
import { isNative } from './native'

declare const __VERSION__: string

/* ============================================================
   New versions, and messages from the person who runs Steady.

   On Android the phone fetches a small signed note and checks it
   against a key built into the app before this file ever sees it
   (Updater.java). In a browser the note comes from the same place
   as the app itself, so there is nothing more to prove.

   Either way the note is only words and numbers. It can offer a
   version and show a message. It cannot lock anybody out: every
   screen it can bring up has a way past it.
   ============================================================ */

export const codeOf = (v: string) => v.split('.').reduce((n, x) => n * 100 + (Number(x) || 0), 0)
/** From package.json, put in when it is built. */
export const VERSION = __VERSION__
const version = VERSION
const HERE = codeOf(version)
const PLAY = 'https://play.google.com/store/apps/details?id=com.steady.habits'

export type Notice = {
  kind: 'maintenance' | 'moved'
  id: string
  title: string
  text: string
  /** Where Steady has gone. Only ever https. */
  android: string | null
  ios: string | null
  web: string | null
}
export type Note = {
  web: { version: string; code: number; minNative: number }
  apk: { version: string; code: number }
  news: string
  notice: Notice | null
}
/** web: new screens. apk: a whole new app. reload: the website. store: Google Play does it. */
export type Offer = { kind: 'web' | 'apk' | 'reload' | 'store'; version: string; code: number; news: string }

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const link = (v: unknown) => {
  try { const u = new URL(String(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null } catch { return null }
}

/** Reads a note, or returns null if any part an offer depends on is not what it should be. */
export function parseNote(raw: unknown): Note | null {
  if (!raw || typeof raw !== 'object') return null
  const x = raw as Record<string, Record<string, unknown> | undefined>
  const part = (p?: Record<string, unknown>) =>
    p && typeof p.version === 'string' && /^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(p.version) && p.code === codeOf(p.version)
      ? { version: p.version, code: p.code as number } : null
  const web = part(x.web), apk = part(x.apk)
  const minNative = x.web?.minNative
  if (!web || !apk || !Number.isInteger(minNative)) return null
  const n = x.notice
  const title = text(n?.title, 40), words = text(n?.text, 400), id = text(n?.id, 40)
  return {
    web: { ...web, minNative: minNative as number }, apk, news: text(x.news, 160),
    notice: n && (n.kind === 'maintenance' || n.kind === 'moved') && title && words && id
      ? { kind: n.kind, id, title, text: words, android: link(n.android), ios: link(n.ios), web: link(n.web) } : null,
  }
}

/**
 * Where this person should go, or null when a move does not concern them. The Android app
 * keeps its habits and follows the website by itself, so only a new app is news there.
 */
export function placeFor(n: Notice, native: boolean, apple: boolean): string | null {
  if (native) return n.android
  return apple ? n.ios ?? n.web : n.web ?? n.android
}
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export function offerFrom(note: Note, here: number, native: { code: number; store: boolean } | null): Offer | null {
  const of = (kind: Offer['kind'], v: { version: string; code: number }) => ({ kind, version: v.version, code: v.code, news: note.news })
  if (!native) return note.web.code > here ? of('reload', note.web) : null
  if (note.web.code > here && native.code >= note.web.minNative) return of('web', note.web)
  if (note.web.code > here && note.apk.code > native.code) return of(native.store ? 'store' : 'apk', note.apk)
  return null
}

/* ---------- the phone's side ---------- */
type Phone = {
  ready(): Promise<{ native: number; web: number; putBack: boolean; store: boolean }>
  check(): Promise<{ payload: string }>
  fetch(o: { kind: string }): Promise<void>
  start(): Promise<void>
  install(): Promise<{ allowed: boolean }>
  openInstallSetting(): Promise<void>
  pin(o: { widget: string }): Promise<{ ok: boolean }>
  addListener(e: 'progress', fn: (p: { done: number }) => void): Promise<PluginListenerHandle>
}
const phone = registerPlugin<Phone>('Updates')
export const pinWidget = (widget: string) => phone.pin({ widget }).then((r) => r.ok, () => false)

/* ---------- state ---------- */
export type Step = 'get' | 'starting' | 'permit' | 'confirm' | 'failed'
type State = {
  offer: Offer | null
  notice: Notice | null
  /** Set while the update screen is up. */
  step: Step | null
  done: number
  /** The version before this one was put back. */
  putBack: boolean
}
let state: State = { offer: null, notice: null, step: null, done: 0, putBack: false }
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useUpdates = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state, () => state)

const box = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}
const OFF = 'steady.updates.off', SEEN = 'steady.version', NEWS = 'steady.news'
export const looksForUpdates = () => box.get(OFF) !== '1'
export function setLooksForUpdates(on: boolean) {
  box.set(OFF, on ? '' : '1')
  if (on) void look()
  else set({ offer: null, notice: null })
}

/* ---------- looking ---------- */
let me: { code: number; store: boolean } | null = null
let last = 0
export async function look(): Promise<'new' | 'latest' | 'offline'> {
  last = Date.now()
  try {
    let raw: unknown
    if (isNative()) raw = JSON.parse((await phone.check()).payload)
    else {
      const r = await fetch('/ota/manifest.json', { cache: 'no-store' })
      if (!r.ok) throw new Error()
      raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob((await r.json()).payload), (c) => c.charCodeAt(0))))
    }
    const note = parseNote(raw)
    if (!note) return 'offline'
    const offer = offerFrom(note, HERE, me)
    if (!state.step) set({ offer, notice: note.notice })
    return offer ? 'new' : 'latest'
  } catch { return 'offline' }
}

/** Call once the first screen is up. Tells the phone this version works, then looks for the next one. */
export function settleIn() {
  const again = (ms: number) => { if (looksForUpdates() && document.visibilityState === 'visible' && Date.now() - last > ms) void look() }
  const go = async () => {
    if (isNative()) {
      try {
        const r = await phone.ready()
        me = { code: r.native, store: r.store }
        if (r.putBack) set({ putBack: true })
      } catch { return } // an app from before updates existed
    }
    setTimeout(() => again(0), 1200)
  }
  void go()
  const back = () => {
    if (state.step === 'permit') void install()
    again(30 * 60_000)
  }
  document.addEventListener('visibilitychange', back)
  // Often while a message is up, so it goes as soon as it is over. Rarely otherwise.
  const t = setInterval(() => again(state.notice?.kind === 'maintenance' ? 50_000 : 3 * 3_600_000), 60_000)
  return () => { document.removeEventListener('visibilitychange', back); clearInterval(t) }
}

/** The version that has just been put in place, once, or null. */
export function justUpdated(knownHere: boolean): { version: string; news: string } | null {
  const before = box.get(SEEN)
  box.set(SEEN, version)
  if (before === version || (!before && !knownHere)) return null
  let news = ''
  try { const n = JSON.parse(box.get(NEWS) ?? '{}'); if (n.code === HERE) news = text(n.news, 160) } catch { /* none kept */ }
  return { version, news }
}

/* ---------- updating ---------- */
let save: () => Promise<unknown> = async () => {}
/** What must be written down before the page goes away. */
export const beforeRestart = (fn: () => Promise<unknown>) => { save = fn }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function update() {
  const { offer } = state
  if (!offer || (state.step && state.step !== 'failed')) return
  if (offer.kind === 'store') { window.open(PLAY, '_blank', 'noopener'); return }
  set({ step: 'get', done: 0 })
  box.set(NEWS, JSON.stringify({ code: offer.code, news: offer.news }))
  let hear: PluginListenerHandle | null = null
  try {
    // Long enough to see what is happening, even when the file arrives at once.
    const calm = wait(2600)
    if (offer.kind !== 'reload') {
      hear = await phone.addListener('progress', ({ done }) => set({ done: Math.min(0.96, done) }))
      await phone.fetch({ kind: offer.kind })
    }
    set({ done: 1 })
    await calm
    await save()
    if (offer.kind === 'apk') { await install(); return }
    set({ step: 'starting' })
    await wait(700)
    if (offer.kind === 'reload') location.reload()
    else await phone.start()
  } catch {
    set({ step: 'failed' })
  } finally { void hear?.remove() }
}

export async function install() {
  try { set({ step: (await phone.install()).allowed ? 'confirm' : 'permit' }) } catch { set({ step: 'failed' }) }
}
export const allowInstalls = () => void phone.openInstallSetting().catch(() => set({ step: 'failed' }))
export const leaveUpdate = () => set({ step: null, done: 0 })
export const heardPutBack = () => set({ putBack: false })
