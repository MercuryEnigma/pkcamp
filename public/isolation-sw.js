/* GitHub Pages cannot set isolation headers. Only documents and workers
   need them. Leave sprite, data, and WASM downloads on the normal path. */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) =>
  event.waitUntil(self.clients.claim())
)
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (!['document', 'worker', 'sharedworker'].includes(request.destination))
    return
  if (new URL(request.url).origin !== self.location.origin) return

  event.respondWith(
    fetch(request).then((response) => {
      if (!response.ok) return response
      const headers = new Headers(response.headers)
      headers.set('Cross-Origin-Opener-Policy', 'same-origin')
      // Allow public, cross-origin sprite images without sending credentials.
      headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      })
    })
  )
})
