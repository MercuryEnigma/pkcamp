import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PokemonNode, PokemonSaveAdapter, SaveGame } from '../pkhex'
import {
  emptyCamp,
  FileStoreProvider,
  MemoryFileStore,
  type StorageProvider,
} from '../storage'
import { ActiveGameService } from '../activeGame'
import type { CollectionDefinition } from '../../pages/pokestorage/lab/collectionTypes'
import { FAVORITES_ID } from '../../pages/pokestorage/lab/builtInCollections'
import {
  editCreate,
  editMember,
  editRemove,
  editRestore,
  hasEdits,
  NO_EDITS,
} from './edits'
import { pokemonIdentity } from './identity'
import { CollectionsService } from './index'

const ZERO = {
  hp: 0,
  attack: 0,
  defense: 0,
  specialAttack: 0,
  specialDefense: 0,
  speed: 0,
}

function node(species: number): PokemonNode {
  return {
    species,
    pid: 0xffffffff,
    metLocation: 200,
    metLevel: 30,
    originGame: 'emerald',
    form: 0,
    level: 10,
    gender: 'Male',
    shiny: false,
    isEgg: false,
    nickname: `MON${species}`,
    originalTrainerName: 'RED',
    originalTrainerId: 12345,
    originalTrainerSecretId: 54321,
    heldItem: 0,
    heldItemName: '',
    nature: { id: 0, name: 'Hardy' },
    ability: null,
    moves: [null, null, null, null],
    ribbons: [],
    ivs: ZERO,
    evs: ZERO,
    stats: ZERO,
  }
}

function game(bytes: Uint8Array): SaveGame {
  const ruby = bytes[0] === 2
  const species = bytes[0] === 4 ? null : ruby ? 133 : 25
  return {
    trainer: { name: 'RED', id: 1, secretId: 2 },
    party: [],
    boxes: [{ name: 'BOX 1', slots: [species ? node(species) : null] }],
    version: {
      exact: ruby ? 'Ruby' : 'Emerald',
      approximateGeneration: 3,
      aggregated: ruby ? 'Ruby' : 'Emerald',
    },
    movePokemon: vi.fn(),
    movePokemonGroup: vi.fn(),
    setBoxSlot: vi.fn(),
    toBytes: () => bytes,
    dispose: vi.fn(),
  }
}

const adapter: PokemonSaveAdapter = {
  load: (bytes) => game(bytes),
  importPokemonFile: (bytes) => {
    if (bytes.length === 0) throw new Error('Unreadable Pokémon')
    const mon = node(bytes[0])
    return bytes.length > 1 ? { ...mon, metLocation: bytes[1] } : mon
  },
  exportPokemonFile: (pokemon) => new Uint8Array([pokemon.species]),
  placeInParty: (party) => party,
  placeInBox: (box) => box,
}

const definition: CollectionDefinition = {
  schemaVersion: '1',
  id: 'service-test',
  name: 'Service Test',
  metadata: { version: '1' },
  groups: [],
  pokemon: {
    pikachu: { species: 25 },
    eevee: { species: 133 },
    mew: { species: 151 },
  },
}

function provider(): StorageProvider {
  return new FileStoreProvider(new MemoryFileStore(), {
    id: 'local',
    label: 'Test',
  })
}

