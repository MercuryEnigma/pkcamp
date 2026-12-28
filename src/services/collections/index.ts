import { activeStockSave } from '../storage/adventureAccess'
import { i18n } from '../i18n'
import type { Gen3GameId } from '../saveLibrary'
import type {
  CampPosition,
  StorageProvider,
  StoredCollectionMatch,
  StoredCollectionResult,
  StoredSave,
} from '../storage'
import {
  activeGame,
  type ActiveGameChange,
  type ActiveGameService,
  type CommittedActiveGameView,
} from '../activeGame'
import {
  BUILT_IN_COLLECTIONS,
  FAVORITES_ID,
  isBuiltInId,
} from '../../pages/pokestorage/lab/builtInCollections'
import type {
  CollectionDefinition,
  ScannedPokemon,
} from '../../pages/pokestorage/lab/collectionTypes'
import { evaluateCollection } from '../../pages/pokestorage/lab/evaluateCollection'
import {
  discardUploadedCollection,
  loadUploadedCollections,
  saveUploadedCollection,
} from '../../pages/pokestorage/lab/labStore'
import { scanCamp } from '../../pages/pokestorage/lab/scanCamp'
import { hasEdits, type CollectionEdits } from './edits'
import { identityForEntry, identityKey, pokemonIdentity } from './identity'
import { toStoredMatch } from '../../pages/pokestorage/lab/collectionResults'

export type CollectionsStatus =
  'idle' | 'loading' | 'scanning' | 'ready' | 'error'
export type CollectionFilter = 'all' | 'registered' | 'missing' | 'visiting'

export interface CollectionWorkspace {
  selectedEntryId: string | null
  query: string
  filter: CollectionFilter
  scrollTop: number
}

export interface CollectionsSnapshot {
  status: CollectionsStatus
  provider: StorageProvider | null
  definitions: readonly CollectionDefinition[]
  results: Readonly<Record<string, StoredCollectionResult | null>>
  errors: Readonly<Record<string, string>>
  enabledIds: readonly string[]
  recentIds: readonly string[]
  overflowIds: readonly string[]
  currentId: string | null
  workspaces: Readonly<Record<string, CollectionWorkspace>>
  registered: number
  total: number
  revision: number
  error: Error | null
}

const EMPTY_WORKSPACE: CollectionWorkspace = Object.freeze({
  selectedEntryId: null,
  query: '',
  filter: 'all',
  scrollTop: 0,
})

export const EMPTY_COLLECTIONS: CollectionsSnapshot = Object.freeze({
  status: 'idle',
  provider: null,
  definitions: [],
  results: {},
  errors: {},
  enabledIds: [],
  recentIds: [],
  overflowIds: [],
  currentId: null,
  workspaces: {},
  registered: 0,
  total: 0,
  revision: 0,
  error: null,
})

type ScanSource = Gen3GameId | 'camp'

interface ScannedSource {
  source: ScanSource
  adventureId?: string
  savedAdventures?: Set<string>
  pokemon: ScannedPokemon[]
  saveUpdatedAt: Date | null
  campFingerprint: string | null
  unreadableCampPositions: Set<string>
}

function errorFrom(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause))
}

function campPositionKey(position: CampPosition): string {
  return `${position.site}:${position.index}`
}

function scanSave(
  gameId: Gen3GameId,
  save: NonNullable<CommittedActiveGameView['save']>,
  adventureId?: string
): ScannedPokemon[] {
  const pokemon: ScannedPokemon[] = []
  for (const [partySlot, node] of save.party.entries()) {
    if (node)
      pokemon.push({
        node,
        source: { gameId, adventureId, partySlot, location: 'party' },
      })
  }
  save.boxes.forEach((box, boxIndex) => {
    box.slots.forEach((node, slot) => {
      if (!node) return
      pokemon.push({
        node,
        source: {
          gameId,
          adventureId,
          location: { box: boxIndex, slot },
          boxName: box.name,
        },
      })
    })
  })
  return pokemon
}

function allDefinitions(saved: readonly CollectionDefinition[]) {
  const favorites = saved.find((d) => d.id === FAVORITES_ID)
  return [
    ...BUILT_IN_COLLECTIONS.map((d) =>
      d.id === FAVORITES_ID && favorites ? favorites : d
    ),
    ...saved
      .filter((d) => !isBuiltInId(d.id))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ]
}

