import { useEffect, useState } from 'react'
import { collections } from '../../services/collections'
import type { StorageProvider } from '../../services/storage'
import type { AppRoute } from '../routing'
import { useAdventureServices } from './useAdventureServices'

/** Wait on entry only. A background save or collection refresh must never
 * unmount an editor, discard its local state, or interrupt a running game. */
export function useZoneEntry(
  route: AppRoute | null,
  provider: StorageProvider,
  ready: boolean
) {
  const page = route?.page
  const gameId = route?.gameId ?? null
  const run = route?.page === 'camp' ? route.run : undefined
  const needsSave =
    !!route &&
    (page !== 'start' || !!gameId) &&
    (page !== 'arcade' || route.mode === 'trade')
  const game = useAdventureServices(provider, gameId, ready && needsSave, run)
  const needsCollections =
    page === 'lab' && (!route?.mode || route.mode === 'collection')
  const key = [page, gameId, run, needsSave, needsCollections].join('/')
  const [entered, setEntered] = useState<{
    key: string
    provider: StorageProvider
  } | null>(null)
  const [failure, setFailure] = useState<{
    key: string
    provider: StorageProvider
    error: Error
  } | null>(null)
  const failed =
    failure?.key === key && failure.provider === provider ? failure.error : null
  // Leaving the failed visit must let a later visit check readiness again.
  if (failure && !failed) setFailure(null)
  const current = entered?.key === key && entered.provider === provider

  useEffect(() => {
    if (current || failed || !ready || !game.ready) return
    let cancelled = false
    async function enter() {
      if (needsCollections) await collections.whenReady()
      if (!cancelled) setEntered({ key, provider })
    }
    void enter().catch((cause: Error) => {
      if (!cancelled) setFailure({ key, provider, error: cause })
    })
    return () => {
      cancelled = true
    }
  }, [key, provider, ready, current, failed, game.ready, needsCollections])

  return {
    hasEntered: entered?.key === key,
    loading: !current && (!game.ready || needsCollections),
    error: (failed ?? game.error)?.message,
    retry: () => {
      if (failed) {
        // retry starts hydration or a new scan. The effect owns the wait
        // so navigating away cancels the result just like the first attempt.
        void collections.retry()
        setFailure(null)
      } else game.retry()
    },
  }
}
