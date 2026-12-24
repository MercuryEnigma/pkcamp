import { collectionDisplay } from './collectionDisplay'
import { displayTerm } from '../../../services/i18n'
import { useTranslation } from 'react-i18next'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { activeGame } from '../../../services/activeGame'
import { pkhexRuntime } from '../../../services/pkhex'
import { collections } from '../../../services/collections'
import type {
  StoredCollectionMatch,
  StoredCollectionResult,
} from '../../../services/storage'
import { usePkHex } from '../../context/PkHexContext'
import { useActiveGame } from '../../context/useActiveGame'
import type { CampDestination } from '../PokeStorageMain'
import {
  CollectionEditsContext,
  useCollectionEdits,
} from '../useCollectionEdits'
import { useDiscardOnLeave, useNavigationGuard } from '../navigationGuard'
import { useSpriteResolver, useStorageOffline } from '../useStorage'
import { BUILT_IN_COLLECTIONS } from './builtInCollections'
import type { CollectionDefinition } from './collectionTypes'
import { isRegistered, registeredCount } from './collectionTypes'
import { emptyDraft } from './builderDraft'
import { CollectionBuilder } from './CollectionBuilder'
import { CollectionGrid } from './CollectionGrid'
import { CollectionHome } from './CollectionHome'
import {
  collectionEntryLabel,
  displayTraits,
  entryDexNumber,
  type StatusFilter,
} from './entryDisplay'
import {
  getFilterFields,
  activeFilters,
  entryMatchesFilters,
  filterOptions,
  type EntryFilters,
} from './entryFilter'
import { PcFilterScreen } from './PcFilterScreen'
import { PokemonView } from './PokemonView'
import { GEN_3_GAMES } from './labStore'
import { useLabData } from './useLabData'
import { guide } from '../../../services/guide'
import { useGuide } from '../../context/useGuide'
import './pc.css'

/** Entry ids in group order, then any entry no group lists. */
function entryIds(definition: CollectionDefinition): string[] {
  const seen = new Set<string>()
  const ordered: string[] = []
  for (const id of [
    ...definition.groups.flatMap((group) => group.pokemon),
    ...Object.keys(definition.pokemon),
  ]) {
    if (definition.pokemon[id] && !seen.has(id)) {
      seen.add(id)
      ordered.push(id)
    }
  }
  return ordered
}

type Screen = 'home' | 'grid' | 'entry' | 'filters' | 'builder'

/** The entry screen's collection and results, as the player last saw them. */
interface HeldEntry {
  entryId: string
  definition: CollectionDefinition
  result: StoredCollectionResult | null
}

/**
 * The Pokédex terminal: the collection directory, one collection's grid, an
 * entry's detail, the filters and the new-collection builder, as screens of
 * one device. Research state lives in the `collections` service, so it
 * survives Hub, Camp and Lab navigation; the screen, filters and builder
 * draft last while this page is mounted.
 */