/** Progress totals and recent tabs follow from the rest of a snapshot. */
function deriveSnapshot(snapshot: CollectionsSnapshot): CollectionsSnapshot {
  const enabled = new Set(snapshot.enabledIds)
  let registered = 0
  let total = 0
  for (const definition of snapshot.definitions) {
    if (!enabled.has(definition.id)) continue
    const result = snapshot.results[definition.id]
    registered += result ? result.owned + result.seen : 0
    total += result?.total ?? Object.keys(definition.pokemon).length
  }
  const recentIds = snapshot.recentIds.filter((id) => enabled.has(id))
  const visibleRecent = recentIds.slice(0, 2)
  const overflowIds = snapshot.enabledIds.filter(
    (id) => !visibleRecent.includes(id)
  )
  return { ...snapshot, registered, total, recentIds, overflowIds }
}

function matchIsSource(
  match: StoredCollectionMatch,
  source: ScanSource
): boolean {
  return source === 'camp'
    ? 'camp' in match
    : !('camp' in match) && match.gameId === source
}

function retainMatch(
  match: StoredCollectionMatch,
  scan: ScannedSource,
  definitionChanged: boolean
): boolean {
  if (definitionChanged) return false
  if (!matchIsSource(match, scan.source)) return true
  if (
    !('camp' in match) &&
    scan.adventureId &&
    (match.adventureId ?? 'original') !== scan.adventureId
  )
    return scan.savedAdventures?.has(match.adventureId ?? 'original') ?? true
  if (scan.source !== 'camp' || !('camp' in match)) return false
  return scan.unreadableCampPositions.has(campPositionKey(match.location))
}

// When a player adds a Pokémon from the PC, it may be in a different
// adventure. Reuse the Dex's last scan of that save until it is opened again.
function knownIndividuals(
  definitions: readonly CollectionDefinition[],
  results: CollectionsSnapshot['results']
) {
  const matches = new Map<string, StoredCollectionMatch[]>()
  for (const entry of Object.values(
    results['gen3-living-dex']?.entries ?? {}
  )) {
    for (const match of entry.matches) {
      const identity = pokemonIdentity(match)
      if (!identity) continue
      const key = identityKey(identity)
      const list = matches.get(key) ?? []
      list.push(match)
      matches.set(key, list)
    }
  }
  const history = new Map<string, StoredCollectionResult['entries'][string]>()
  for (const definition of definitions) {
    const entries = results[definition.id]?.entries
    if (!entries) continue
    for (const [key, criteria] of Object.entries(definition.pokemon)) {
      const identity = identityForEntry(criteria)
      if (identity && entries[key]?.lastKnown)
        history.set(identityKey(identity), entries[key])
    }
  }
  return { matches, history }
}

