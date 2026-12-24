import { useEffect, useSyncExternalStore } from 'react'
import { activeGame } from '../../services/activeGame'
import { collections } from '../../services/collections'
import { guide } from '../../services/guide'
import { pkhexRuntime } from '../../services/pkhex'
import type { Gen3GameId } from '../../services/saveLibrary'
import type { StorageProvider } from '../../services/storage'
import { useActiveGame } from './useActiveGame'
import { useAdventureSelection } from './useAdventureSelection'

/** Bind the document's services to the selected adventure. Collections already
 * subscribes to activeGame and scans only after the committed save is ready. */
export function useAdventureServices(
  provider: StorageProvider,
  gameId: Gen3GameId | null,
  enabled: boolean,
  pinnedRun?: string
) {
  const selection =
    enabled && gameId ? provider.adventures?.selection(gameId) : undefined
  const { active, listing, error } = useAdventureSelection(selection)
  // An emulator session or a specific PC match stays attached to its own save.
  const row = pinnedRun
    ? (listing?.adventures.find((item) => item.id === pinnedRun) ??
      (gameId &&
        provider.adventures?.pending({ gameId, adventureId: pinnedRun })))
    : active
  const { adapter } = useSyncExternalStore(
    pkhexRuntime.subscribe,
    pkhexRuntime.getSnapshot,
    pkhexRuntime.getSnapshot
  )
  const { dirty } = useActiveGame()
  const id = row?.id
  const commit = row?.save?.id
  const hack = row?.source.kind === 'hack'
  const romHash = row?.source.kind === 'stock' ? row.source.romHash : undefined
  const waiting = !!selection && !row && !error
  useEffect(() => {
    if (!enabled) return
    collections.selectProvider(provider)
    void pkhexRuntime.ensure().catch(() => {})
  }, [enabled, provider])

  useEffect(() => {
    if (!enabled || waiting || (selection && !id)) {
      guide.clear()
      return
    }
    if (dirty) return
    void guide.select(hack ? null : gameId, provider, { romHash })
  }, [enabled, waiting, selection, id, gameId, provider, hack, romHash, dirty])

  useEffect(() => {
    if (!enabled || waiting || !adapter || dirty) return
    const current = activeGame.getSnapshot()
    const changed =
      current.provider !== provider ||
      current.gameId !== gameId ||
      current.adventure?.id !== id ||
      (current.adventure?.save?.id !== commit &&
        current.saveCommitId !== (commit ?? null))
    if (!changed && current.status === 'ready') return
    void activeGame
      .select(gameId, provider, adapter, id ?? pinnedRun, true)
      .catch(() => {})
  }, [
    enabled,
    waiting,
    adapter,
    dirty,
    gameId,
    provider,
    id,
    commit,
    pinnedRun,
  ])

  return row
}
