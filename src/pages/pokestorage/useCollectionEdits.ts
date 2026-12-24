import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'
import { useCollections } from '../context/useCollections'
import {
  collections,
  type CollectionsSnapshot,
} from '../../services/collections'
import {
  editCreate,
  editMember,
  editRemove,
  editRestore,
  hasEdits,
  NO_EDITS,
  withoutSaved,
} from '../../services/collections/edits'
import type { PokemonIdentity } from '../../services/collections/identity'
import { useDiscardOnLeave } from './navigationGuard'

export type CollectionDraft = ReturnType<typeof useCollectionEdits>

/**
 * One page's unsaved collection edits, held in that page's React state. The
 * service keeps only committed collections: `view` shows them with these
 * edits applied, and `save` hands the edits to the service.
 */
export function useCollectionEdits() {
  const committed = useCollections()
  const [edits, setEdits] = useState(NO_EDITS)
  const [saving, setSaving] = useState(false)
  // Edits belong to the storage provider they were made against.
  const [owner, setOwner] = useState(committed.provider)
  if (owner !== committed.provider) {
    setOwner(committed.provider)
    setEdits(NO_EDITS)
  }
  const view = useMemo(
    () => collections.preview(committed, edits),
    [committed, edits]
  )
  const discard = useCallback(() => setEdits(NO_EDITS), [])
  // A preserved PC stops owning its edits when Camp takes over the screen.
  useDiscardOnLeave(discard)

  const { definitions, provider } = committed
  const editable = provider !== null && !saving
  return {
    view,
    edits,
    dirty: hasEdits(edits),
    saving,
    setMember(
      collectionId: string,
      identity: PokemonIdentity,
      include: boolean
    ) {
      if (editable)
        setEdits(
          editMember(definitions, edits, collectionId, identity, include)
        )
    },
    create(name: string, identity: PokemonIdentity) {
      if (editable) setEdits(editCreate(definitions, edits, name, identity))
    },
    remove(collectionId: string) {
      if (editable) setEdits(editRemove(definitions, edits, collectionId))
    },
    restore(collectionId: string) {
      if (editable) setEdits(editRestore(edits, collectionId))
    },
    discard,
    /** Rejects if any write failed; the edits that did save leave the batch. */
    async save() {
      if (!provider || !hasEdits(edits) || saving) return
      setSaving(true)
      try {
        const { saved, error } = await collections.saveEdits(provider, edits)
        setEdits((current) => withoutSaved(current, saved))
        if (error) throw error
      } finally {
        setSaving(false)
      }
    },
  }
}

/** Shares a page's draft with the summaries, grids and search inside it. */
export const CollectionEditsContext = createContext<CollectionDraft | null>(
  null
)

export function useCollectionDraft(): CollectionDraft | null {
  return useContext(CollectionEditsContext)
}

/** Committed collections, plus the enclosing page's unsaved edits if any. */
export function useCollectionView(): CollectionsSnapshot {
  const committed = useCollections()
  return useContext(CollectionEditsContext)?.view ?? committed
}