function mergeDefinition(
  definition: CollectionDefinition,
  previous: StoredCollectionResult | null,
  scans: readonly ScannedSource[],
  scannedAt: string,
  known?: ReturnType<typeof knownIndividuals>
): StoredCollectionResult {
  const definitionChanged =
    previous?.collectionVersion !== definition.metadata.version
  const evaluated = scans.map((scan) => ({
    scan,
    matches: evaluateCollection(definition, scan.pokemon),
  }))
  const entries: StoredCollectionResult['entries'] = {}
  let owned = 0
  let seen = 0

  for (const entryId of Object.keys(definition.pokemon)) {
    const identity = identityForEntry(definition.pokemon[entryId])
    const key = identity && identityKey(identity)
    const prior = previous?.entries[entryId]
    const before = prior ?? (key ? known?.history.get(key) : undefined)
    const priorMatches =
      prior?.matches ??
      (key ? known?.matches.get(key) : undefined) ??
      before?.matches ??
      []
    const retained = priorMatches.filter((match) =>
      scans.every((scan) =>
        retainMatch(match, scan, !!prior && definitionChanged)
      )
    )
    const rescanned = evaluated.flatMap(({ matches }) =>
      (matches[entryId]?.matches ?? []).map(toStoredMatch)
    )
    const matches = [...retained, ...rescanned]
    const latest =
      rescanned[0] ?? retained[0] ?? before?.matches[0] ?? before?.lastKnown
    const lastKnown =
      latest && identity
        ? {
            species: latest.species,
            form: latest.form,
            nickname: latest.nickname,
            shiny: latest.shiny,
            level: latest.level,
            originalTrainerName: latest.originalTrainerName,
            isEgg: latest.isEgg,
          }
        : undefined
    const wasRegistered =
      before?.status === 'owned' || before?.status === 'seen'
    if (matches.length > 0) {
      owned += 1
      entries[entryId] = {
        status: 'owned',
        ...(lastKnown && { lastKnown }),
        firstOwnedAt: before?.firstOwnedAt ?? scannedAt,
        lastOwnedAt:
          rescanned.length > 0 ? scannedAt : (before?.lastOwnedAt ?? scannedAt),
        matches,
      }
    } else if (wasRegistered) {
      seen += 1
      entries[entryId] = {
        status: 'seen',
        ...(lastKnown && { lastKnown }),
        ...(before?.firstOwnedAt ? { firstOwnedAt: before.firstOwnedAt } : {}),
        ...(before?.lastOwnedAt ? { lastOwnedAt: before.lastOwnedAt } : {}),
        matches: [],
      }
    } else {
      entries[entryId] = { status: 'unseen', matches: [] }
    }
  }

  const sources = (definitionChanged ? [] : (previous?.sources ?? []))
    .filter(
      (source) =>
        !scans.some(
          (scan) =>
            scan.source === source.gameId &&
            (!scan.adventureId ||
              (source.adventureId ?? 'original') === scan.adventureId ||
              (scan.savedAdventures &&
                !scan.savedAdventures.has(source.adventureId ?? 'original')))
        )
    )
    .concat(
      scans.flatMap((scan) =>
        scan.source !== 'camp' && scan.saveUpdatedAt
          ? [
              {
                gameId: scan.source,
                ...(scan.adventureId ? { adventureId: scan.adventureId } : {}),
                saveUpdatedAt: scan.saveUpdatedAt.toISOString(),
              },
            ]
          : []
      )
    )
  const campScan = scans.find((scan) => scan.source === 'camp')

  return {
    version:
      scans.some((scan) => scan.adventureId) || previous?.version === 3 ? 3 : 2,
    collectionId: definition.id,
    collectionName: definition.name,
    collectionVersion: definition.metadata.version,
    scannedAt,
    sources,
    ...(campScan?.campFingerprint
      ? { campFingerprint: campScan.campFingerprint }
      : !campScan && previous?.campFingerprint
        ? { campFingerprint: previous.campFingerprint }
        : {}),
    owned,
    seen,
    total: Object.keys(definition.pokemon).length,
    entries,
  }
}

interface CollectionSession {
  provider: StorageProvider
  hydrated: boolean
  hydration: Promise<void> | null
  drain: Promise<void> | null
  selectionScan: boolean
  // Plain projections from the last committed read, never the live Camp draft.
  scans: Map<ScanSource, ScannedSource>
  dirtySources: Set<ScanSource>
  pendingCollections: Set<string>
  results: Record<string, StoredCollectionResult | null>
}

export class CollectionsService {
  private readonly games: ActiveGameService
  private snapshot: CollectionsSnapshot = EMPTY_COLLECTIONS
  private readonly listeners = new Set<() => void>()
  private readonly unsubscribers: (() => void)[]
  private session: CollectionSession | null = null
  private readonly queues = new WeakMap<StorageProvider, Promise<void>>()
  // Edited definitions are new objects, and every scan publishes a new
  // results object, so this cache only skips work for unrelated updates
  // such as a workspace's scroll position.
  private readonly previews = new WeakMap<
    CollectionDefinition,
    { results: CollectionsSnapshot['results']; result: StoredCollectionResult }
  >()
  private scanContextVersion = 0
  private selectedGameId: string | null | undefined

  constructor(games: ActiveGameService = activeGame) {
    this.games = games
    this.unsubscribers = [
      games.subscribe(() => this.handleActiveSnapshot()),
      games.subscribeChanges((change) => this.handleActiveChange(change)),
    ]
    this.handleActiveSnapshot()
  }

