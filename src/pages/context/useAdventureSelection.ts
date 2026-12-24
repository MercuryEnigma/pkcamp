import { useSyncExternalStore } from 'react'
import type { Gen3GameId } from '../../services/saveLibrary'
import { useActiveGame } from './useActiveGame'
import type { AdventureSelection } from '../../services/storage/adventureSelection'
import { emptySelection } from '../../services/storage/adventureSelection'

const empty = () => emptySelection
const noop = () => () => {}

export function useAdventureSelection(selection?: AdventureSelection) {
  return useSyncExternalStore(
    selection?.subscribe ?? noop,
    selection?.getSnapshot ?? empty,
    empty
  )
}

/** Menu labels and availability follow the selected row even while PKHeX is
 * loading. Only editors and gameplay should use the pinned save directly. */
export function useSelectedAdventure(gameId: Gen3GameId | null) {
  const loaded = useActiveGame()
  const selection = gameId
    ? loaded.provider?.adventures?.selection(gameId)
    : undefined
  const { active, refreshing } = useAdventureSelection(selection)
  const adventure =
    active ?? (loaded.gameId === gameId ? loaded.adventure : null)
  const loading =
    !!gameId &&
    (refreshing ||
      loaded.gameId !== gameId ||
      loaded.status === 'idle' ||
      loaded.status === 'loading' ||
      (loaded.status === 'ready' && adventure?.id !== loaded.adventure?.id))
  return { adventure, loading }
}
