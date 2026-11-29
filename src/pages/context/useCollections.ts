import { useSyncExternalStore } from 'react'
import { collections, EMPTY_COLLECTIONS } from '../../services/collections'
import { storage } from '../../services/storage'

const subscribeProvider = (listener: () => void) => storage.subscribe(listener)
const getProvider = () => storage.current

export function useCollections() {
  const provider = useSyncExternalStore(
    subscribeProvider,
    getProvider,
    getProvider
  )
  const snapshot = useSyncExternalStore(
    collections.subscribe,
    collections.getSnapshot,
    collections.getSnapshot
  )
  return snapshot.provider === provider ? snapshot : EMPTY_COLLECTIONS
}
