/**
 * Local reminders. They are scheduled by this device, so they only fire while
 * Steady is open or installed and running in the background. Real push — a nudge
 * that arrives on a phone that has not been opened all day — needs a server, and
 * there isn't one yet.
 */
export const canNotify = () => typeof Notification !== 'undefined' && window.isSecureContext

export async function ask(): Promise<NotificationPermission> {
  if (!canNotify()) return 'denied'
  if (Notification.permission !== 'default') return Notification.permission
  try { return await Notification.requestPermission() } catch { return 'denied' }
}

export async function show(title: string, body: string, tag: string) {
  if (!canNotify() || Notification.permission !== 'granted') return false
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    const opts: NotificationOptions = { body, tag, icon: '/icon-192.png', badge: '/icon-192.png', silent: false }
    if (reg) await reg.showNotification(title, opts)
    else new Notification(title, opts)
    return true
  } catch {
    return false
  }
}

const SEEN = 'steady.notified.v1'
/** One notification per tag per day, remembered across reloads. */
export function onceToday(tag: string): boolean {
  const today = new Date().toISOString().slice(0, 10)
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN) || '{}')
    if (seen[tag] === today) return false
    localStorage.setItem(SEEN, JSON.stringify({ ...seen, [tag]: today }))
    return true
  } catch {
    return true
  }
}
