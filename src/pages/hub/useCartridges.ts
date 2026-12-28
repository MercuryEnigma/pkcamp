import { useEffect, useState } from 'react'
import { ROSTER, type Gen3GameId } from '../../services/saveLibrary'
import type { StorageProvider } from '../../services/storage'
import { latestAdventureSave } from '../../services/storage/adventureStore'
import { storageErrorMessage } from '../pokestorage/useStorage'

export const GAMES = ROSTER[3] as readonly Gen3GameId[]
export type GameFiles = { rom: boolean; save: boolean; trainer?: string | null }

/** Subscribe once for the title and game selection. A null provider means
 * storage is still connecting or we have left the menu. */
export function useCartridges(provider: StorageProvider | null) {
  const [refresh, setRefresh] = useState(0)
  const [checked, setChecked] = useState<{
    provider: StorageProvider
    files: Partial<Record<Gen3GameId, GameFiles>>
    error: string | null
  } | null>(null)
  // Returning from another zone must check for saves written there.
  if (checked && checked.provider !== provider) setChecked(null)
  const current = checked?.provider === provider ? checked : null

  useEffect(() => {
    if (!provider) return
    let cancelled = false
    const update = (id: Gen3GameId, files: GameFiles) => {
      if (cancelled) return
      setChecked((previous) => ({
        provider,
        files: {
          ...(previous?.provider === provider ? previous.files : {}),
          [id]: files,
        },
        error: previous?.provider === provider ? previous.error : null,
      }))
    }
    const failed = (cause: unknown) => {
      if (!cancelled)
        setChecked((previous) => ({
          provider,
          files: previous?.provider === provider ? previous.files : {},
          error: storageErrorMessage(cause),
        }))
    }
    const unsubscribe = GAMES.map((id) => {
      const selection = provider.adventures?.selection(id)
      const rom = provider.hasRom(id)
      if (!selection) {
        void Promise.all([rom, provider.hasSave(id)]).then(
          ([rom, save]) => update(id, { rom, save }),
          failed
        )
        return
      }
      let hasRom: boolean | undefined
      const read = () => {
        const { listing, active, error, refreshing } = selection.getSnapshot()
        if (cancelled || refreshing) return
        if (error) return failed(error)
        if (!listing) return
        if (active?.save) void provider.adventures?.preloadSave(id, active)
        if (hasRom === undefined) return
        const latest = latestAdventureSave(listing.adventures)
        update(id, { rom: hasRom, save: !!latest, trainer: latest?.trainer })
      }
      void rom.then((value) => {
        hasRom = value
        read()
      }, failed)
      return selection.subscribe(read)
    })
    return () => {
      cancelled = true
      for (const release of unsubscribe) release?.()
    }
  }, [refresh, provider])

  return {
    files: current?.files,
    error: current?.error,
    checking: !current?.error && GAMES.some((id) => !current?.files[id]),
    refresh: () => setRefresh((value) => value + 1),
    retry: () => {
      setChecked(null)
      setRefresh((value) => value + 1)
    },
  }
}
