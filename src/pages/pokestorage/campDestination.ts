import type { StoredCollectionMatch } from '../../services/storage/types'
import type { Gen3GameId } from '../../services/saveLibrary'

/**
 * A Camp screen another zone can open directly, e.g. the PC showing where an
 * entry was found.
 */
export type CampDestination = { match: StoredCollectionMatch } & (
  | { name: 'cabin'; gameId: Gen3GameId; box?: number; adventureId?: string }
  | { name: 'campSites'; site?: number }
)
