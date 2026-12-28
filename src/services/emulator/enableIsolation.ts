const RELOAD_KEY = 'pkcamp:isolation-reload'

/** A static host needs one controlled document load before threaded WASM
 * works. Never interrupt a running app or replay the OAuth callback. */
export async function enableIsolation(): Promise<boolean> {
  const base = import.meta.env.BASE_URL
  const workers = navigator.serviceWorker
  // Older installations have a more specific worker that wins on deep links.
  const legacyPage = workers?.controller?.scriptURL.endsWith(
    base + 'arcade/isolation-sw.js'
  )
  if (workers?.getRegistration) {
    const legacy = await workers.getRegistration(base + 'arcade/')
    if (legacy?.scope === new URL(base + 'arcade/', location.origin).href) {
      await legacy.unregister()
    }
  }
  if (crossOriginIsolated && !legacyPage) {
    sessionStorage.removeItem(RELOAD_KEY)
    return true
  }
  if (!workers) return true
  const registration = await workers.register(base + 'isolation-sw.js', {
    scope: base,
  })
  // A browser policy or extension can suppress registration. Without a
  // registration, serviceWorker.ready could wait forever and hide Start.
  if (!registration) return true
  await workers.ready
  if (sessionStorage.getItem(RELOAD_KEY)) return true
  sessionStorage.setItem(RELOAD_KEY, '1')
  window.location.reload()
  return false
}
