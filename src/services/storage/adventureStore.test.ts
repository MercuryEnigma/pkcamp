import { describe, expect, it, vi } from 'vitest'
import {
  AdventureConflict,
  incompatibleHack,
  latestAdventureSave,
  AdventureStore,
  ORIGINAL_ADVENTURE,
} from './adventureStore'
import { MemoryFileStore } from './fileStore'
import { DropboxFileStore } from './dropbox/dropboxFileStore'
import { createFakeDropbox } from './dropbox/fakeDropbox'
import { copyLocalToDropbox } from './dropbox/copyLocalToDropbox'

const gameId = 'emerald'
const original = { gameId, adventureId: ORIGINAL_ADVENTURE } as const
const stock = { kind: 'stock' } as const
const bytes = (value: number) => new Uint8Array([value])

describe('adventure saves', () => {
  it('reuses a warm snapshot only for its exact commit and gives each reader a copy', async () => {
    const files = new MemoryFileStore()
    const store = new AdventureStore(files)
    const first = await store.commit(original, bytes(1), null)
    const active = await store.active(gameId)
    const read = vi.spyOn(files, 'readVersioned')
    store.preloadSave(gameId, active)
    store.preloadSave(gameId, active)
    const save = await store.getSave(original)
    save!.bytes[0] = 9
    expect((await store.getSave(original))?.bytes).toEqual(bytes(1))
    expect(
      read.mock.calls.filter(([path]) => path.endsWith('.sav'))
    ).toHaveLength(1)
    await new AdventureStore(files).commit(original, bytes(2), first.commitId)
    expect((await store.getSave(original))?.bytes).toEqual(bytes(2))
  })

  it('retries a failed background save read on selection', async () => {
    const files = new MemoryFileStore()
    const store = new AdventureStore(files)
    await store.commit(original, bytes(7), null)
    const active = await store.active(gameId)
    vi.spyOn(files, 'readVersioned').mockRejectedValueOnce(new Error('offline'))
    store.preloadSave(gameId, active)
    expect((await store.getSave(original))?.bytes).toEqual(bytes(7))
  })

  it('uses the newest saved OT even when another adventure is active or played later', async () => {
    let now = new Date('2026-07-01T12:00:00Z')
    const store = new AdventureStore(new MemoryFileStore(), () => now)
    const latest = async () =>
      latestAdventureSave((await store.list(gameId)).adventures)
    expect(await latest()).toBeNull()
    const id = await store.create(gameId, 'Hack', {
      kind: 'hack',
      slug: 'test',
      outputHash: 'a'.repeat(64),
      inspectable: false,
    })
    const hack = { gameId, adventureId: id } as const
    await store.commit(original, bytes(1), null, undefined, 'MAY')
    const first = await store.commit(hack, bytes(2), null, undefined, 'RED')
    expect((await latest())?.trainer).toBe('RED')
    now = new Date('2026-07-02T12:00:00Z')
    await store.setActive(original)
    await store.markPlayed(original)
    expect((await latest())?.trainer).toBe('RED')
    expect(incompatibleHack(await store.active(gameId))).toBe(false)
    await store.setActive(hack)
    await store.markPlayed(hack)
    expect(incompatibleHack(await store.active(gameId))).toBe(true)
    await store.commit(hack, bytes(3), first.commitId, undefined, null)
    expect((await latest())?.trainer).toBeNull()
  })

  it('adopts the original once, retains daily previous saves, and sees later legacy writes', async () => {
    const fileStore = new MemoryFileStore()
    let today = new Date(2026, 6, 2, 14)
    const store = new AdventureStore(fileStore, () => today)
    const legacyPath = 'saves/emerald/2026-07-01/current.sav'
    await fileStore.write(legacyPath, bytes(1), new Date(2026, 6, 1, 14))
    const legacy = await store.getSave(original)
    const adopted = await store.commit(original, bytes(2), legacy!.commitId)
    const additional = await store.create(gameId, 'Second journey', stock)
    const second = { gameId, adventureId: additional } as const
    await store.commit(second, bytes(8), null)
    await store.setActive(second)
    await store.markPlayed(second)
    expect((await store.list(gameId)).activeId).toBe(additional)
    expect(await store.previous(original)).toEqual(bytes(1))
    expect(await store.previous(second)).toBeNull()
    expect((await store.getSave(original))?.bytes).toEqual(bytes(2))
    expect((await store.getSave(second))?.bytes).toEqual(bytes(8))

    today = new Date(2026, 6, 3, 14)
    await store.commit(original, bytes(3), adopted.commitId)
    expect(await store.previous(original)).toEqual(bytes(2))
    expect((await fileStore.read(legacyPath))?.bytes).toEqual(bytes(1))
    expect((await store.list(gameId)).legacyRecovery).toBe(false)

    await fileStore.write(legacyPath, bytes(4))
    expect((await store.list(gameId)).legacyRecovery).toBe(true)
    const recovered = await store.recoverLegacy(gameId, 'Recovered')
    expect(
      (await store.getSave({ gameId, adventureId: recovered! }))?.bytes
    ).toEqual(bytes(4))
    expect((await store.list(gameId)).legacyRecovery).toBe(false)
  })

  it('merges different Dropbox adventure writes and prevents same-run updates from overwriting each other', async () => {
    const fake = createFakeDropbox()
    const connect = () =>
      new AdventureStore(
        new DropboxFileStore(
          {
            getAccessToken: async () => 'temporary-token',
          },
          { fetch: fake.fetch }
        )
      )
    const first = connect()
    const other = connect()
    const second = {
      gameId,
      adventureId: await first.create(gameId, 'Second journey', stock),
    } as const
    const operations = await Promise.allSettled([
      first.commit(original, bytes(1), null, 'operation-1'),
      other.commit(original, bytes(2), null, 'operation-2'),
      other.commit(second, bytes(3), null, 'operation-3'),
    ])
    expect(
      operations.slice(0, 2).filter((result) => result.status === 'fulfilled')
    ).toHaveLength(1)
    const lost = operations
      .slice(0, 2)
      .find((result) => result.status === 'rejected')
    expect(lost?.reason).toBeInstanceOf(AdventureConflict)
    expect(operations[2].status).toBe('fulfilled')
    const saved = await first.getSave(original)
    await expect(
      other.commit(original, saved!.bytes, null, saved!.commitId)
    ).resolves.toMatchObject({ commitId: saved!.commitId })
    expect((await first.getSave(second))?.bytes).toEqual(bytes(3))
  })

  it('preserves a divergent local adventure once across repeated Dropbox imports', async () => {
    const local = new MemoryFileStore()
    const cloud = new MemoryFileStore()
    const home = new AdventureStore(local)
    const remote = new AdventureStore(cloud)
    const id = await home.create(gameId, 'Challenge', stock)
    const ref = { gameId, adventureId: id } as const
    const base = await home.commit(ref, bytes(1), null)
    await copyLocalToDropbox(local, cloud)
    await home.commit(ref, bytes(2), base.commitId)
    await remote.commit(ref, bytes(3), base.commitId)
    await remote.setActive(ref)
    await copyLocalToDropbox(local, cloud)
    await copyLocalToDropbox(local, cloud)
    const listing = await remote.list(gameId)
    expect(listing.activeId).toBe(id)
    const copies = listing.adventures.filter((adventure) =>
      adventure.name.startsWith('Challenge')
    )
    expect(copies).toHaveLength(2)
    expect((await remote.getSave(ref))?.bytes).toEqual(bytes(3))
    const copy = copies.find((adventure) => adventure.id !== id)!
    expect(
      (await remote.getSave({ gameId, adventureId: copy.id }))?.bytes
    ).toEqual(bytes(2))
  })
})
