import { useTranslation } from 'react-i18next'
import { i18n, boxLabel } from '../../../services/i18n'
import { useEffect, useMemo, useState } from 'react'
import type { PokemonNode, SaveSlot } from '../../../services/pkhex'
import { activeGame } from '../../../services/activeGame'
import type { CampPokemon } from '../../../services/storage'
import { useAppNavigation } from '../../context/appNavigation'
import { usePkHex } from '../../context/PkHexContext'
import { incompatibleHack } from '../../../services/storage/adventureStore'
import { useActiveGame } from '../../context/useActiveGame'
import { Panel } from '../../hub/Panel'
import { SitePage } from '../../hub/SitePage'
import { resolveRoute, routeHref } from '../../routing'
import { getGameLabel } from '../gameDisplay'
import { useMediaQuery } from '../arcade/useMediaQuery'
import { useNavigationGuard } from '../navigationGuard'
import {
  CollectionEditsContext,
  useCollectionEdits,
} from '../useCollectionEdits'
import { CollectionActions } from '../CollectionActions'
import { pokemonIdentity } from '../../../services/collections/identity'
import { PokemonDetails, PokemonDetailsHeader } from '../PokemonDetails'
import type { CampDestination } from '../PokeStorageMain'
import { useStorageOffline, useSpriteResolver } from '../useStorage'
import {
  DETAILS_VIEWS,
  getDetailsViewLabel,
  type DetailsView,
} from '../pokemonDetailsPages'
import { GRID_SIZE, groupCells, planGroupMove } from './groupMove'
import { StorageGrid } from './StorageGrid'
import { StorageDialog } from './StorageDialog'
import { StorageCriteriaEditor, StorageFilterResults } from './StorageSearch'
import { StorageSort } from './StorageSort'
import {
  matchingSlots,
  storageMatches,
  storageCriteriaSummary,
  type StorageCriteria,
  type StorageMatch,
  type StorageScope,
} from './storageOrganize'
import { StorageToolsMenu } from './StorageToolsMenu'
import { ToolSelector, type StorageTool } from './ToolSelector'
import { TradePanel } from './TradePanel'
import './campPage.css'

/** A slot in the save (a box, or the party after the boxes) or in a Camp Site. */
type Place =
  | { kind: 'save'; page: number; slot: number }
  | { kind: 'camp'; site: number; slot: number }
/** The box, party, or Camp Site a grid is showing. */
type Page = { kind: 'save'; page: number } | { kind: 'camp'; site: number }
type Side = 'left' | 'right'
type FilterView = {
  side: Side
  scope: StorageScope
  criteria: StorageCriteria
  id: number
}
type StorageOrganizer = Omit<FilterView, 'id'> & { kind: 'search' | 'filter' }

/**
 * Phones (narrow, or short in landscape) show one grid, with the Pokémon
 * summary sliding in over it. Keep in step with campPage.css.
 */
const PHONE_QUERY = '(max-width: 42rem), (max-height: 30rem)'

const nodeCache = new WeakMap<CampPokemon, PokemonNode | null>()

const getMessage = (): Record<StorageTool, string> => ({
  view: i18n.t('camp:CampPage.selectAPokeMonToViewItsDetails'),
  moveOne: i18n.t('camp:CampPage.selectAPokeMonThenChooseItsDestination'),
  groupMove: i18n.t('camp:CampPage.selectTwoCornersOfAGroupThenItsTopLeft'),
})

function samePage(a: Page, b: Page): boolean {
  return a.kind === 'save'
    ? b.kind === 'save' && a.page === b.page
    : b.kind === 'camp' && a.site === b.site
}

function placeIn(page: Page, slot: number): Place {
  return page.kind === 'save'
    ? { kind: 'save', page: page.page, slot }
    : { kind: 'camp', site: page.site, slot }
}

function samePlace(a: Place, b: Place): boolean {
  return a.kind === 'save'
    ? b.kind === 'save' && a.page === b.page && a.slot === b.slot
    : b.kind === 'camp' && a.site === b.site && a.slot === b.slot
}

/**
 * Camp: the selected save (or a Camp Site when no game is selected) on the
 * left, and on the right, by `mode`, a second grid of the save, a Camp Site
 * grid, or the trade panel. All changes are drafts in `activeGame` until Save.
 */
