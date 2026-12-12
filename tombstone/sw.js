self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Cache Storage is shared by the whole origin, the household apps included: only this app's.
    for (const key of await caches.keys()) if (key.includes(self.registration.scope)) await caches.delete(key)
    await self.registration.unregister()
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url)
  })())
})
