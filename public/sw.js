// Shows phone notifications, and opens the right scoop or profile when one is
// tapped. It saves nothing for offline use, so updates to the app are never held back.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data.json()
  } catch {
    // Still show something below: iPhones turn notifications off for apps that don't
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Something new in Scoop'd!", {
      body: message.body || '',
      tag: message.tag,
      icon: '/icon-192.png',
      data: { url: message.url || '/' },
    })
  )
})

async function openApp(url) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (windows.length === 0) return self.clients.openWindow(url)
  const app = windows.find((w) => w.visibilityState === 'visible') || windows[0]
  // Tell the open app where to go, rather than reloading it and losing a half-written scoop
  app.postMessage({ type: 'open-notification', url })
  return app.focus()
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openApp(event.notification.data?.url || '/'))
})
