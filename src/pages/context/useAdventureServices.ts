import { useEffect, useState } from 'react'
import { activeGame } from '../../services/activeGame'
import { guide } from '../../services/guide'
import { pkhexRuntime } from '../../services/pkhex'
import type { Gen3GameId } from '../../services/saveLibrary'
import type { StorageProvider } from '../../services/storage'
import { usePkHex } from './PkHexContext'
import { useActiveGame } from './useActiveGame'
import { useAdventureSelection } from './useAdventureSelection'

/** The Hub and Camp need the exact selected save, even after an Arcade
 * session changed its commit. Never replace a draft during a refresh. */
export function useAdventureServices(
  provider: StorageProvider,
  gameId: Gen3GameId | null,
  enabled: boolean,
  pinnedRun?: string
) {
  const selection =
    enabled && gameId ? provider.adventures?.selection(gameId) : undefined
  const { active, listing, error, refreshing } =
    useAdventureSelection(selection)
  const row = pinnedRun
    ? listing?.adventures.find((item) => item.id === pinnedRun)
    : active
  const { adapter, error: parserError } = usePkHex()
  const game = useActiveGame()
  const id = pinnedRun ?? row?.id
  const commit = row?.save?.id
  const hack = row?.source.kind === 'hack'
  const romHash = row?.source.kind === 'stock' ? row.source.romHash : undefined
  const waiting = !!selection && (!listing || refreshing)
  const [attempt, setAttempt] = useState(0)
  const matches = game.provider === provider && game.gameId === gameId
  const loaded =
    matches &&
    game.status === 'ready' &&
    game.adventure?.id === id &&
    (game.adventure?.save?.id === commit ||
      game.saveCommitId === (commit ?? null))

  useEffect(() => {
    if (!enabled || waiting || game.dirty || !adapter || error) return
    if (loaded) return
    void activeGame.select(gameId, provider, adapter, id, true).catch(() => {})
  }, [
    enabled,
    waiting,
    adapter,
    game.dirty,
    gameId,
    provider,
    id,
    commit,
    error,
    attempt,
    loaded,
  ])

  useEffect(() => {
    if (!enabled || waiting || game.dirty || error) return
    void guide.select(hack ? null : gameId, provider, { romHash })
  }, [enabled, waiting, gameId, provider, hack, romHash, game.dirty, error])

  return {
    ready: !enabled || (!waiting && !!adapter && loaded && !error),
    error: error ?? parserError ?? (matches ? game.error : null),
    retry: () => {
      if (parserError) void pkhexRuntime.retry().catch(() => {})
      if (error) void selection?.refresh().catch(() => {})
      setAttempt((value) => value + 1)
    },
  }
}
