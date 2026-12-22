import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import { Share } from '@capacitor/share'
import { addDays, keyOf } from './date'
import type { Data } from './model'

/* ============================================================
   What the installed Android app can do and a browser tab cannot.

   Android's WebView has no Notification API and ignores downloads,
   so both go through the system instead. Every reminder is worded
   without naming a habit or a task: it is shown on a lock screen,
   where the vault's contents have no business being.
   ============================================================ */

/** Where the published app and the Android download live. */
export const SITE = 'https://steady-habits-ten.vercel.app'

export const isNative = () =>
  !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()

/** Hands a text file to the person: a download in a browser, the share sheet on Android. */
export async function saveText(name: string, text: string, type: string): Promise<boolean> {
  if (!isNative()) {
    const url = URL.createObjectURL(new Blob([text], { type }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }
  const file = { path: name, directory: Directory.Cache }
  try {
    const { uri } = await Filesystem.writeFile({ ...file, data: text, encoding: Encoding.UTF8 })
    await Share.share({ title: name, url: uri })
    return true
  } catch {
    return false // closed without choosing anywhere
  } finally {
    // The copy exists only so another app could read it. Give that app a minute, then remove it.
    setTimeout(() => { Filesystem.deleteFile(file).catch(() => {}) }, 60_000)
  }
}

/** Clears anything a previous run was closed before it could remove. */
export async function sweepExports() {
  if (!isNative()) return
  try {
    const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache })
    await Promise.all(files.filter((f) => /^steady-.*\.(json|txt)$/.test(f.name))
      .map((f) => Filesystem.deleteFile({ path: f.name, directory: Directory.Cache })))
  } catch { /* nothing to sweep */ }
}

export async function askNative(): Promise<boolean> {
  try { return (await LocalNotifications.requestPermissions()).display === 'granted' } catch { return false }
}
export async function nativeAllowed(): Promise<boolean> {
  try { return (await LocalNotifications.checkPermissions()).display === 'granted' } catch { return false }
}

const DAILY = 1, AWAY = 2, TASKS = 1000

/**
 * Rebuilds every scheduled nudge from the data as it stands. Android delivers
 * them with the app closed. Clearing and rewriting the lot is simpler than
 * tracking differences, and there are never more than a few dozen.
 */
let chain: Promise<unknown> = Promise.resolve()
export function planNudges(data: Data, now = new Date()) {
  if (!isNative()) return
  // One at a time: two overlapping rebuilds could each cancel the other's work.
  chain = chain.then(() => rebuild(data, now)).catch(() => {})
}

async function rebuild(data: Data, now: Date) {
  if (!(await nativeAllowed())) return
  await clearNudges()
  const s = data.settings
  const who = s.mascotName
  const list: LocalNotificationSchema[] = []
  // Inexact on purpose: exact alarms need a special permission, and a few minutes either way is fine here.
  const base = { title: who, smallIcon: 'ic_stat_shappo', isExactNotification: false }
  if (s.reminder) {
    const [hour, minute] = s.reminder.split(':').map(Number)
    list.push({ ...base, id: DAILY, body: 'Ready when you are. Your habits are waiting.', schedule: { on: { hour, minute }, allowWhileIdle: true } })
  }
  if (s.missedNudge) {
    // Pushed back every time the app is used, so it only ever fires after two quiet days.
    const at = addDays(now, 2)
    at.setHours(18, 0, 0, 0)
    list.push({ ...base, id: AWAY, body: 'Two quiet days. Come and tick one small thing.', schedule: { at, allowWhileIdle: true } })
  }
  data.tasks
    .filter((t) => !t.done && t.time && t.day && t.day >= keyOf(now))
    .map((t) => new Date(`${t.day}T${t.time}:00`))
    .filter((at) => at.getTime() > now.getTime())
    .sort((a, b) => a.getTime() - b.getTime())
    .slice(0, 50)
    .forEach((at, i) => list.push({ ...base, id: TASKS + i, body: 'You asked me to remind you about something.', schedule: { at, allowWhileIdle: true } }))
  if (list.length) await LocalNotifications.schedule({ notifications: list })
}

export async function clearNudges() {
  if (!isNative()) return
  try {
    const { notifications } = await LocalNotifications.getPending()
    if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) })
  } catch { /* nothing pending */ }
}
