// Offline shell. Network first for pages, cache first for hashed build assets.
const CACHE = 'steady-v5'
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  const { pathname } = new URL(req.url)
  // Downloads and the privacy page are not part of the app: leave them to the network.
  if (pathname.startsWith('/download') || pathname.startsWith('/ota') || pathname === '/privacy.html' || pathname === '/licences.txt') return
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        // Only a good copy of the app itself may become the offline copy.
        if (res.ok && !res.redirected && pathname === '/') {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put('/', copy))
        }
        return res
      }).catch(() => caches.match('/')),
    )
    return
  }
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
      return res
    })),
  )
})