export function CampPage({
  onBack,
  destination,
}: {
  /** Leaves Camp: to the Hub, or back to the PC entry that opened it. */
  onBack: () => void
  /** The box or Camp Site a PC entry opened Camp on. */
  destination?: CampDestination
}) {
  const { t } = useTranslation(['camp', 'common', 'arcade'] as const)

  const state = useActiveGame()
  // Save writes Camp's save edits and its collection edits together.
  const collectionEdits = useCollectionEdits()
  const { definitions } = collectionEdits.view
  const dirty = state.dirty || collectionEdits.dirty
  const { adapter } = usePkHex()
  const resolver = useSpriteResolver()
  const offline = useStorageOffline()
  const { location, navigate } = useAppNavigation()
  const resolved = resolveRoute(location)
  const mode =
    resolved.kind === 'route' && resolved.route.page === 'camp'
      ? resolved.route.mode
      : 'move'
  const { gameId, save, camp } = state
  const boxCount = save?.boxes.length ?? 0
  const phone = useMediaQuery(PHONE_QUERY)

  const [tool, setTool] = useState<StorageTool>('view')
  const [detailsView, setDetailsView] = useState<DetailsView>('overview')
  const [leftPage, setLeftPage] = useState(
    destination?.name === 'cabin' && destination.box !== undefined
      ? destination.box
      : 0
  )
  const [rightSavePage, setRightSavePage] = useState(0)
  const [leftSite, setLeftSite] = useState(0)
  const [rightSite, setRightSite] = useState(
    destination?.name === 'campSites' ? (destination.site ?? 0) : 0
  )
  // Single-panel views page one grid through the save, then the Camp Sites (`rightSite`).
  const [viewingSite, setViewingSite] = useState(
    mode === 'campsite' || destination?.name === 'campSites'
  )
  const [selected, setSelected] = useState<PokemonNode | null>(null)
  const [located, setLocated] = useState<Place | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [source, setSource] = useState<{ side: Side; place: Place } | null>(
    null
  )
  const [corners, setCorners] = useState<{
    side: Side
    page: Page
    first: number
    second?: number
  } | null>(null)
  const [message, setMessage] = useState(getMessage().view)
  const [messageLanguage, setMessageLanguage] = useState(i18n.resolvedLanguage)
  if (messageLanguage !== i18n.resolvedLanguage) {
    setMessageLanguage(i18n.resolvedLanguage)
    setMessage(getMessage()[tool])
  }
  const [saving, setSaving] = useState(false)
  const [organizer, setOrganizer] = useState<StorageOrganizer | null>(null)
  const [filterView, setFilterView] = useState<FilterView | null>(null)
  const [sortBox, setSortBox] = useState<number | null>(null)
  const [searches, setSearches] = useState<
    Partial<Record<StorageScope, StorageCriteria>>
  >({})

  useNavigationGuard(
    dirty,
    t('CampPage.youHaveUnsavedChangesLeaveWithoutSavingThem')
  )

  // Leaving Camp drops any changes the player chose not to save.
  useEffect(
    () => () => {
      if (activeGame.getSnapshot().dirty) activeGame.discardDraft()
    },
    []
  )

  // A game without a save goes back to Start, where one can be added.
  useEffect(() => {
    if (state.status === 'ready' && gameId && !save)
      navigate(
        incompatibleHack(state.adventure)
          ? routeHref('hub', { gameId })
          : routeHref('start', { gameId }),
        { replace: true, guard: false }
      )
  }, [gameId, navigate, save, state.status, state.adventure])

  const siteNodes = useMemo(() => {
    void state.revision
    return (camp?.sites ?? []).map((site) =>
      site.map((file) => {
        if (!file || !adapter) return null
        if (!nodeCache.has(file)) {
          try {
            nodeCache.set(file, adapter.importPokemonFile(file.bytes))
          } catch {
            nodeCache.set(file, null)
          }
        }
        return nodeCache.get(file) ?? null
      })
    )
  }, [adapter, camp, state.revision])
  const siteCount = siteNodes.length
  const inventories = useMemo(() => {
    void state.revision
    const pages = {
      save: save?.boxes.map((box) => box.slots) ?? [],
      camp: siteNodes,
    }
    return {
      save: {
        pages: pages.save,
        pokemon: pages.save.flatMap((slots) =>
          slots.filter((node) => node !== null)
        ),
      },
      camp: {
        pages: pages.camp,
        pokemon: pages.camp.flatMap((slots) =>
          slots.filter((node) => node !== null)
        ),
      },
    }
  }, [save, siteNodes, state.revision])
  const currentLanguage = i18n.resolvedLanguage
  const search = useMemo(() => {
    void currentLanguage
    const create = (scope: StorageScope) => {
      const criteria = searches[scope]
      if (!criteria?.length) return undefined
      const predicate = storageMatches(criteria, definitions)
      const { pages, pokemon } = inventories[scope]
      const counts = pages.map(
        (slots) =>
          slots.filter((node) => node !== null && predicate(node)).length
      )
      return {
        predicate,
        counts,
        count: counts.reduce((total, count) => total + count, 0),
        summary: storageCriteriaSummary(criteria, pokemon, definitions),
      }
    }
    return { save: create('save'), camp: create('camp') }
  }, [searches, inventories, currentLanguage, definitions])
  const filterMatches = useMemo(
    () =>
      filterView &&
      matchingSlots(
        inventories[filterView.scope].pages,
        storageMatches(filterView.criteria, definitions)
      ),
    [filterView, inventories, definitions]
  )

  const hasGame = gameId !== null && save !== null
  const singleGrid = phone || (tool === 'view' && filterView?.side !== 'right')
  const leftKind: Page['kind'] = singleGrid
    ? hasGame && !viewingSite
      ? 'save'
      : 'camp'
    : hasGame
      ? 'save'
      : 'camp'
  const rightKind = hasGame && mode === 'move' ? 'save' : 'camp'
  const pageCount = boxCount + 1
  const leftIndex =
    leftKind === 'save' ? leftPage : singleGrid ? rightSite : leftSite
  const rightIndex = rightKind === 'save' ? rightSavePage : rightSite

  const pageOf = (side: Side): Page => {
    const kind = side === 'left' ? leftKind : rightKind
    const index = side === 'left' ? leftIndex : rightIndex
    return kind === 'save' ? { kind, page: index } : { kind, site: index }
  }
  const placeOf = (side: Side, slot: number): Place =>
    placeIn(pageOf(side), slot)
  const slotsOf = (side: Side): SaveSlot[] => {
    const kind = side === 'left' ? leftKind : rightKind
    const index = side === 'left' ? leftIndex : rightIndex
    if (kind === 'camp') return siteNodes[index] ?? []
    if (!save) return []
    return index < boxCount ? save.boxes[index].slots : save.party
  }
  const nodeAt = (place: Place): PokemonNode | null => {
    if (place.kind === 'camp')
      return siteNodes[place.site]?.[place.slot] ?? null
    if (!save) return null
    return place.page < boxCount
      ? (save.boxes[place.page]?.slots[place.slot] ?? null)
      : (save.party[place.slot] ?? null)
  }
  // Resolve the PC result once, after the requested save or site is loaded.
  const [openedMatch, setOpenedMatch] = useState(false)
  const match = destination?.match
  if (
    match &&
    !openedMatch &&
    state.status === 'ready' &&
    ('camp' in match
      ? !!adapter && !!camp
      : save &&
        gameId === match.gameId &&
        (!match.adventureId || state.adventure?.id === match.adventureId))
  ) {
    setOpenedMatch(true)
    const matches = (node: PokemonNode | null) =>
      node?.species === match.species &&
      node.form === match.form &&
      node.originalTrainerId === match.originalTrainerId &&
      node.nickname === match.nickname
    const place: Place =
      'camp' in match
        ? {
            kind: 'camp',
            site: match.location.site,
            slot: match.location.index,
          }
        : match.location === 'party'
          ? {
              kind: 'save',
              page: boxCount,
              slot: match.partySlot ?? save!.party.findIndex(matches),
            }
          : {
              kind: 'save',
              page: match.location.box,
              slot: match.location.slot,
            }
    if (place.kind === 'save') setLeftPage(place.page)
    const node = nodeAt(place)
    if (node && matches(node)) {
      setLocated(place)
      setSelected(node)
      setSummaryOpen(phone)
    }
  }
  const isParty = (place: Place) =>
    place.kind === 'save' && place.page >= boxCount
  const titleOf = (side: Side): string => {
    const kind = side === 'left' ? leftKind : rightKind
    const index = side === 'left' ? leftIndex : rightIndex
    if (kind === 'camp') return t('CampPage.campsite', { value1: index + 1 })
    return index < boxCount
      ? boxLabel(save!.boxes[index].name, index)
      : t('CampPage.party')
  }
  const step = (side: Side, delta: number) => {
    setLocated(null)
    if (singleGrid) {
      // One grid: Box 1…n, Party, then each Camp Site. A pending move or
      // group stays picked, so it can be dropped in another box.
      const savePages = hasGame ? pageCount : 0
      const total = savePages + siteCount
      const current = leftKind === 'save' ? leftPage : savePages + rightSite
      const next = (current + delta + total) % total
      if (next < savePages) {
        setViewingSite(false)
        setLeftPage(next)
      } else {
        setViewingSite(true)
        setRightSite(next - savePages)
      }
      return
    }
    const kind = side === 'left' ? leftKind : rightKind
    const count = kind === 'save' ? pageCount : siteCount
    const index = side === 'left' ? leftIndex : rightIndex
    const next = (index + delta + count) % count
    if (kind === 'save')
      (side === 'left' ? setLeftPage : setRightSavePage)(next)
    else (side === 'left' ? setLeftSite : setRightSite)(next)
  }
  const boxNavigationOf = (side: Side) => {
    const page = pageOf(side)
    if (page.kind !== 'save' || !save?.boxes.length) return undefined
    return {
      boxes: save.boxes,
      current: page.page,
      matchCounts: search.save?.counts,
      onSelect: (index: number) => step(side, index - page.page),
    }
  }

  const cancel = (next?: string) => {
    setSource(null)
    setCorners(null)
    if (next) setMessage(next)
  }
  const chooseTool = (next: StorageTool) => {
    setTool(next)
    setSummaryOpen(false)
    setLocated(null)
    cancel(getMessage()[next])
  }
  const stepDetailsView = (delta: number) => {
    const index = DETAILS_VIEWS.indexOf(detailsView)
    setDetailsView(
      DETAILS_VIEWS[
        (index + delta + DETAILS_VIEWS.length) % DETAILS_VIEWS.length
      ]
    )
  }

  const fail = (cause: unknown) =>
    setMessage(
      cause instanceof Error ? cause.message : t('CampPage.thatMoveFailed')
    )

  const move = (from: Place, to: Place) => {
    if (from.kind === 'save' && to.kind === 'save')
      activeGame.movePokemon(
        { box: from.page, slot: from.slot },
        { box: to.page, slot: to.slot }
      )
    else if (from.kind === 'camp' && to.kind === 'camp')
      activeGame.moveCampPokemon(
        { site: from.site, index: from.slot },
        { site: to.site, index: to.slot }
      )
    else if (from.kind === 'save' && to.kind === 'camp')
      activeGame.moveSavePokemonToCamp(
        { box: from.page, slot: from.slot },
        { site: to.site, index: to.slot }
      )
    else if (from.kind === 'camp' && to.kind === 'save')
      activeGame.moveCampPokemonToSave(
        { site: from.site, index: from.slot },
        { box: to.page, slot: to.slot }
      )
  }

  const clickMoveOne = (side: Side, slot: number) => {
    const place = placeOf(side, slot)
    if (isParty(place)) return setMessage(t('CampPage.partyPokeMonAreViewOnly'))
    if (!source) {
      if (!nodeAt(place))
        return setMessage(t('CampPage.chooseAnOccupiedSlotFirst'))
      setSource({ side, place })
      return setMessage(t('CampPage.chooseTheDestinationOccupiedSlotsSwap'))
    }
    if (samePlace(source.place, place))
      return cancel(t('CampPage.moveCancelled'))
    try {
      move(source.place, place)
      cancel(t('CampPage.movedSaveWhenYouAreFinished'))
    } catch (cause) {
      fail(cause)
    }
  }

  const clickGroup = (side: Side, slot: number) => {
    const place = placeOf(side, slot)
    if (isParty(place)) return setMessage(t('CampPage.partyPokeMonAreViewOnly'))
    const page = pageOf(side)
    if (!corners) {
      setCorners({ side, page, first: slot })
      return setMessage(t('CampPage.selectTheOppositeCornerOfTheGroup'))
    }
    if (corners.second === undefined) {
      if (corners.side !== side || !samePage(corners.page, page))
        return setMessage(
          phone
            ? t('CampPage.bothCornersMustBeInTheSameBox')
            : t('CampPage.bothCornersMustBeInTheSamePanel')
        )
      setCorners({ ...corners, second: slot })
      return setMessage(t('CampPage.selectTheGroupSTopLeftDestination'))
    }
    // Dropping the group back on its first corner puts it down unmoved.
    if (samePlace(placeIn(corners.page, corners.first), place))
      return cancel(t('CampPage.moveCancelled'))
    const cells = groupCells(corners.first, corners.second)
    const plan = planGroupMove(cells, slot)
    if ('error' in plan) return setMessage(plan.error)
    const from = (cell: number) => placeIn(corners.page, cell)
    const to = (cell: number) => placeOf(side, cell)
    const sourceCells = new Set(
      samePage(corners.page, page) ? plan.pairs.map((pair) => pair.from) : []
    )
    if (!plan.pairs.some((pair) => nodeAt(from(pair.from))))
      return setMessage(t('CampPage.cannotMoveAGroupOfEmptySlots'))
    for (const pair of plan.pairs) {
      if (nodeAt(to(pair.to)) && !sourceCells.has(pair.to))
        return setMessage(t('CampPage.theDestinationGroupMustBeEmpty'))
    }
    try {
      const a = from(0)
      const b = to(0)
      if (a.kind === 'save' && b.kind === 'save') {
        activeGame.movePokemonGroup(
          plan.pairs.map((pair) => ({
            from: {
              box: (from(pair.from) as { page: number }).page,
              slot: pair.from,
            },
            to: { box: (to(pair.to) as { page: number }).page, slot: pair.to },
          }))
        )
      } else if (a.kind === 'camp' && b.kind === 'camp') {
        activeGame.editCamp((draft) => {
          const files = plan.pairs.map((pair) => {
            const place = from(pair.from) as { site: number }
            return draft.sites[place.site][pair.from]
          })
          for (const pair of plan.pairs) {
            const place = from(pair.from) as { site: number }
            draft.sites[place.site][pair.from] = null
          }
          plan.pairs.forEach((pair, index) => {
            const place = to(pair.to) as { site: number }
            draft.sites[place.site][pair.to] = files[index]
          })
        })
      } else {
        for (const pair of plan.pairs) {
          if (nodeAt(from(pair.from))) move(from(pair.from), to(pair.to))
        }
      }
      cancel(t('CampPage.groupMovedSaveWhenYouAreFinished'))
    } catch (cause) {
      fail(cause)
    }
  }

  const clickSlot = (side: Side, slot: number) => {
    setLocated(null)
    if (tool === 'view' || state.adventure?.source.kind === 'hack') {
      const node = nodeAt(placeOf(side, slot))
      setSelected(node)
      if (phone) setSummaryOpen(node !== null)
      return setMessage(getMessage().view)
    }
    if (tool === 'moveOne') return clickMoveOne(side, slot)
    return clickGroup(side, slot)
  }

  const selectionOf = (side: Side) => (slot: number) => {
    if (source && samePlace(source.place, placeOf(side, slot)))
      return 'moveOne' as const
    if (corners && samePage(corners.page, pageOf(side))) {
      const cells =
        corners.second === undefined
          ? [corners.first]
          : groupCells(corners.first, corners.second)
      if (cells.includes(slot)) return 'groupMove' as const
    }
    if (located && samePlace(located, placeOf(side, slot))) return true
    if (tool === 'view') {
      const node = nodeAt(placeOf(side, slot))
      return node !== null && node === selected
    }
    return false
  }

  const saveChanges = async () => {
    setSaving(true)
    try {
      const [result, memberships] = await Promise.all([
        state.dirty ? activeGame.commitDraft() : null,
        collectionEdits.dirty
          ? collectionEdits.save().then(
              () => true,
              () => false
            )
          : true,
      ])
      const failed =
        result &&
        [result.save, result.camp].find((part) => part.status === 'failed')
      setMessage(
        failed
          ? t('CampPage.someChangesWereNotSaved', {
              value1: failed.error?.message ?? t('camp:CampPage.unknownError'),
            })
          : memberships
            ? t('CampPage.saved')
            : i18n.t('collections:updateError')
      )
    } finally {
      setSaving(false)
    }
  }

  const goMode = (next: 'move' | 'campsite' | 'trade') => {
    if (next === 'trade') cancel()
    navigate(
      routeHref('camp', {
        gameId,
        mode: next,
        run:
          destination?.name === 'cabin' ? destination.adventureId : undefined,
      }),
      { guard: false }
    )
  }

  // Trades change stored saves, so the working copy is reloaded afterwards.
  const reloadGame = () => {
    const { provider } = state
    const current = activeGame.getSnapshot()
    if (
      !provider ||
      !adapter ||
      current.provider !== provider ||
      current.gameId !== gameId
    )
      return
    activeGame.clear()
    void activeGame.select(gameId, provider, adapter).catch(() => {})
  }

  const closeSummary = () => setSummaryOpen(false)
  const showSummary = phone && summaryOpen && tool === 'view'
  useEffect(() => {
    if (!showSummary) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSummaryOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showSummary])

  const partyOpen = leftKind === 'save' && leftIndex >= boxCount
  const hack = state.adventure?.source.kind === 'hack'
  const trading = mode === 'trade' && !hack
  const sorting = sortBox !== null && save !== null && !hack
  const filterSide = filterView && (phone ? 'left' : filterView.side)
  const showDesktopDetails = tool === 'view' && filterSide !== 'right'

  const openCriteria = (kind: 'search' | 'filter', side: Side) => {
    const scope = pageOf(side).kind
    setOrganizer({ kind, scope, side, criteria: searches[scope] ?? [] })
  }
  const scopeLabel = (scope: StorageScope) =>
    scope === 'save' && gameId
      ? t('CampPage.boxes', { value1: getGameLabel(gameId) })
      : t('common:storage.campSites')
  // One menu entry per storage area on screen; both sides can show the boxes.
  const toolSides: Side[] =
    phone || showDesktopDetails || leftKind === rightKind
      ? ['left']
      : ['left', 'right']
  const toolTargets = toolSides.map((side) => {
    const page = pageOf(side)
    return {
      label: scopeLabel(page.kind),
      onSearch: () => openCriteria('search', side),
      onFilter: () => openCriteria('filter', side),
      onSort:
        page.kind === 'save' && boxCount > 0 && !hack
          ? () => setSortBox(page.page)
          : undefined,
    }
  })
  const jumpToMatch = (
    scope: StorageScope,
    side: Side,
    match: StorageMatch
  ) => {
    setFilterView(null)
    cancel()
    setSelected(match.pokemon)
    setLocated(
      scope === 'save'
        ? { kind: 'save', page: match.page, slot: match.slot }
        : { kind: 'camp', site: match.page, slot: match.slot }
    )
    if (phone || tool === 'view') {
      setViewingSite(scope === 'camp')
      if (scope === 'camp') setRightSite(match.page)
      else setLeftPage(match.page)
    } else if (scope === 'save') {
      if (side === 'right' && rightKind === 'save') setRightSavePage(match.page)
      else setLeftPage(match.page)
    } else if (!hasGame && side === 'left') {
      setLeftSite(match.page)
    } else {
      if (hasGame && rightKind !== 'camp') goMode('campsite')
      setRightSite(match.page)
    }
  }
  const renderGrid = (side: Side) => {
    if (filterView && filterMatches && filterSide === side) {
      const { scope, criteria } = filterView
      return (
        <StorageFilterResults
          key={filterView.id}
          matches={filterMatches}
          scope={scope}
          gameId={gameId}
          resolver={resolver}
          pageName={(page) =>
            scope === 'camp'
              ? t('CampPage.campsite', { value1: page + 1 })
              : boxLabel(save?.boxes[page]?.name ?? '', page)
          }
          onJump={(match) => jumpToMatch(scope, side, match)}
          onEdit={() => setOrganizer({ kind: 'filter', scope, side, criteria })}
          onClear={() => setFilterView(null)}
        />
      )
    }
    const page = pageOf(side)
    const active = search[page.kind]
    return (
      <StorageGrid
        key={page.kind}
        label={
          page.kind === 'save'
            ? t('common:actions.save')
            : t('common:storage.campSite')
        }
        title={titleOf(side)}
        source={page.kind}
        gameId={gameId}
        slots={slotsOf(side)}
        resolver={resolver}
        selection={selectionOf(side)}
        onPrevious={() => step(side, -1)}
        onNext={() => step(side, 1)}
        onSlot={(slot) => clickSlot(side, slot)}
        boxNavigation={boxNavigationOf(side)}
        matches={
          page.kind === 'save' && page.page >= boxCount
            ? undefined
            : active?.predicate
        }
        toolbar={
          active && (
            <div className="camp-storage-toolbar">
              <div className="camp-storage-active">
                <p role="status" title={active.summary}>
                  <strong>
                    {t('StorageOrganize.matchCount', { count: active.count })}
                  </strong>
                  {' · '}
                  {active.summary}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setSearches((current) => ({
                      ...current,
                      [page.kind]: undefined,
                    }))
                  }
                >
                  {t('StorageOrganize.clearSearch')}
                </button>
              </div>
            </div>
          )
        }
      />
    )
  }
  const footerButtons = (
    <>
      <button
        type="button"
        className="camp-upload-btn"
        disabled={!hasGame || dirty || hack}
        title={dirty ? t('CampPage.saveYourChangesBeforeTrading') : undefined}
        onClick={() => goMode('trade')}
      >
        {t('CampPage.trade')}
      </button>
      <StorageToolsMenu targets={toolTargets} />
      <button
        type="button"
        className="camp-upload-btn camp-upload-btn--primary"
        disabled={!dirty || saving || offline}
        onClick={() => void saveChanges()}
      >
        {saving ? t('common:actions.saving') : t('common:actions.save')}
      </button>
    </>
  )
  const toolSelector = (
    <ToolSelector
      value={tool}
      onChange={chooseTool}
      disabled={partyOpen || hack ? ['moveOne', 'groupMove'] : undefined}
    />
  )
  const viewNav = (
    <div
      className="camp-mode-nav camp-view-nav"
      role="group"
      aria-label={t('CampPage.pokeMonPage')}
    >
      <button
        type="button"
        aria-label={t('CampPage.previousPokeMonPage')}
        onClick={() => stepDetailsView(-1)}
      >
        <span aria-hidden="true">◀</span>
      </button>
      <p className="camp-mode-pill">{getDetailsViewLabel()[detailsView]}</p>
      <button
        type="button"
        aria-label={t('CampPage.nextPokeMonPage')}
        onClick={() => stepDetailsView(1)}
      >
        <span aria-hidden="true">▶</span>
      </button>
    </div>
  )
  const identity = selected && pokemonIdentity(selected)
  const details = (onClose?: () => void) => (
    <Panel label={t('common:pokemon.pokemon')} className="camp-details">
      <PokemonDetailsHeader pokemon={selected} onClose={onClose} />
      {identity && (
        <CollectionActions key={JSON.stringify(identity)} identity={identity} />
      )}
      {selected ? (
        <PokemonDetails
          pokemon={selected}
          resolver={resolver}
          view={detailsView}
        />
      ) : (
        <div className="camp-details-empty">
          <p>{t('CampPage.selectAPokeMonToViewItsDetails')}</p>
        </div>
      )}
    </Panel>
  )

  if (state.status === 'idle' || (!trading && state.status === 'loading'))
    return (
      <SitePage
        page={t('common:storage.camp')}
        gameId={gameId}
        trainerName={state.adventure?.save?.trainer}
        onBack={onBack}
      >
        <p role="status">{t('common:actions.loading')}</p>
      </SitePage>
    )
  if (!trading && state.status === 'error')
    return (
      <SitePage
        page={t('common:storage.camp')}
        gameId={gameId}
        trainerName={state.adventure?.save?.trainer}
        onBack={onBack}
      >
        <p role="alert">
          {state.error?.message ?? t('CampPage.theSaveCouldNotBeLoaded')}
        </p>
      </SitePage>
    )

  return (
    <CollectionEditsContext.Provider value={collectionEdits}>
      <SitePage
        page={t('common:storage.camp')}
        gameId={gameId}
        trainerName={state.adventure?.save?.trainer}
        onBack={sorting ? () => setSortBox(null) : onBack}
        bodyClassName="camp-site-body"
      >
        <div className="camp-page">
          {hack && <p role="status">{t('arcade:adventures.hackReadOnly')}</p>}
          {trading ? (
            <TradePanel
              gameId={gameId}
              onTraded={reloadGame}
              onEnd={() => goMode('move')}
            />
          ) : sorting ? (
            <StorageSort
              boxes={save.boxes}
              currentBox={sortBox}
              gameId={gameId}
              resolver={resolver}
              onSort={(moves) => {
                // A failed sort throws first, so the view stays open to show it.
                activeGame.applyBoxSort(moves)
                setSortBox(null)
                if (!moves.length) {
                  cancel(t('StorageOrganize.alreadySorted'))
                  return
                }
                setSelected(null)
                setLocated(null)
                cancel(t('StorageOrganize.sortedDraft'))
              }}
              onCancel={() => setSortBox(null)}
            />
          ) : phone ? (
            <div className="camp-stage camp-stage--phone">
              <div className="camp-side camp-left camp-phone-main">
                {renderGrid('left')}
                <div
                  className="camp-summary"
                  data-open={showSummary}
                  inert={!showSummary}
                >
                  {details(closeSummary)}
                  {viewNav}
                </div>
              </div>
              <div className="camp-phone-bar">
                {toolSelector}
                <div className="camp-phone-actions">{footerButtons}</div>
              </div>
            </div>
          ) : (
            <div className="camp-stage">
              <div className="camp-side camp-left">
                {renderGrid('left')}
                <div className="camp-side-footer camp-left-footer">
                  {footerButtons}
                </div>
              </div>
              {toolSelector}
              <div
                className={`camp-side camp-right${showDesktopDetails ? ' camp-right--view' : ''}`}
              >
                {showDesktopDetails ? details() : renderGrid('right')}
                {showDesktopDetails ? (
                  viewNav
                ) : hasGame && filterSide !== 'right' ? (
                  <div
                    className="camp-mode-nav"
                    role="group"
                    aria-label={t('CampPage.rightSide')}
                  >
                    <button
                      type="button"
                      aria-label={t('CampPage.previousRightSide')}
                      onClick={() =>
                        goMode(mode === 'campsite' ? 'move' : 'campsite')
                      }
                    >
                      <span aria-hidden="true">◀</span>
                    </button>
                    <p className="camp-mode-pill">
                      {mode === 'campsite'
                        ? t('common:storage.campSite')
                        : t('CampPage.boxes', {
                            value1: getGameLabel(gameId!),
                          })}
                    </p>
                    <button
                      type="button"
                      aria-label={t('CampPage.nextRightSide')}
                      onClick={() =>
                        goMode(mode === 'campsite' ? 'move' : 'campsite')
                      }
                    >
                      <span aria-hidden="true">▶</span>
                    </button>
                  </div>
                ) : (
                  <div className="camp-side-footer" aria-hidden="true" />
                )}
              </div>
            </div>
          )}

          {!trading && !sorting && organizer && (
            <StorageDialog
              title={
                organizer.kind === 'search'
                  ? t('common:searchPokemon')
                  : t('StorageOrganize.filterPokemon')
              }
              onClose={() => setOrganizer(null)}
            >
              <StorageCriteriaEditor
                mode={organizer.kind}
                scopeLabel={scopeLabel(organizer.scope)}
                pokemon={inventories[organizer.scope].pokemon}
                initial={organizer.criteria}
                onApply={(criteria) => {
                  if (organizer.kind === 'filter') {
                    setFilterView((current) => ({
                      scope: organizer.scope,
                      side: organizer.side,
                      criteria,
                      id: (current?.id ?? 0) + 1,
                    }))
                    setSummaryOpen(false)
                    cancel()
                  } else {
                    setSearches((current) => ({
                      ...current,
                      [organizer.scope]: criteria,
                    }))
                  }
                  setOrganizer(null)
                }}
              />
            </StorageDialog>
          )}

          {!trading && !sorting && (
            <div
              className="camp-bar"
              data-view-hint={
                phone && tool === 'view' && message === getMessage().view
              }
            >
              <p className="camp-bar-message" role="status">
                {message}
              </p>
            </div>
          )}
        </div>
      </SitePage>
    </CollectionEditsContext.Provider>
  )
}

export { GRID_SIZE }