const services: CollectionsService[] = []
afterEach(() => {
  for (const service of services.splice(0)) service.dispose()
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

async function waitForScan(service: CollectionsService, id = definition.id) {
  await vi.waitFor(
    () => {
      expect(service.getSnapshot().status).toBe('ready')
      expect(service.getSnapshot().results[id]).toBeTruthy()
    },
    { interval: 5 }
  )
}

async function setup(withCamp = false) {
  const storage = provider()
  await storage.putLabCollection(definition.id, definition)
  await storage.putSave('emerald', new Uint8Array([1]))
  if (withCamp) {
    const camp = emptyCamp()
    camp.sites[0][0] = {
      id: 'mew',
      fileName: 'mew.pk3',
      bytes: new Uint8Array([151]),
      importedAt: '2026-10-20T00:00:00.000Z',
    }
    await storage.saveCamp(3, camp)
  }
  const active = new ActiveGameService()
  const service = new CollectionsService(active)
  services.push(service)
  await active.select('emerald', storage, adapter)
  await waitForScan(service)
  return { storage, active, service }
}

describe('CollectionsService incremental scans', () => {
  it('previews page edits without touching committed state, and retries a failed Save without parsing the game again', async () => {
    const { active, storage, service } = await setup()
    const identity = pokemonIdentity(node(25))!
    const read = vi.spyOn(active, 'readCommitted')
    const write = vi.spyOn(storage, 'putLabCollection')
    const committed = () => service.getSnapshot()
    const view = (edits: typeof NO_EDITS) => service.preview(committed(), edits)
    const star = (edits: typeof NO_EDITS, include: boolean) =>
      editMember(
        committed().definitions,
        edits,
        FAVORITES_ID,
        identity,
        include
      )

    const starred = star(NO_EDITS, true)
    expect(view(starred).results[FAVORITES_ID]?.owned).toBe(1)
    expect(committed().results[FAVORITES_ID]?.owned).toBe(0)
    expect(hasEdits(star(starred, false))).toBe(false)
    const team = editCreate(committed().definitions, NO_EDITS, 'Team', identity)
    expect(view(team).definitions.some((d) => d.name === 'Team')).toBe(true)
    expect(committed().definitions.some((d) => d.name === 'Team')).toBe(false)
    expect(write).not.toHaveBeenCalled()

    write.mockRejectedValueOnce(new Error('offline'))
    expect(await service.saveEdits(storage, starred)).toMatchObject({
      saved: [],
      error: { message: 'offline' },
    })
    expect(await service.saveEdits(storage, starred)).toEqual({
      saved: [FAVORITES_ID],
      error: null,
    })
    // Save resolves once the committed result is current.
    expect(committed().results[FAVORITES_ID]?.owned).toBe(1)
    expect(read).not.toHaveBeenCalled()
  })

  it('keeps the PC selection when an edit adds or removes its entry', async () => {
    const { service, storage } = await setup()
    const committed = () => service.getSnapshot()
    const identity = pokemonIdentity(node(25))!
    const star = (include: boolean) =>
      editMember(
        committed().definitions,
        NO_EDITS,
        FAVORITES_ID,
        identity,
        include
      )
    const selected = (edits: typeof NO_EDITS) =>
      service.preview(committed(), edits).workspaces[FAVORITES_ID]
        ?.selectedEntryId
    const starred = star(true)
    const [entryId] = Object.keys(
      service
        .preview(committed(), starred)
        .definitions.find((d) => d.id === FAVORITES_ID)!.pokemon
    )

    // A member the page has not saved yet can be opened.
    service.updateWorkspace(FAVORITES_ID, { selectedEntryId: entryId })
    expect(selected(starred)).toBe(entryId)
    await service.saveEdits(storage, starred)

    // Un-starring it while it is open keeps it selected, before and after Save.
    const unstarred = star(false)
    expect(selected(unstarred)).toBe(entryId)
    await service.saveEdits(storage, unstarred)
    expect(
      committed().definitions.find((d) => d.id === FAVORITES_ID)!.pokemon
    ).not.toHaveProperty(entryId)
    expect(selected(NO_EDITS)).toBe(entryId)
  })

  it('deletes a collection only when its page saves', async () => {
    const { service, storage } = await setup()
    const committed = () => service.getSnapshot()
    const discard = vi.spyOn(storage, 'discardLabCollection')
    const identity = pokemonIdentity(node(25))!
    const edited = editMember(
      committed().definitions,
      NO_EDITS,
      definition.id,
      identity,
      true
    )
    const removed = editRemove(committed().definitions, edited, definition.id)
    expect(removed.changed.has(definition.id)).toBe(false)
    expect(editRestore(removed, definition.id)).toEqual(NO_EDITS)
    expect(editRemove(committed().definitions, NO_EDITS, FAVORITES_ID)).toBe(
      NO_EDITS
    )
    const view = service.preview(committed(), removed)
    expect(view.definitions.some((d) => d.id === definition.id)).toBe(false)
    expect(view.results).not.toHaveProperty(definition.id)
    expect(committed().definitions.some((d) => d.id === definition.id)).toBe(
      true
    )
    expect(discard).not.toHaveBeenCalled()

    expect(await service.saveEdits(storage, removed)).toEqual({
      saved: [definition.id],
      error: null,
    })
    expect(discard).toHaveBeenCalledWith(definition.id)
    expect(committed().definitions.some((d) => d.id === definition.id)).toBe(
      false
    )
    expect(await storage.getCollectionResult(definition.id)).toBeNull()
  })

  it('keeps a favorite through evolution, absence, reload and removal without changing species rules', async () => {
    const { service, storage, active } = await setup()
    const identity = pokemonIdentity(node(25))!
    const starred = editMember(
      service.getSnapshot().definitions,
      NO_EDITS,
      FAVORITES_ID,
      identity,
      true
    )
    await service.saveEdits(
      storage,
      editMember(
        service.getSnapshot().definitions,
        starred,
        definition.id,
        identity,
        true
      )
    )
    const entry = () =>
      Object.values(service.getSnapshot().results[FAVORITES_ID]!.entries)[0]
    await vi.waitFor(() => expect(entry()?.status).toBe('owned'))
    const camp = emptyCamp()
    camp.sites[0][0] = {
      id: 'raichu',
      fileName: 'raichu.pk3',
      bytes: new Uint8Array([26]),
      importedAt: new Date().toISOString(),
    }
    // Same PID, IVs and trainer from a different encounter.
    camp.sites[0][1] = {
      ...camp.sites[0][0],
      id: 'other',
      fileName: 'other.pk3',
      bytes: new Uint8Array([26, 201]),
    }
    await active.replaceCamp(camp)
    await service.refresh()
    expect(entry().matches).toHaveLength(2)
    await active.replaceSave(new Uint8Array([4]))
    await vi.waitFor(() => expect(entry().matches).toHaveLength(1))
    await active.replaceCamp(emptyCamp())
    await service.refresh()
    expect(entry()).toMatchObject({
      status: 'seen',
      matches: [],
      lastKnown: { species: 26, nickname: 'MON26' },
    })
    const restored = new CollectionsService(active)
    services.push(restored)
    await waitForScan(restored, FAVORITES_ID)
    expect(restored.getSnapshot().results[FAVORITES_ID]?.seen).toBe(1)
    const unstarred = editMember(
      restored.getSnapshot().definitions,
      NO_EDITS,
      definition.id,
      identity,
      false
    )
    expect(
      restored
        .preview(restored.getSnapshot(), unstarred)
        .definitions.find((d) => d.id === definition.id)?.pokemon
    ).toEqual(definition.pokemon)
  })

  it('can favorite an inactive adventure match and stops counting it when the save is discarded', async () => {
    const { service, storage, active } = await setup()
    const store = storage.adventures!
    const gameId = 'emerald'
    const second = await store.create(gameId, 'Second', { kind: 'stock' })
    await store.commit(
      { gameId, adventureId: second },
      new Uint8Array([4]),
      null
    )
    await active.select(gameId, storage, adapter, second)
    await service.refresh()
    const original = { gameId, adventureId: 'original' } as const
    const match =
      service.getSnapshot().results[definition.id]!.entries.pikachu.matches[0]
    expect(match).toMatchObject(original)
    const starred = editMember(
      service.getSnapshot().definitions,
      NO_EDITS,
      FAVORITES_ID,
      pokemonIdentity(match)!,
      true
    )
    expect(
      service.preview(service.getSnapshot(), starred).results[FAVORITES_ID]
        ?.owned
    ).toBe(1)
    await service.saveEdits(storage, starred)
    await store.discard(original, (await store.getSave(original))!.commitId)
    await service.refresh()
    expect(service.getSnapshot().results[FAVORITES_ID]?.seen).toBe(1)
  })

  it('uses the active committed save and Camp without refetching every game', async () => {
    const storage = provider()
    await storage.putLabCollection(definition.id, definition)
    await storage.putSave('emerald', new Uint8Array([1]))
    const getSave = vi.spyOn(storage.adventures!, 'getSave')
    const active = new ActiveGameService()
    const service = new CollectionsService(active)
    services.push(service)

    await active.select('emerald', storage, adapter)
    await waitForScan(service)

    expect(getSave).toHaveBeenCalledTimes(1)
    expect(getSave).toHaveBeenCalledWith({
      gameId: 'emerald',
      adventureId: 'original',
    })
    expect(service.getSnapshot().results[definition.id]).toMatchObject({
      version: 3,
      owned: 1,
      entries: {
        pikachu: {
          status: 'owned',
          matches: [
            expect.objectContaining({
              originalTrainerName: 'RED',
              originalTrainerId: 12345,
            }),
          ],
        },
      },
    })
  })

  it('preserves other-game matches while replacing only a changed source', async () => {
    const { active, service } = await setup()
    await active.writeSecondarySave('ruby', new Uint8Array([2]))
    await vi.waitFor(
      () => {
        expect(
          service.getSnapshot().results[definition.id]?.entries.eevee.status
        ).toBe('owned')
      },
      { interval: 5 }
    )
    let result = service.getSnapshot().results[definition.id]!
    expect(result.entries.pikachu.matches[0]).toMatchObject({
      gameId: 'emerald',
    })
    expect(result.entries.eevee.matches[0]).toMatchObject({ gameId: 'ruby' })

    await active.replaceSave(new Uint8Array([4]))
    await vi.waitFor(
      () => {
        expect(
          service.getSnapshot().results[definition.id]?.entries.pikachu.status
        ).toBe('seen')
      },
      { interval: 5 }
    )
    result = service.getSnapshot().results[definition.id]!
    expect(result.entries.eevee).toMatchObject({
      status: 'owned',
      matches: [expect.objectContaining({ gameId: 'ruby' })],
    })

    await active.discardSecondarySave('ruby')
    await vi.waitFor(
      () => {
        expect(
          service.getSnapshot().results[definition.id]?.entries.eevee
        ).toMatchObject({
          status: 'seen',
          matches: [],
        })
      },
      { interval: 5 }
    )
  })

  it('scans only Camp Sites in the explicit no-game state', async () => {
    const storage = provider()
    await storage.putLabCollection(definition.id, definition)
    const camp = emptyCamp()
    camp.sites[0][0] = {
      id: 'mew',
      fileName: 'mew.pk3',
      bytes: new Uint8Array([151]),
      importedAt: '2026-10-20T00:00:00.000Z',
    }
    await storage.saveCamp(3, camp)
    const getSave = vi.spyOn(storage, 'getSave')
    const active = new ActiveGameService()
    const service = new CollectionsService(active)
    services.push(service)

    await active.select(null, storage, adapter)
    await waitForScan(service)

    expect(getSave).not.toHaveBeenCalled()
    expect(
      service.getSnapshot().results[definition.id]?.entries.mew
    ).toMatchObject({
      status: 'owned',
      matches: [expect.objectContaining({ camp: true })],
    })
  })

  it('retains matches at unreadable Camp positions', async () => {
    const { active, service } = await setup(true)
    const first = service.getSnapshot().results[definition.id]!
    expect(first.entries.mew.status).toBe('owned')
    const camp = emptyCamp()
    camp.sites[0][0] = {
      id: 'mew',
      fileName: 'mew.pk3',
      bytes: new Uint8Array([]),
      importedAt: '2026-10-20T00:00:00.000Z',
    }

    await active.replaceCamp(camp)
    await vi.waitFor(
      () => {
        expect(service.getSnapshot().results[definition.id]).not.toBe(first)
      },
      { interval: 5 }
    )

    expect(
      service.getSnapshot().results[definition.id]?.entries.mew
    ).toMatchObject({
      status: 'owned',
      matches: [expect.objectContaining({ camp: true })],
    })
  })
})

describe('CollectionsService background loading', () => {
  it('hydrates during save selection and does no collection I/O on a warm PC mount', async () => {
    const storage = provider()
    await storage.putLabCollection(definition.id, definition)
    await storage.putSave('emerald', new Uint8Array([1]))
    const adventures = storage.adventures!
    const save = await adventures.getSave({
      gameId: 'emerald',
      adventureId: 'original',
    })
    const delayedSave =
      deferred<Awaited<ReturnType<typeof adventures.getSave>>>()
    vi.spyOn(adventures, 'getSave').mockReturnValueOnce(delayedSave.promise)
    const list = vi.spyOn(storage, 'listLabCollections')
    const read = vi.spyOn(storage, 'getCollectionResult')
    const write = vi.spyOn(storage, 'putCollectionResult')
    const active = new ActiveGameService()
    const service = new CollectionsService(active)
    services.push(service)

    const selected = active.select('emerald', storage, adapter)
    await vi.waitFor(
      () =>
        expect(service.getSnapshot().definitions).toContainEqual(definition),
      { interval: 5 }
    )
    const count = service.getSnapshot().definitions.length
    expect(active.getSnapshot().status).toBe('loading')
    expect(read).toHaveBeenCalledTimes(count)
    expect(write).not.toHaveBeenCalled()

    delayedSave.resolve(save)
    await selected
    await waitForScan(service)
    await service.rebuildMissing()
    service.selectProvider(storage)
    await service.rebuildMissing()

    expect(list).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledTimes(count)
    expect(write).toHaveBeenCalledTimes(count)
  })

  it('keeps a stored result intact when hydration fails and retries the read', async () => {
    const first = await setup()
    const storage = first.storage
    const original = first.service.getSnapshot().results[definition.id]
    first.service.dispose()
    const read = storage.getCollectionResult.bind(storage)
    let failRead = true
    vi.spyOn(storage, 'getCollectionResult').mockImplementation((id) => {
      if (id === definition.id && failRead)
        return Promise.reject(new Error('Unavailable'))
      return read(id)
    })
    const write = vi.spyOn(storage, 'putCollectionResult')
    const service = new CollectionsService(first.active)
    services.push(service)
    await vi.waitFor(() => expect(service.getSnapshot().status).toBe('error'), {
      interval: 5,
    })
    expect(write).not.toHaveBeenCalled()
    expect(await read(definition.id)).toEqual(original)

    failRead = false
    await service.retry()
    await waitForScan(service)
    expect(
      service.getSnapshot().results[definition.id]?.entries.pikachu.firstOwnedAt
    ).toBe(original?.entries.pikachu.firstOwnedAt)
  })

  it('switches providers while a previous scan write is pending', async () => {
    const old = provider()
    const next = provider()
    await old.putLabCollection(definition.id, definition)
    await old.putSave('emerald', new Uint8Array([1]))
    await next.putSave('ruby', new Uint8Array([2]))
    const blocked = deferred<void>()
    const started = deferred<void>()
    const write = old.putCollectionResult.bind(old)
    const oldWrites = vi
      .spyOn(old, 'putCollectionResult')
      .mockImplementationOnce(async (result) => {
        started.resolve()
        await blocked.promise
        await write(result)
      })
    const active = new ActiveGameService()
    const service = new CollectionsService(active)
    services.push(service)
    await active.select('emerald', old, adapter)
    await started.promise

    await active.select('ruby', next, adapter)
    await waitForScan(service, 'gen3-living-dex')
    expect(service.getSnapshot().provider).toBe(next)
    expect(service.getSnapshot().definitions).not.toContainEqual(definition)
    blocked.resolve()
    // The interrupted provider write finishes without publishing or issuing
    // more writes. Returning to that provider hydrates its files again.
    await blocked.promise
    expect(service.getSnapshot().provider).toBe(next)
    expect(oldWrites).toHaveBeenCalledTimes(1)
  })

  it('ignores hydration from an account that was switched out', async () => {
    const old = provider()
    await old.putLabCollection(definition.id, definition)
    const uploads = await old.listLabCollections()
    const delayedUploads = deferred<unknown[]>()
    const started = deferred<void>()
    vi.spyOn(old, 'listLabCollections').mockImplementationOnce(() => {
      started.resolve()
      return delayedUploads.promise
    })
    const readOld = vi.spyOn(old, 'getCollectionResult')
    const active = new ActiveGameService()
    const service = new CollectionsService(active)
    services.push(service)

    service.selectProvider(old)
    await started.promise
    service.clearProvider()
    delayedUploads.resolve(uploads)
    const next = provider()
    await active.select(null, next, adapter)
    await waitForScan(service, 'gen3-living-dex')

    expect(readOld).not.toHaveBeenCalled()
    expect(service.getSnapshot().provider).toBe(next)
    expect(service.getSnapshot().definitions).not.toContainEqual(definition)
  })

  it('refreshes a reloaded trade save without rehydrating the same provider', async () => {
    const { storage, active, service } = await setup()
    const list = vi.spyOn(storage, 'listLabCollections')
    const cached = service.getSnapshot().results[definition.id]
    await storage.putSave('emerald', new Uint8Array([4]))
    active.clear()
    expect(service.getSnapshot().results[definition.id]).toBe(cached)
    await active.select('emerald', storage, adapter)
    await vi.waitFor(
      () => {
        expect(
          service.getSnapshot().results[definition.id]?.entries.pikachu.status
        ).toBe('seen')
      },
      { interval: 5 }
    )
    expect(list).not.toHaveBeenCalled()
  })

  it('keeps cached progress visible while switching games and skips a superseded selection', async () => {
    const { storage, active, service } = await setup()
    const cached = service.getSnapshot().results[definition.id]
    await storage.putSave('ruby', new Uint8Array([2]))
    const ruby = await storage.getSave('ruby')
    const delayedSave = deferred<typeof ruby>()
    vi.spyOn(storage, 'getSave').mockReturnValueOnce(delayedSave.promise)
    const write = vi.spyOn(storage, 'putCollectionResult')

    const abandoned = active.select('ruby', storage, adapter)
    expect(service.getSnapshot().results[definition.id]).toBe(cached)
    await active.select('emerald', storage, adapter)
    delayedSave.resolve(ruby)
    await abandoned
    await vi.waitFor(
      () => {
        expect(service.getSnapshot().results[definition.id]).not.toBe(cached)
      },
      { interval: 5 }
    )

    expect(service.getSnapshot().results[definition.id]?.sources).toEqual([
      expect.objectContaining({ gameId: 'emerald' }),
    ])
    expect(write).toHaveBeenCalledTimes(
      service.getSnapshot().definitions.length
    )
  })

  it('ignores save and Camp edits until they are committed', async () => {
    const { storage, active, service } = await setup()
    const cached = service.getSnapshot().results[definition.id]
    const write = vi.spyOn(storage, 'putCollectionResult')
    active.editSave((save) => save.setBoxSlot({ box: 0, slot: 0 }, null))
    active.editCamp((camp) => {
      camp.sites[0][0] = {
        id: 'mew',
        fileName: 'mew.pk3',
        bytes: new Uint8Array([151]),
        importedAt: '2026-10-20T00:00:00.000Z',
      }
    })
    await service.rebuildMissing()

    expect(service.getSnapshot().results[definition.id]).toBe(cached)
    expect(write).not.toHaveBeenCalled()
    await active.commitDraft()
    await vi.waitFor(
      () => {
        expect(
          service.getSnapshot().results[definition.id]?.entries.mew.status
        ).toBe('owned')
      },
      { interval: 5 }
    )
  })

  it('coalesces commits while keeping changes that arrive during a scan', async () => {
    const { storage, active, service } = await setup()
    const blocked = deferred<void>()
    const started = deferred<void>()
    const write = storage.putCollectionResult.bind(storage)
    vi.spyOn(storage, 'putCollectionResult').mockImplementationOnce(
      async (result) => {
        started.resolve()
        await blocked.promise
        await write(result)
      }
    )

    const refresh = service.refresh()
    await started.promise
    await active.replaceSave(new Uint8Array([4]))
    await active.replaceSave(new Uint8Array([1]))
    const count = service.getSnapshot().definitions.length
    const writes = vi.mocked(storage.putCollectionResult)
    blocked.resolve()
    await refresh
    expect(writes).toHaveBeenCalledTimes(count * 2)
    expect(
      service.getSnapshot().results[definition.id]?.entries.pikachu.status
    ).toBe('owned')
  })

  it('serializes a history clear with a scan and rebuilds only the cleared result', async () => {
    const { storage, service } = await setup()
    const refresh = service.refresh()
    const clear = service.resetHistory(storage, definition.id)
    await Promise.all([refresh, clear])
    expect(service.getSnapshot().results[definition.id]).toBeNull()
    expect(await storage.getCollectionResult(definition.id)).toBeNull()

    const writes = vi.spyOn(storage, 'putCollectionResult')
    await service.rebuildMissing()
    expect(writes).toHaveBeenCalledTimes(1)
    expect(writes).toHaveBeenCalledWith(
      expect.objectContaining({ collectionId: definition.id })
    )
    expect(
      service.getSnapshot().results[definition.id]?.entries.pikachu.status
    ).toBe('owned')
  })

  it('shares upload and deletion state without re-reading the provider', async () => {
    const { storage, service } = await setup()
    const list = vi.spyOn(storage, 'listLabCollections')
    const read = vi.spyOn(storage, 'getCollectionResult')
    const upload = { ...definition, id: 'new-collection' }
    await service.saveDefinition(storage, upload)
    await waitForScan(service, upload.id)
    expect(service.getSnapshot().definitions).toContainEqual(upload)
    expect(list).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()

    service.setEnabled([upload.id])
    await service.saveEdits(
      storage,
      editRemove(service.getSnapshot().definitions, NO_EDITS, upload.id)
    )
    expect(service.getSnapshot().definitions).not.toContainEqual(upload)
    expect(service.getSnapshot().results).not.toHaveProperty(upload.id)
    expect(service.getSnapshot().enabledIds).toEqual(['gen3-living-dex'])
    expect(await storage.getCollectionResult(upload.id)).toBeNull()
  })
})

describe('CollectionsService session state', () => {
  it('tracks enabled collections, recency, aggregate progress, and workspace state', async () => {
    const { service } = await setup()
    const builtInId = service
      .getSnapshot()
      .definitions.find((item) => item.id !== definition.id)!.id
    service.setEnabled([definition.id, builtInId])
    service.openCollection(builtInId)
    service.openCollection(definition.id)
    service.updateWorkspace(definition.id, {
      selectedEntryId: 'pikachu',
      query: 'pika',
      filter: 'registered',
      scrollTop: 240,
    })

    const snapshot = service.getSnapshot()
    expect(snapshot.recentIds.slice(0, 2)).toEqual([definition.id, builtInId])
    expect(snapshot.overflowIds).toEqual([])
    expect(snapshot.workspaces[definition.id]).toMatchObject({
      selectedEntryId: 'pikachu',
      query: 'pika',
      filter: 'registered',
      scrollTop: 240,
    })
    const expected = [definition.id, builtInId].reduce(
      (sum, id) => {
        const result = snapshot.results[id]!
        return {
          registered: sum.registered + result.owned + result.seen,
          total: sum.total + result.total,
        }
      },
      { registered: 0, total: 0 }
    )
    expect({ registered: snapshot.registered, total: snapshot.total }).toEqual(
      expected
    )

    service.setEnabled([builtInId])
    expect(service.getSnapshot().currentId).toBe(builtInId)
    expect(() => service.setEnabled([])).toThrow(/At least one/)
  })

  it('clears provider-scoped PC session state on an account change', async () => {
    const { active, service } = await setup()
    const builtInId = service
      .getSnapshot()
      .definitions.find((item) => item.id !== definition.id)!.id
    service.setEnabled([definition.id])
    service.updateWorkspace(definition.id, { query: 'remember me' })

    const next = provider()
    await next.putLabCollection(definition.id, definition)
    await next.putSave('emerald', new Uint8Array([1]))
    await active.select('emerald', next, adapter)
    await waitForScan(service)

    const snapshot = service.getSnapshot()
    expect(snapshot.provider).toBe(next)
    expect(snapshot.enabledIds).toContain(builtInId)
    expect(snapshot.workspaces).toEqual({})
  })
})