export function CollectionView({
  onOpenInCamp,
  campReturns,
}: {
  /** Opens a Camp screen; this page stays mounted underneath. */
  onOpenInCamp: (destination: CampDestination) => void
  /** Bumped each time the player comes back from Camp. */
  campReturns: number
}) {
  const { t } = useTranslation(['collections', 'common', 'camp'] as const)

  // The PC shows committed collections with its own unsaved edits applied.
  const edits = useCollectionEdits()
  const state = edits.view
  const offline = useStorageOffline()
  const [saveError, setSaveError] = useState(false)
  useNavigationGuard(
    edits.dirty,
    t('camp:CampPage.youHaveUnsavedChangesLeaveWithoutSavingThem')
  )
  const save = async () => {
    setSaveError(false)
    try {
      await edits.save()
    } catch {
      setSaveError(true)
    }
  }
  const activeSave = useActiveGame()
  const { gameId } = activeSave
  const { adapter, error: adapterError, loading: adapterLoading } = usePkHex()
  const sourceError = adapterError ?? activeSave.error
  const { errors: uploadErrors, upload } = useLabData(state, edits.edits)
  const hydrated = state.definitions.length > 0
  const scanning =
    state.status === 'scanning' ||
    activeSave.status === 'loading' ||
    adapterLoading
  const resolver = useSpriteResolver()
  const [screen, setScreen] = useState<Screen>('home')
  const [draft, setDraft] = useState(emptyDraft)
  const [entryFilters, setEntryFilters] = useState<EntryFilters>({})
  const filters = useMemo(() => activeFilters(entryFilters), [entryFilters])
  // The Pokédex button names the collection once one has been opened.
  const [opened, setOpened] = useState(false)
  const reference = useGuide()

  const currentId = state.currentId ?? state.enabledIds[0] ?? null
  const definition =
    state.definitions.find((item) => item.id === currentId) ??
    BUILT_IN_COLLECTIONS[0]
  const workspace = state.workspaces[definition.id]
  const result = state.results[definition.id] ?? null
  const filter: StatusFilter = workspace?.filter ?? 'all'
  const query = workspace?.query ?? ''
  const selectedId = workspace?.selectedEntryId ?? null
  const patch = (change: Parameters<typeof collections.updateWorkspace>[1]) =>
    collections.updateWorkspace(definition.id, change)

  // An entry the player removes while viewing it (un-starring it in
  // Favorites) stays on screen until they leave it, so the same star can put
  // it back. A selection left over from another collection shows nothing.
  const [held, setHeld] = useState<HeldEntry | null>(null)
  const viewing = screen === 'entry' && selectedId !== null
  const live = viewing && !!definition.pokemon[selectedId]
  if (
    live &&
    (held?.entryId !== selectedId ||
      held.definition !== definition ||
      held.result !== result)
  )
    setHeld({ entryId: selectedId, definition, result })
  else if (!viewing && held) setHeld(null)
  const release = useCallback(() => setHeld(null), [])
  useDiscardOnLeave(release)
  const shown: Omit<HeldEntry, 'entryId'> | null = live
    ? { definition, result }
    : viewing &&
        held?.entryId === selectedId &&
        held.definition.id === definition.id
      ? held
      : null

  // Rebuild missing results, including collections whose history was cleared.
  useEffect(() => {
    if (state.status === 'ready') void collections.rebuildMissing()
  }, [state.status, state.results])

  const definitionId = definition.id
  const shownEntry =
    shown && selectedId ? shown.result?.entries[selectedId] : undefined
  const selectedLast = shownEntry?.lastKnown
  const selectedDexNumber =
    shown && selectedId
      ? (selectedLast?.species ??
        entryDexNumber(shown.definition.pokemon[selectedId]))
      : null
  const referenceSpecies =
    reference.gameId === gameId && selectedDexNumber !== null
      ? (guide.getSpecies(selectedDexNumber) ?? null)
      : null
  const referenceStatus =
    reference.gameId === gameId ? reference.status : 'loading'
  const saveScroll = useCallback(
    (scrollTop: number) =>
      collections.updateWorkspace(definitionId, { scrollTop }),
    [definitionId]
  )

  const ids = useMemo(() => entryIds(definition), [definition])
  /** What the nav filters look at for one entry. */
  const filterSubject = useCallback(
    (id: string) => ({
      label: collectionEntryLabel(
        definition,
        id,
        result?.entries[id]?.lastKnown
      ),
      species:
        result?.entries[id]?.lastKnown?.species ??
        entryDexNumber(definition.pokemon[id]),
      constraints: displayTraits(
        definition.pokemon[id],
        result?.entries[id]?.lastKnown
      ),
      matches: result?.entries[id]?.matches ?? [],
    }),
    // Helpers below use the shared i18n instance; invalidate their labels on language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [definition, result, t]
  )
  const canOpen = useCallback(
    (match: StoredCollectionMatch) =>
      'camp' in match ||
      (match.gameId === gameId &&
        (match.adventureId ?? 'original') ===
          (activeSave.adventure?.id ?? 'original')),
    [gameId, activeSave.adventure?.id]
  )
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return ids.filter((id) => {
      const status = result?.entries[id]?.status
      const found = result?.entries[id]?.matches ?? []
      if (filter === 'registered' && !isRegistered(status)) return false
      if (filter === 'missing' && isRegistered(status)) return false
      if (filter === 'visiting' && !found.some(canOpen)) return false
      if (
        filters.length > 0 &&
        !entryMatchesFilters(filters, filterSubject(id))
      )
        return false
      if (!needle) return true
      const dex =
        result?.entries[id]?.lastKnown?.species ??
        entryDexNumber(definition.pokemon[id])
      return (
        collectionEntryLabel(definition, id, result?.entries[id]?.lastKnown)
          .toLowerCase()
          .includes(needle) ||
        id.toLowerCase().includes(needle) ||
        (dex !== null && String(dex).includes(needle))
      )
    })
    // collectionEntryLabel resolves its translated labels through the shared instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    definition,
    filterSubject,
    filters,
    filter,
    canOpen,
    ids,
    query,
    result,
    t,
  ])
  const enabledDefinitions = useMemo(
    () =>
      state.enabledIds.flatMap((id) => {
        const found = state.definitions.find((item) => item.id === id)
        return found ? [found] : []
      }),
    [state.definitions, state.enabledIds]
  )
  const available = useMemo(
    () => state.definitions.filter(({ id }) => !state.enabledIds.includes(id)),
    [state.definitions, state.enabledIds]
  )
  const firstEntryIds = useMemo(
    () =>
      Object.fromEntries(
        enabledDefinitions.map((item) => [item.id, entryIds(item)[0]] as const)
      ),
    [enabledDefinitions]
  )

  const options = useMemo(
    () => filterOptions(ids.map(filterSubject)),
    [filterSubject, ids]
  )
  const active: Screen = screen === 'entry' && !shown ? 'grid' : screen

  const addCollection = (id: string) => {
    collections.setEnabled([...collections.getSnapshot().enabledIds, id])
    collections.openCollection(id)
    setOpened(true)
    setScreen('grid')
  }
  const uploadCollection = async (file: File) => {
    const id = await upload(file)
    if (!id) return false
    addCollection(id)
    return true
  }
  const retrySource = () => {
    if (adapterError) void pkhexRuntime.retry().catch(() => {})
    else if (
      adapter &&
      state.provider &&
      state.provider === activeSave.provider
    )
      void activeGame.select(gameId, state.provider, adapter).catch(() => {})
  }
  const open = (match: StoredCollectionMatch) => {
    if ('camp' in match)
      onOpenInCamp({ name: 'campSites', match, site: match.location.site })
    else {
      const cabin = GEN_3_GAMES.find((id) => id === match.gameId)
      if (cabin)
        onOpenInCamp({
          name: 'cabin',
          match,
          gameId: cabin,
          adventureId: match.adventureId,
          box: match.location === 'party' ? undefined : match.location.box,
        })
    }
  }

  return (
    <CollectionEditsContext.Provider value={edits}>
      <div className="pc">
        <nav className="pc-nav" aria-label={t('CollectionView.pokeDexScreens')}>
          <button
            type="button"
            aria-pressed={active === 'home'}
            onClick={() => setScreen('home')}
          >
            {t('common:storage.collections')}
          </button>
          {hydrated && active === 'builder' && (
            <button type="button" aria-pressed>
              {t('CollectionView.addNewCollection')}
            </button>
          )}
          <button
            type="button"
            aria-pressed={active === 'grid' || active === 'entry'}
            disabled={!hydrated}
            onClick={() => {
              setOpened(true)
              setScreen('grid')
            }}
          >
            {opened
              ? collectionDisplay(definition).name
              : t('CollectionView.pokeDex')}
          </button>
          <button
            type="button"
            aria-pressed={active === 'filters'}
            disabled={!hydrated}
            onClick={() => setScreen('filters')}
          >
            {t('CollectionView.filter', {
              value1:
                filters.length > 0
                  ? t('collections:CollectionView.filterCount', {
                      length: filters.length,
                    })
                  : '',
            })}
          </button>
          <button
            type="button"
            disabled={!edits.dirty || edits.saving || offline}
            onClick={() => void save()}
          >
            {edits.saving
              ? t('common:actions.saving')
              : t('common:actions.save')}
          </button>
        </nav>
        <div className="pc-screen">
          {saveError && edits.dirty && <p role="alert">{t('updateError')}</p>}
          {state.error && (
            <p className="pc-empty" role="alert">
              {state.error.message}{' '}
              <button type="button" onClick={() => void collections.retry()}>
                {t('common:actions.retry')}
              </button>
            </p>
          )}
          {sourceError && (
            <p className="pc-empty" role="alert">
              {sourceError.message}{' '}
              <button type="button" onClick={retrySource}>
                {t('common:actions.retry')}
              </button>
            </p>
          )}
          {!hydrated && !state.error && (
            <p className="pc-empty" role="status">
              {t('LabCollectionData.loadingCollections')}
            </p>
          )}
          {hydrated && active === 'home' && (
            <CollectionHome
              definitions={enabledDefinitions}
              results={state.results}
              registered={state.registered}
              total={state.total}
              scanning={scanning}
              firstEntryIds={firstEntryIds}
              resolver={resolver}
              onOpen={(id) => {
                collections.openCollection(id)
                setOpened(true)
                setScreen('grid')
              }}
              available={available}
              onAdd={addCollection}
              onNew={() => setScreen('builder')}
            />
          )}
          {hydrated && active === 'builder' && (
            <CollectionBuilder
              draft={draft}
              errors={uploadErrors}
              onChange={setDraft}
              onCreate={async (file) => {
                const added = await uploadCollection(file)
                if (added) setDraft(emptyDraft())
                return added
              }}
              onCancel={() => {
                setDraft(emptyDraft())
                setScreen('home')
              }}
            />
          )}
          {hydrated && active === 'filters' && (
            <PcFilterScreen
              filters={entryFilters}
              options={options}
              onApply={(next) => {
                setEntryFilters(next)
                setScreen('grid')
              }}
              onReset={() => setEntryFilters({})}
            />
          )}
          {hydrated && active === 'grid' && (
            <CollectionGrid
              key={definition.id}
              definition={definition}
              rows={rows}
              entries={result?.entries}
              registered={result ? registeredCount(result) : 0}
              total={result?.total ?? ids.length}
              selectedId={selectedId}
              query={query}
              filter={filter}
              scanning={scanning}
              resolver={resolver}
              initialScroll={workspace?.scrollTop ?? 0}
              restoreKey={campReturns}
              onScrollChange={saveScroll}
              onQuery={(next) => patch({ query: next })}
              onFilter={(next) => patch({ filter: next })}
              onSelect={(id) => {
                patch({ selectedEntryId: id })
                setScreen('entry')
              }}
              filters={filters.map(({ field, text }) => ({
                field,
                label: t('CollectionView.activeFilter', {
                  value1: getFilterFields().find(
                    ([name]) => name === field
                  )?.[1],
                  text: displayTerm(field, text),
                }),
              }))}
              onClearFilter={(field) =>
                setEntryFilters((current) => ({ ...current, [field]: '' }))
              }
              onBack={() => setScreen('home')}
            />
          )}
          {hydrated && active === 'entry' && shown && selectedId && (
            <PokemonView
              definition={shown.definition}
              entryId={selectedId}
              registered={isRegistered(shownEntry?.status)}
              matches={shownEntry?.matches ?? []}
              resolver={resolver}
              referenceSpecies={referenceSpecies}
              referenceStatus={referenceStatus}
              referenceTitle={reference.dataset?.game.title ?? null}
              referenceDataset={
                reference.gameId === gameId ? reference.dataset : null
              }
              canOpen={canOpen}
              lastKnown={selectedLast}
              onOpenInCamp={open}
              onBack={() => setScreen('grid')}
            />
          )}
        </div>
        <footer className="pc-footer">
          <span className="pc-footer-strip" aria-hidden="true" />
          <span>{'pkcamp'}</span>
          <span className="pc-label">{t('researchSystem')}</span>
        </footer>
      </div>
    </CollectionEditsContext.Provider>
  )
}
