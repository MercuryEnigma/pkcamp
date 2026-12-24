import { describe, expect, it, vi } from 'vitest'
import { AdventureStore, type AdventureListing } from './adventureStore'
import { MemoryFileStore } from './fileStore'

const gameId = 'emerald'
async function setup() {
  const store = new AdventureStore(new MemoryFileStore())
  const id = await store.create(gameId, 'Cha1', {
    kind: 'hack',
    slug: 'cha1',
    outputHash: 'a'.repeat(64),
    inspectable: false,
  })
  for (const adventureId of ['original', id])
    await store.commit({ gameId, adventureId }, new Uint8Array([0]), null)
  return { store, id, selection: store.selection(gameId) }
}

describe('adventure selection', () => {
  it('keeps a new run out of selection until its first save', async () => {
    const { store } = await setup()
    const tab = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: tab.get.bind(tab),
      setItem: tab.set.bind(tab),
      removeItem: tab.delete.bind(tab),
    })
    try {
      const begin = () =>
        ({
          gameId,
          adventureId: store.begin(gameId, '', { kind: 'stock' }),
        }) as const
      const draft = begin()
      await store.setActive(draft)
      expect((await store.active(gameId)).id).toBe('original')
      expect((await store.list(gameId)).adventures).toHaveLength(2)
      store.dropPending(draft)
      expect(await store.get(draft)).toBeNull()
      const saved = begin()
      await store.commit(saved, new Uint8Array([3]), null)
      expect((await store.active(gameId)).id).toBe(saved.adventureId)
      expect(tab.size).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('recovers the newest save when an older client selected an empty run', async () => {
    const { store, id } = await setup()
    const empty = await store.create(gameId, '', { kind: 'stock' })
    await store.setActive({ gameId, adventureId: empty })
    expect((await store.active(gameId)).id).toBe(id)
  })

  it('shares a selected row across subscribers, scoped to one store and game', async () => {
    const { store, id, selection } = await setup()
    const lab = store.selection(gameId)
    expect(lab).toBe(selection)
    expect(store.selection('ruby')).not.toBe(selection)
    expect((await setup()).selection).not.toBe(selection)
    const changed = vi.fn()
    const release = lab.subscribe(changed)
    await selection.refresh()
    expect(changed).toHaveBeenCalledOnce()
    expect(lab.getSnapshot().active?.id).toBe('original')
    await selection.select(id)
    const { listing, active } = lab.getSnapshot()
    expect(active?.name).toBe('Cha1')
    expect(active?.id).toBe(listing?.activeId)
    expect((await store.active(gameId)).id).toBe(id)
    await store.commit(
      { gameId, adventureId: id },
      new Uint8Array([1]),
      active!.save!.id,
      undefined,
      'RED'
    )
    await selection.refresh()
    expect(lab.getSnapshot().active?.save?.trainer).toBe('RED')
    release()
    changed.mockClear()
    await selection.select('original')
    expect(changed).not.toHaveBeenCalled()
  })

  it('ignores a stale listing returned after a newer selection', async () => {
    const { store, id, selection } = await setup()
    const stale = await store.list(gameId)
    let release!: (value: AdventureListing) => void
    const delayed = new Promise<AdventureListing>((resolve) => {
      release = resolve
    })
    vi.spyOn(store, 'list').mockReturnValueOnce(delayed)
    const unsubscribe = selection.subscribe(vi.fn())
    await selection.select(id)
    release(stale)
    await delayed
    expect(selection.getSnapshot().active?.id).toBe(id)
    unsubscribe()
  })

  it('keeps the last successful selection on failure and serializes subsequent switches', async () => {
    const { store, id, selection } = await setup()
    await selection.select(id)
    await expect(selection.select('unknown')).rejects.toThrow()
    expect(selection.getSnapshot().active?.id).toBe(id)
    await Promise.all([
      selection.select('original'),
      selection.select(id),
      selection.select('original'),
    ])
    expect(selection.getSnapshot().active?.id).toBe('original')
    expect((await store.active(gameId)).id).toBe('original')
  })
})
