import { i18n } from '../i18n'
import type { Gen3GameId } from '../saveLibrary'
import type { StorageProvider, StoredSave } from './types'

export async function activeStockSave(
  provider: StorageProvider,
  gameId: Gen3GameId,
  adventureId?: string
): Promise<(StoredSave & { adventureId?: string }) | null> {
  const store = provider.adventures
  if (!store) return provider.getSave(gameId)
  const row = adventureId
    ? await store.get({ gameId, adventureId })
    : await store.active(gameId)
  if (row?.source.kind !== 'stock') return null
  const saved = await store.getSave({ gameId, adventureId: row.id })
  return saved ? { ...saved, adventureId: row.id } : null
}

export async function captureStockSave(
  provider: StorageProvider,
  gameId: Gen3GameId,
  adventureId?: string
) {
  const store = provider.adventures
  if (!store)
    return {
      get: () => provider.getSave(gameId),
      discard: () => provider.discardSave(gameId),
      name: null,
      write: (bytes: Uint8Array) => provider.putSave(gameId, bytes),
    }
  const row = adventureId
    ? await store.get({ gameId, adventureId })
    : await store.active(gameId)
  if (row?.source.kind !== 'stock')
    throw new Error(i18n.t('arcade:adventures.stockRequired'))
  const ref = { gameId, adventureId: row.id }
  return {
    get: () => store.getSave(ref),
    discard: () => store.discard(ref, row.save?.id ?? null),
    name: row.name || i18n.t('arcade:adventures.original'),
    write: async (bytes: Uint8Array) => {
      await store.commit(ref, bytes, row.save?.id ?? null)
    },
  }
}

export async function writeActiveStockSave(
  provider: StorageProvider,
  gameId: Gen3GameId,
  bytes: Uint8Array
): Promise<void> {
  await (await captureStockSave(provider, gameId)).write(bytes)
}

export async function discardActiveStockSave(
  provider: StorageProvider,
  gameId: Gen3GameId
): Promise<void> {
  await (await captureStockSave(provider, gameId)).discard()
}
