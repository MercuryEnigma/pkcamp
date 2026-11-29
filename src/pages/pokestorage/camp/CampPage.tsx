import { useTranslation } from 'react-i18next'
import { i18n } from '../../../services/i18n'
import { useEffect, useMemo, useState } from 'react'
import type { PokemonNode, SaveSlot } from '../../../services/pkhex'
import { activeGame } from '../../../services/activeGame'
import type { CampPokemon } from '../../../services/storage'
import { useAppNavigation } from '../../context/appNavigation'
import { usePkHex } from '../../context/PkHexContext'
import { useActiveGame } from '../../context/useActiveGame'
import { Panel } from '../../hub/Panel'
import { SitePage } from '../../hub/SitePage'
import { resolveRoute, routeHref } from '../../routing'
import { getGameLabel } from '../gameDisplay'
import { useMediaQuery } from '../arcade/useMediaQuery'
import { useNavigationGuard } from '../navigationGuard'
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
  const { t } = useTranslation(['camp', 'common'] as const)

  const state = useActiveGame()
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
  // Phones page one grid through the save, then the Camp Sites (`rightSite`).
  const [phoneOnCamp, setPhoneOnCamp] = useState(
    destination?.name === 'campSites'
  )
  const [selected, setSelected] = useState<PokemonNode | null>(null)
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
  const [saving, setSaving] = useState(false)

  useNavigationGuard(
    state.dirty,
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
      navigate(routeHref('start', { gameId }), { replace: true, guard: false })
  }, [gameId, navigate, save, state.status])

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

  const hasGame = gameId !== null && save !== null
  const leftKind: Page['kind'] = phone
    ? hasGame && !phoneOnCamp
      ? 'save'
      : 'camp'
    : hasGame
      ? 'save'
      : 'camp'
  const rightKind = hasGame && mode === 'move' ? 'save' : 'camp'
  const pageCount = boxCount + 1
  const leftIndex =
    leftKind === 'save' ? leftPage : phone ? rightSite : leftSite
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
      ? save.boxes[place.page].slots[place.slot]
      : (save.party[place.slot] ?? null)
  }
  const isParty = (place: Place) =>
    place.kind === 'save' && place.page >= boxCount
  const titleOf = (side: Side): string => {
    const kind = side === 'left' ? leftKind : rightKind
    const index = side === 'left' ? leftIndex : rightIndex
    if (kind === 'camp') return t('CampPage.campsite', { value1: index + 1 })
    return index < boxCount ? save!.boxes[index].name : t('CampPage.party')
  }
  const step = (side: Side, delta: number) => {
    if (phone) {
      // One grid: Box 1…n, Party, then each Camp Site. A pending move or
      // group stays picked, so it can be dropped in another box.
      const savePages = hasGame ? pageCount : 0
      const total = savePages + siteCount
      const current = leftKind === 'save' ? leftPage : savePages + rightSite
      const next = (current + delta + total) % total
      if (next < savePages) {
        setPhoneOnCamp(false)
        setLeftPage(next)
      } else {
        setPhoneOnCamp(true)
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
    cancel()
  }

  const cancel = (next?: string) => {
    setSource(null)
    setCorners(null)
    if (next) setMessage(next)
  }
  const chooseTool = (next: StorageTool) => {
    setTool(next)
    setSummaryOpen(false)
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
    if (tool === 'view') {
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
    if (tool === 'view') {
      const node = nodeAt(placeOf(side, slot))
      return node !== null && node === selected
    }
    return false
  }

  const saveChanges = async () => {
    setSaving(true)
    try {
      const result = await activeGame.commitDraft()
      const failed = [result.save, result.camp].find(
        (part) => part.status === 'failed'
      )
      setMessage(
        failed
          ? t('CampPage.someChangesWereNotSaved', {
              value1: failed.error?.message ?? t('camp:CampPage.unknownError'),
            })
          : t('CampPage.saved')
      )
    } finally {
      setSaving(false)
    }
  }

  const goMode = (next: 'move' | 'campsite' | 'trade') => {
    cancel()
    navigate(routeHref('camp', { gameId, mode: next }), { guard: false })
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
  const trading = mode === 'trade'

  const leftGrid = (
    <StorageGrid
      label={
        leftKind === 'save' ? t('common:actions.save') : t('CampPage.campSite')
      }
      title={titleOf('left')}
      source={leftKind}
      gameId={gameId}
      slots={slotsOf('left')}
      resolver={resolver}
      selection={selectionOf('left')}
      onPrevious={() => step('left', -1)}
      onNext={() => step('left', 1)}
      onSlot={(slot) => clickSlot('left', slot)}
    />
  )
  const footerButtons = (
    <>
      <button
        type="button"
        className="camp-upload-btn"
        disabled={!hasGame || state.dirty}
        title={
          state.dirty ? t('CampPage.saveYourChangesBeforeTrading') : undefined
        }
        onClick={() => goMode('trade')}
      >
        {t('CampPage.trade')}
      </button>
      {state.dirty && (
        <button
          type="button"
          className="camp-upload-btn camp-upload-btn--primary"
          disabled={saving || offline}
          onClick={() => void saveChanges()}
        >
          {saving ? t('common:actions.saving') : t('common:actions.save')}
        </button>
      )}
    </>
  )
  const toolSelector = (
    <ToolSelector
      value={tool}
      onChange={chooseTool}
      disabled={partyOpen ? ['moveOne', 'groupMove'] : undefined}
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
  const details = (onClose?: () => void) => (
    <Panel label={t('CampPage.pokeMon')} className="camp-details">
      <PokemonDetailsHeader pokemon={selected} onClose={onClose} />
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
      <SitePage page={t('CampPage.camp')} gameId={gameId} onBack={onBack}>
        <p role="status">{t('common:actions.loading')}</p>
      </SitePage>
    )
  if (!trading && state.status === 'error')
    return (
      <SitePage page={t('CampPage.camp')} gameId={gameId} onBack={onBack}>
        <p role="alert">
          {state.error?.message ?? t('CampPage.theSaveCouldNotBeLoaded')}
        </p>
      </SitePage>
    )

  return (
    <SitePage
      page={t('CampPage.camp')}
      gameId={gameId}
      onBack={onBack}
      bodyClassName="camp-site-body"
    >
      <div className="camp-page">
        {trading ? (
          <TradePanel
            gameId={gameId}
            onTraded={reloadGame}
            onEnd={() => goMode('move')}
          />
        ) : phone ? (
          <div className="camp-stage camp-stage--phone">
            <div className="camp-side camp-left camp-phone-main">
              {leftGrid}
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
              {leftGrid}
              <div className="camp-side-footer camp-left-footer">
                {footerButtons}
              </div>
            </div>
            {toolSelector}
            <div
              className={`camp-side camp-right${tool === 'view' ? ' camp-right--view' : ''}`}
            >
              {tool === 'view' ? (
                details()
              ) : (
                <StorageGrid
                  label={
                    rightKind === 'save'
                      ? t('common:actions.save')
                      : t('CampPage.campSite')
                  }
                  title={titleOf('right')}
                  source={rightKind}
                  gameId={gameId}
                  slots={slotsOf('right')}
                  resolver={resolver}
                  selection={selectionOf('right')}
                  onPrevious={() => step('right', -1)}
                  onNext={() => step('right', 1)}
                  onSlot={(slot) => clickSlot('right', slot)}
                />
              )}
              {tool === 'view' ? (
                viewNav
              ) : hasGame ? (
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
                      ? t('CampPage.campSite')
                      : t('CampPage.boxes', { value1: getGameLabel(gameId!) })}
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

        {!trading && (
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
  )
}

export { GRID_SIZE }
