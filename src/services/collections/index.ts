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
  if (scan.source !== 'camp' || !('camp' in match)) return false
  return scan.unreadableCampPositions.has(campPositionKey(match.location))
}

function mergeDefinition(
  definition: CollectionDefinition,
  previous: StoredCollectionResult | null,
  scans: readonly ScannedSource[],
  scannedAt: string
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
    const before = previous?.entries[entryId]
    const retained = (before?.matches ?? []).filter((match) =>
      scans.every((scan) => retainMatch(match, scan, definitionChanged))
    )
    const rescanned = evaluated.flatMap(({ matches }) =>
      (matches[entryId]?.matches ?? []).map(toStoredMatch)
    )
    const matches = [...retained, ...rescanned]
    const wasRegistered =
      before?.status === 'owned' || before?.status === 'seen'
    if (matches.length > 0) {
      owned += 1
      entries[entryId] = {
        status: 'owned',
        firstOwnedAt: before?.firstOwnedAt ?? scannedAt,
        lastOwnedAt: rescanned.length > 0 ? scannedAt : before?.lastOwnedAt,
        matches,
      }
    } else if (wasRegistered) {
      seen += 1
      entries[entryId] = {
        status: 'seen',
        ...(before?.firstOwnedAt ? { firstOwnedAt: before.firstOwnedAt } : {}),
        ...(before?.lastOwnedAt ? { lastOwnedAt: before.lastOwnedAt } : {}),
        matches: [],
      }
    } else {
      entries[entryId] = { status: 'unseen', matches: [] }
    }
  }

  const scannedGames = new Set(
    scans.flatMap((scan) => (scan.source === 'camp' ? [] : [scan.source]))
  )
  const sources = (definitionChanged ? [] : (previous?.sources ?? []))
    .filter((source) => !scannedGames.has(source.gameId as Gen3GameId))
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

function clampWorkspace(
  workspace: CollectionWorkspace,
  definition: CollectionDefinition
): CollectionWorkspace {
  const selectedEntryId =
    workspace.selectedEntryId &&
    Object.hasOwn(definition.pokemon, workspace.selectedEntryId)
      ? workspace.selectedEntryId
      : null
  return { ...workspace, selectedEntryId }
}

interface CollectionSession {
  provider: StorageProvider
  hydrated: boolean
  hydration: Promise<void> | null
  drain: Promise<void> | null
  selectionScan: boolean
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
      dirtySources: new Set(),
      pendingCollections: new Set(),
      results: {},
    }
    this.session = session
    this.selectedGameId = undefined
    this.scanContextVersion++
    void this.hydrate(session, EMPTY_COLLECTIONS)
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

  openCollection(collectionId: string): void {
    if (!this.snapshot.enabledIds.includes(collectionId))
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
    const definition = this.snapshot.definitions.find(
      (item) => item.id === collectionId
    )
    if (!definition) return
    const current = this.snapshot.workspaces[collectionId] ?? EMPTY_WORKSPACE
    const workspace = clampWorkspace({ ...current, ...patch }, definition)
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
      if (this.session !== session) return
      await saveUploadedCollection(provider, definition)
      if (this.session !== session) return
      const definitions = this.snapshot.definitions.filter(
        (item) => item.id !== definition.id
      )
      const uploads = [
        ...definitions.filter((item) => !isBuiltInId(item.id)),
        definition,
      ]
      uploads.sort((a, b) => a.name.localeCompare(b.name))
      const previous = this.snapshot.workspaces[definition.id]
      const workspaces = previous
        ? {
            ...this.snapshot.workspaces,
            [definition.id]: clampWorkspace(previous, definition),
          }
        : this.snapshot.workspaces
      this.publishDerived({
        ...this.snapshot,
        definitions: [...BUILT_IN_COLLECTIONS, ...uploads],
        workspaces,
      })
      session.pendingCollections.add(definition.id)
      void this.drain(session)
    })
    this.requireSession(provider)
  }

  async removeDefinition(provider: StorageProvider, id: string): Promise<void> {
    if (isBuiltInId(id)) return
    const session = this.requireSession(provider)
    await this.enqueue(provider, () => this.removeUploaded(session, id))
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
        const definitions = [
          ...BUILT_IN_COLLECTIONS,
          ...(await loadUploadedCollections(session.provider)).filter(
            (item) => !isBuiltInId(item.id)
          ),
        ]
        if (this.session !== session) return
        const results = Object.fromEntries(
          await Promise.all(
            definitions.map(async ({ id }) => {
              const result = await session.provider.getCollectionResult(id)
              return [
                id,
                session.provider.adventures && result?.version === 2
                  ? null
                  : result,
              ] as const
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
      const stored = new Map(
        await Promise.all(
          [...fullSources].flatMap((source) =>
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
      const scans = current()
        ? this.games.readCommitted((view) =>
            [...fullSources].map((source) =>
              this.scanSource(
                source,
                source === 'camp' ? null : (stored.get(source) ?? null),
                view
              )
            )
          )
        : []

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
          scannedAt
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
    this.publish({
      ...snapshot,
      registered,
      total,
      recentIds,
      overflowIds,
      revision: this.snapshot.revision + 1,
    })
  }

  private publish(snapshot: CollectionsSnapshot): void {
    this.snapshot = Object.freeze(snapshot)
    for (const listener of this.listeners) listener()
  }
}

export const collections = new CollectionsService()