  getSnapshot = (): CollectionsSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe()
    this.listeners.clear()
    this.session = null
  }

  clearProvider(): void {
    if (!this.session) return
    this.session = null
    this.selectedGameId = undefined
    this.scanContextVersion++
    this.publishDerived(EMPTY_COLLECTIONS)
  }

  /** Starts provider reads independently of the save adapter. */
  selectProvider(provider: StorageProvider): void {
    if (this.session?.provider === provider) return
    const session: CollectionSession = {
      provider,
      hydrated: false,
      hydration: null,
      drain: null,
      selectionScan: true,
      scans: new Map(),
      dirtySources: new Set(),
      pendingCollections: new Set(),
      results: {},
    }
    this.session = session
    this.selectedGameId = undefined
    this.scanContextVersion++
    void this.hydrate(session, EMPTY_COLLECTIONS)
  }

  /** Hydration publishes the saved results before the first scan runs.
   * Wait for both operations without triggering an extra scan on each visit. */
  async whenReady(): Promise<void> {
    const session = this.session
    if (!session) return
    await session.hydration
    await this.drain(session)
    if (this.session === session && this.snapshot.error)
      throw this.snapshot.error
  }

  async refresh(): Promise<void> {
    const session = this.session
    if (!session || this.games.getSnapshot().provider !== session.provider)
      return
    session.selectionScan = true
    await this.drain(session)
  }

  async refreshSource(
    provider: StorageProvider,
    gameId: Gen3GameId
  ): Promise<void> {
    const session = this.session
    if (!session || session.provider !== provider) return
    session.dirtySources.add(gameId)
    await this.drain(session)
  }

  async retry(): Promise<void> {
    const session = this.session
    if (!session) return
    if (!session.hydrated) await this.hydrate(session)
    else await this.refresh()
  }

  /** PC only requests work here after history has been cleared or a scan failed. */
  async rebuildMissing(): Promise<void> {
    const session = this.session
    if (!session?.hydrated || session.drain || session.selectionScan) return
    for (const definition of this.snapshot.definitions) {
      if (!session.results[definition.id])
        session.pendingCollections.add(definition.id)
    }
    await this.drain(session)
  }

  /** A page may also open a collection it created but has not saved yet. */
  openCollection(collectionId: string): void {
    const saved = this.snapshot.definitions.some(
      ({ id }) => id === collectionId
    )
    if (saved && !this.snapshot.enabledIds.includes(collectionId))
      throw new Error(
        i18n.t('services:collections.enableTheCollectionBeforeOpeningIt')
      )
    const recentIds = [
      collectionId,
      ...this.snapshot.recentIds.filter((id) => id !== collectionId),
    ].filter((id) => this.snapshot.enabledIds.includes(id))
    this.publishDerived({
      ...this.snapshot,
      currentId: collectionId,
      recentIds,
    })
  }

  setEnabled(collectionIds: readonly string[]): void {
    const available = new Set(this.snapshot.definitions.map((item) => item.id))
    const enabledIds = [...new Set(collectionIds)].filter((id) =>
      available.has(id)
    )
    if (enabledIds.length === 0)
      throw new Error(
        i18n.t('services:collections.atLeastOneCollectionMustRemainEnabled')
      )
    let recentIds = this.snapshot.recentIds.filter((id) =>
      enabledIds.includes(id)
    )
    const currentId = enabledIds.includes(this.snapshot.currentId ?? '')
      ? this.snapshot.currentId
      : (recentIds[0] ?? enabledIds[0])
    if (currentId)
      recentIds = [currentId, ...recentIds.filter((id) => id !== currentId)]
    this.publishDerived({
      ...this.snapshot,
      enabledIds,
      recentIds,
      currentId,
    })
  }

  updateWorkspace(
    collectionId: string,
    patch: Partial<CollectionWorkspace>
  ): void {
    // The selection may name an entry the collection lacks: an unsaved member,
    // or one an edit just removed. The PC decides what that shows.
    const current = this.snapshot.workspaces[collectionId] ?? EMPTY_WORKSPACE
    const workspace = { ...current, ...patch }
    this.publishDerived({
      ...this.snapshot,
      workspaces: { ...this.snapshot.workspaces, [collectionId]: workspace },
    })
  }

  async saveDefinition(
    provider: StorageProvider,
    definition: CollectionDefinition
  ): Promise<void> {
    if (isBuiltInId(definition.id))
      throw new Error(
        i18n.t('lab:useLabData.idIsABuiltInCollectionAndCannotBeReplaced', {
          id: definition.id,
        })
      )
    const session = this.requireSession(provider)
    await this.enqueue(provider, async () => {
      if (session !== this.session) return
      await this.persistDefinition(session, definition)
      if (session !== this.session) return
      void this.drain(session)
    })
    this.requireSession(provider)
  }

  /**
   * A page's view: the committed snapshot with that page's unsaved edits
   * applied. Edited collections are evaluated against the cached scans, so a
   * preview never reopens a save in PKHeX and never changes stored results.
   */
  preview(
    snapshot: CollectionsSnapshot,
    edits: CollectionEdits
  ): CollectionsSnapshot {
    const { changed, removed } = edits
    const current = snapshot.currentId
    if (!hasEdits(edits) && (!current || snapshot.enabledIds.includes(current)))
      return snapshot
    const saved = new Set(snapshot.definitions.map(({ id }) => id))
    const definitions = allDefinitions([
      ...snapshot.definitions.filter(
        ({ id }) => !changed.has(id) && !removed.has(id)
      ),
      ...changed.values(),
    ])
    let enabledIds = definitions
      .map(({ id }) => id)
      .filter((id) => snapshot.enabledIds.includes(id) || !saved.has(id))
    if (!enabledIds.length && definitions[0]) enabledIds = [definitions[0].id]
    const recent = snapshot.recentIds.filter((id) => enabledIds.includes(id))
    const currentId =
      current && enabledIds.includes(current)
        ? current
        : (recent[0] ?? enabledIds[0] ?? null)
    const workspaces = { ...snapshot.workspaces }
    const results = { ...snapshot.results }
    for (const id of removed) {
      delete workspaces[id]
      delete results[id]
    }
    for (const [id, definition] of changed) {
      const result = this.previewResult(snapshot, definition)
      if (result) results[id] = result
    }
    return deriveSnapshot({
      ...snapshot,
      definitions,
      enabledIds,
      currentId,
      recentIds: currentId
        ? [currentId, ...recent.filter((id) => id !== currentId)]
        : recent,
      workspaces,
      results,
    })
  }

  private previewResult(
    snapshot: CollectionsSnapshot,
    definition: CollectionDefinition
  ): StoredCollectionResult | null {
    const session = this.session
    if (!session || session.provider !== snapshot.provider) return null
    const cached = this.previews.get(definition)
    if (cached?.results === snapshot.results) return cached.result
    const scans = [...session.scans.values()]
    if (!scans.length) return null
    const result = mergeDefinition(
      definition,
      snapshot.results[definition.id] ?? null,
      scans,
      new Date().toISOString(),
      knownIndividuals(snapshot.definitions, snapshot.results)
    )
    this.previews.set(definition, { results: snapshot.results, result })
    return result
  }

  /**
   * Writes a page's edits through the provider queue: deletions, then new and
   * changed definitions. Reports every write that succeeded, so the page can
   * keep only the rest for a retry. Resolves once the saved collections'
   * results are current, so the page can drop its preview without a flicker.
   */
  async saveEdits(
    provider: StorageProvider,
    edits: CollectionEdits
  ): Promise<{ saved: string[]; error: Error | null }> {
    const session = this.requireSession(provider)
    const saved: string[] = []
    let error: Error | null = null
    try {
      await this.enqueue(provider, async () => {
        for (const id of edits.removed) {
          if (this.session !== session) return
          if (isBuiltInId(id)) continue
          await this.removeUploaded(session, id)
          saved.push(id)
        }
        for (const definition of edits.changed.values()) {
          if (this.session !== session) return
          await this.persistDefinition(session, definition)
          saved.push(definition.id)
        }
      })
    } catch (cause) {
      error = errorFrom(cause)
    }
    if (saved.length && this.session === session) await this.drain(session)
    return { saved, error }
  }

  private async persistDefinition(
    session: CollectionSession,
    definition: CollectionDefinition
  ) {
    await saveUploadedCollection(session.provider, definition)
    if (this.session !== session) return
    session.pendingCollections.add(definition.id)
    const before = this.snapshot
    const definitions = allDefinitions([
      ...before.definitions.filter((d) => d.id !== definition.id),
      definition,
    ])
    // A new collection starts enabled; an edited one keeps its workspace.
    const enabledIds = definitions
      .filter(
        (d) =>
          before.enabledIds.includes(d.id) ||
          !before.definitions.some((old) => old.id === d.id)
      )
      .map((d) => d.id)
    const currentId = enabledIds.includes(before.currentId ?? '')
      ? before.currentId
      : (enabledIds[0] ?? null)
    this.publishDerived({
      ...before,
      definitions,
      enabledIds,
      currentId,
      recentIds: currentId
        ? [currentId, ...before.recentIds.filter((id) => id !== currentId)]
        : before.recentIds,
    })
  }

  async resetHistory(provider: StorageProvider, id: string): Promise<void> {
    const session = this.requireSession(provider)
    await this.enqueue(provider, () => this.clearResult(session, id))
  }

  async removeAll(
    provider: StorageProvider
  ): Promise<{ id: string; error: string }[]> {
    const session = this.requireSession(provider)
    const failures: { id: string; error: string }[] = []
    await this.enqueue(provider, async () => {
      for (const definition of this.snapshot.definitions) {
        if (this.session !== session) return
        try {
          if (isBuiltInId(definition.id))
            await this.clearResult(session, definition.id)
          else await this.removeUploaded(session, definition.id)
        } catch (cause) {
          failures.push({ id: definition.id, error: errorFrom(cause).message })
        }
      }
    })
    return failures
  }

  private requireSession(provider: StorageProvider): CollectionSession {
    if (!this.session?.hydrated || this.session.provider !== provider)
      throw new Error(
        i18n.t('collections:LabCollectionData.loadingCollections')
      )
    return this.session
  }

  private async clearResult(
    session: CollectionSession,
    id: string
  ): Promise<void> {
    if (this.session !== session) return
    await session.provider.discardCollectionResult(id)
    if (this.session !== session) return
    session.pendingCollections.delete(id)
    session.results[id] = null
    this.publishResults(session)
  }

  private async removeUploaded(
    session: CollectionSession,
    id: string
  ): Promise<void> {
    if (this.session !== session) return
    await discardUploadedCollection(session.provider, id)
    if (this.session === session) {
      const definitions = this.snapshot.definitions.filter(
        (definition) => definition.id !== id
      )
      const enabled = this.snapshot.enabledIds.filter(
        (enabled) => enabled !== id
      )
      const workspaces = { ...this.snapshot.workspaces }
      delete workspaces[id]
      delete session.results[id]
      session.pendingCollections.delete(id)
      const currentId =
        this.snapshot.currentId === id
          ? (this.snapshot.recentIds.find((recent) =>
              enabled.includes(recent)
            ) ??
            enabled[0] ??
            definitions[0]?.id ??
            null)
          : this.snapshot.currentId
      this.publishDerived({
        ...this.snapshot,
        definitions,
        enabledIds: enabled.length ? enabled : currentId ? [currentId] : [],
        currentId,
        recentIds: currentId
          ? [
              currentId,
              ...this.snapshot.recentIds.filter(
                (recent) => recent !== currentId
              ),
            ]
          : [],
        workspaces,
        results: { ...session.results },
      })
    }
    await session.provider.discardCollectionResult(id)
  }

  private handleActiveSnapshot(): void {
    const active = this.games.getSnapshot()
    // The shell can already be hydrating another provider while PKHeX starts.
    if (active.provider) this.selectProvider(active.provider)
    const session = this.session
    if (!session) return
    if (active.status !== 'ready') {
      if (this.selectedGameId !== undefined) {
        this.selectedGameId = undefined
        this.scanContextVersion++
        session.selectionScan = true
      }
      return
    }
    const key =
      active.gameId && `${active.gameId}:${active.adventure?.id ?? ''}`
    if (this.selectedGameId === key) return
    this.selectedGameId = key
    this.scanContextVersion++
    session.selectionScan = true
    void this.drain(session)
  }

  private handleActiveChange(change: ActiveGameChange): void {
    const session = this.session
    if (session?.provider !== change.provider) return
    const source = change.kind === 'camp' ? 'camp' : change.gameId
    if (!source) return
    session.dirtySources.add(source)
    void this.drain(session)
  }

  private initialSources(gameId: Gen3GameId | null): ScanSource[] {
    return gameId ? [gameId, 'camp'] : ['camp']
  }

  private enqueue(
    provider: StorageProvider,
    operation: () => Promise<void>
  ): Promise<void> {
    const task = (this.queues.get(provider) ?? Promise.resolve()).then(
      operation
    )
    this.queues.set(
      provider,
      task.catch(() => {})
    )
    return task
  }

  private hydrate(
    session: CollectionSession,
    snapshot = this.snapshot
  ): Promise<void> {
    if (session.hydration) return session.hydration
    this.publishDerived({
      ...snapshot,
      status: 'loading',
      provider: session.provider,
      error: null,
    })
    session.hydration = this.enqueue(session.provider, async () => {
      if (this.session !== session) return
      try {
        const definitions = allDefinitions(
          await loadUploadedCollections(session.provider)
        )
        if (this.session !== session) return
        const results = Object.fromEntries(
          await Promise.all(
            definitions.map(async ({ id }) => {
              const result = await session.provider.getCollectionResult(id)
              // Legacy matches without an adventure ID belong to the original save.
              // Keep their registration even if that save is no longer selected.
              return [id, result] as const
            })
          )
        )
        if (this.session !== session) return
        session.hydrated = true
        session.results = results
        const enabledIds = definitions.map(({ id }) => id)
        const currentId = enabledIds[0] ?? null
        this.publishDerived({
          ...this.snapshot,
          status: 'ready',
          definitions,
          results: { ...results },
          enabledIds,
          currentId,
          recentIds: currentId ? [currentId] : [],
        })
        void this.drain(session)
      } catch (cause) {
        // Unknown results may contain history. A failed read must never become
        // a missing result that the next scan can overwrite.
        if (this.session === session) this.publishError(cause)
      }
    }).finally(() => {
      session.hydration = null
    })
    return session.hydration
  }

  private drain(session: CollectionSession): Promise<void> {
    if (session.drain) return session.drain
    if (!this.canScan(session) || !this.hasPendingScan(session))
      return Promise.resolve()
    let failed = false
    session.drain = this.enqueue(session.provider, async () => {
      while (this.canScan(session) && this.hasPendingScan(session)) {
        if (await this.runScan(session)) continue
        failed = true
        break
      }
    }).finally(() => {
      session.drain = null
      if (!failed) return this.drain(session)
    })
    return session.drain
  }

  private canScan(session: CollectionSession): boolean {
    const active = this.games.getSnapshot()
    return (
      this.session === session &&
      session.hydrated &&
      active.status === 'ready' &&
      active.provider === session.provider
    )
  }

  private hasPendingScan(session: CollectionSession): boolean {
    return (
      session.selectionScan ||
      session.dirtySources.size > 0 ||
      session.pendingCollections.size > 0
    )
  }

  private async runScan(session: CollectionSession): Promise<boolean> {
    const gameId = this.games.getSnapshot().gameId
    const context = this.scanContextVersion
    const current = () =>
      this.session === session && context === this.scanContextVersion
    const selectionScan = session.selectionScan
    const dirtySources = [...session.dirtySources]
    const pendingCollections = new Set(session.pendingCollections)
    session.selectionScan = false
    session.dirtySources.clear()
    session.pendingCollections.clear()

    const sources = new Set(dirtySources)
    if (selectionScan)
      for (const source of this.initialSources(gameId)) sources.add(source)
    // A cleared result has no previous matches. Rebuild it from both selected
    // sources even when a commit requested only one changed source.
    const fullSources = new Set(sources)
    const definitions = this.snapshot.definitions.filter(
      ({ id }) => sources.size > 0 || pendingCollections.has(id)
    )
    if (
      definitions.some(
        ({ id }) => pendingCollections.has(id) || !session.results[id]
      )
    ) {
      for (const source of this.initialSources(gameId)) fullSources.add(source)
    }
    if (!definitions.length) return true

    this.publishDerived({ ...this.snapshot, status: 'scanning', error: null })
    const errors: Record<string, string> = {}
    let failure: unknown
    try {
      const toRead = [...fullSources].filter(
        (source) => sources.has(source) || !session.scans.has(source)
      )
      const stored = new Map(
        await Promise.all(
          toRead.flatMap((source) =>
            source !== 'camp' && source !== gameId
              ? [
                  activeStockSave(session.provider, source).then(
                    (save) => [source, save] as const
                  ),
                ]
              : []
          )
        )
      )
      const fresh =
        current() && toRead.length
          ? this.games.readCommitted((view) =>
              toRead.map((source) =>
                this.scanSource(
                  source,
                  source === 'camp' ? null : (stored.get(source) ?? null),
                  view
                )
              )
            )
          : []

      // Only check the adventure index when we have another save to retain.
      // A discarded adventure must no longer contribute owned matches.
      const store = session.provider.adventures
      if (store)
        for (const scan of fresh) {
          if (scan.source === 'camp' || !scan.adventureId) continue
          if (
            !Object.values(session.results).some((result) =>
              result?.sources.some(
                (source) =>
                  source.gameId === scan.source &&
                  (source.adventureId ?? 'original') !== scan.adventureId
              )
            )
          )
            continue
          const listing = await store.list(scan.source)
          scan.savedAdventures = new Set(
            listing.adventures.filter((row) => row.save).map((row) => row.id)
          )
        }
      if (current()) {
        if (selectionScan) session.scans.clear()
        for (const scan of fresh) session.scans.set(scan.source, scan)
      }
      const scans = [...fullSources].flatMap(
        (source) => session.scans.get(source) ?? []
      )
      const known = pendingCollections.size
        ? knownIndividuals(this.snapshot.definitions, session.results)
        : undefined
      const scannedAt = new Date().toISOString()
      for (const definition of definitions) {
        if (!current()) break
        const previous = session.results[definition.id] ?? null
        const relevant =
          !previous || pendingCollections.has(definition.id)
            ? scans
            : scans.filter(({ source }) => sources.has(source))
        const result = mergeDefinition(
          definition,
          previous,
          relevant,
          scannedAt,
          known
        )
        try {
          await session.provider.putCollectionResult(result)
          session.results[definition.id] = result
          pendingCollections.delete(definition.id)
        } catch (cause) {
          failure ??= errorFrom(cause)
          errors[definition.id] = errorFrom(cause).message
        }
      }
    } catch (cause) {
      failure = errorFrom(cause)
    }

    if (!current() || failure) {
      // Preserve commits that arrived before or during an interrupted pass.
      for (const source of dirtySources) session.dirtySources.add(source)
      for (const id of pendingCollections) session.pendingCollections.add(id)
      if (!current()) return true
      session.selectionScan ||= selectionScan
      this.publishResults(session, errors, errorFrom(failure))
      return false
    }
    this.publishResults(session, errors, null)
    return true
  }

  private publishError(cause: unknown): void {
    this.publishDerived({
      ...this.snapshot,
      status: 'error',
      error: errorFrom(cause),
    })
  }

  private publishResults(
    session: CollectionSession,
    errors = this.snapshot.errors,
    error: Error | null = this.snapshot.error
  ): void {
    this.publishDerived({
      ...this.snapshot,
      status: error ? 'error' : 'ready',
      results: { ...session.results },
      errors,
      error,
    })
  }

  private scanSource(
    source: ScanSource,
    stored: (StoredSave & { adventureId?: string }) | null,
    view: CommittedActiveGameView
  ): ScannedSource {
    if (source === 'camp') {
      const { pokemon, status, unreadablePositions } = scanCamp(
        view.adapter,
        view.camp
      )
      return {
        source,
        pokemon,
        saveUpdatedAt: null,
        campFingerprint: status.fingerprint,
        unreadableCampPositions: new Set(
          unreadablePositions.map(campPositionKey)
        ),
      }
    }
    if (view.gameId === source) {
      return {
        source,
        adventureId: view.adventure?.id,
        pokemon: view.save
          ? scanSave(source, view.save, view.adventure?.id)
          : [],
        saveUpdatedAt: view.save ? view.saveUpdatedAt : null,
        campFingerprint: null,
        unreadableCampPositions: new Set(),
      }
    }
    return this.scanStoredSave(source, stored, view)
  }

  private scanStoredSave(
    source: Gen3GameId,
    stored: (StoredSave & { adventureId?: string }) | null,
    view: CommittedActiveGameView
  ): ScannedSource {
    if (!stored) {
      return {
        source,
        pokemon: [],
        saveUpdatedAt: null,
        campFingerprint: null,
        unreadableCampPositions: new Set(),
      }
    }
    const save = view.adapter.load(stored.bytes)
    try {
      return {
        source,
        adventureId: stored.adventureId,
        pokemon: scanSave(source, save, stored.adventureId),
        saveUpdatedAt: stored.updatedAt,
        campFingerprint: null,
        unreadableCampPositions: new Set(),
      }
    } finally {
      save.dispose()
    }
  }

  private publishDerived(snapshot: CollectionsSnapshot): void {
    this.publish({
      ...deriveSnapshot(snapshot),
      revision: this.snapshot.revision + 1,
    })
  }

  private publish(snapshot: CollectionsSnapshot): void {
    this.snapshot = Object.freeze(snapshot)
    for (const listener of this.listeners) listener()
  }
}

export const collections = new CollectionsService()
