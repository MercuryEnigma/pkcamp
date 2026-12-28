import { useEffect, useRef, useState } from 'react'
import { StartMenu } from './hub/StartMenu'
import { ArcadeLoading } from './pokestorage/arcade/ArcadeLoading'
import { WorldMap } from './hub/WorldMap'
import { useHubStartup } from './hub/useHubStartup'
import './pokestorage/camp.css'
import './hub/hub.css'
import type { CampDestination } from './pokestorage/campDestination'
import { useAppNavigation } from './context/appNavigation'
import { resolveRoute, routeHref, type AppRoute } from './routing'
import { activeGame } from '../services/activeGame'
import { collections } from '../services/collections'
import { usePreload } from './context/usePreload'
import { useZoneEntry } from './context/useZoneEntry'
import { LoadingScreen } from './hub/LoadingScreen'
import { guide } from '../services/guide'
import { i18n } from '../services/i18n'
import type { StorageProvider } from '../services/storage'

// Dynamic imports keep the zone code out of the title bundle.
const loadCamp = () => import('./pokestorage/camp/CampPage')
const loadLab = () => import('./pokestorage/lab/LabMain')
const loadArcade = () => import('./pokestorage/arcade/ArcadePage')

export function Campsite({ started }: { started: boolean }) {
  const { location, navigate } = useAppNavigation()
  const resolved = resolveRoute(location)
  const startup = useHubStartup(
    resolved.kind === 'route' && resolved.route.page === 'start'
  )
  const camp = usePreload(loadCamp)
  const lab = usePreload(loadLab)
  const arcade = usePreload(loadArcade)
  const CampPage = camp.value?.CampPage
  const LabMain = lab.value?.LabMain
  const ArcadePage = arcade.value?.default
  const previousProvider = useRef<StorageProvider | null>(null)
  // A Lab entry opened its Cabin or Camp Site in the Camp Zone. The Lab stays
  // mounted (hidden) so Back returns to the same entry.
  const [fromLab, setFromLab] = useState<{
    destination: CampDestination
    route: Extract<AppRoute, { page: 'lab' }>
  } | null>(null)
  const [labReturns, setLabReturns] = useState(0)

  const openInCamp = (destination: CampDestination) => {
    if (resolved.kind !== 'route' || resolved.route.page !== 'lab') return
    const route = resolved.route
    const href = routeHref('camp', {
      gameId: destination.name === 'cabin' ? destination.gameId : route.gameId,
      mode: 'summary',
      run: destination.name === 'cabin' ? destination.adventureId : undefined,
    })
    if (navigate(href)) {
      setFromLab({ destination, route })
    }
  }
  const returnToLab = () => {
    if (fromLab && navigate(routeHref('lab', fromLab.route))) {
      setLabReturns((count) => count + 1)
    }
  }

  useEffect(() => {
    if (resolved.kind === 'redirect') {
      navigate(resolved.href, { replace: true, guard: false })
      return
    }
    if (
      resolved.route.page !== 'start' &&
      resolved.route.page !== 'arcade' &&
      (startup.error || (startup.ready && !startup.sourceId))
    ) {
      navigate(routeHref('start'), { replace: true, guard: false })
    }
  }, [navigate, resolved, startup.error, startup.ready, startup.sourceId])

  const routePage = resolved.kind === 'route' ? resolved.route.page : null
  // A running player owns its save destination until it exits. It handles
  // account changes by pausing and keeping the original provider pinned.
  const player =
    resolved.kind === 'route' &&
    resolved.route.page === 'arcade' &&
    !!resolved.route.run
  const routeGameId = resolved.kind === 'route' ? resolved.route.gameId : null
  const entry = useZoneEntry(
    resolved.kind === 'route' ? resolved.route : null,
    startup.provider,
    startup.ready
  )
  // Scope the destination to this visit, including when leaving via browser
  // history, the cartridge or Settings. A vetoed navigation keeps the visit.
  if (
    fromLab &&
    ((routePage !== 'camp' && !(routePage === 'lab' && entry.loading)) ||
      routeGameId !== fromLab.route.gameId)
  ) {
    setFromLab(null)
  }
  useEffect(() => {
    const syncTitle = () => {
      document.title = i18n.t(
        routePage === 'arcade'
          ? 'common:document.arcadeTitle'
          : 'common:document.mainTitle'
      )
    }
    syncTitle()
    i18n.on('languageChanged', syncTitle)
    return () => {
      i18n.off('languageChanged', syncTitle)
    }
  }, [routePage])
  useEffect(() => {
    const providerChanged =
      previousProvider.current !== null &&
      previousProvider.current !== startup.provider
    if (providerChanged && player) return
    if (providerChanged) {
      previousProvider.current = startup.provider
      guide.clear()
      activeGame.clear()
      navigate(routeHref('start'), { replace: true, guard: false })
      return
    }
    if (!startup.ready) return
    previousProvider.current = startup.provider
    if (!routePage || routePage === 'arcade') return
    if (routePage === 'start' && !routeGameId) {
      guide.clear()
      activeGame.clear()
      return
    }
  }, [
    navigate,
    player,
    routeGameId,
    routePage,
    startup.provider,
    startup.ready,
  ])

  useEffect(() => {
    if (startup.sessionReady) collections.selectProvider(startup.provider)
  }, [startup.sessionReady, startup.provider])

  if (!started) return null
  if (resolved.kind === 'redirect') return <LoadingScreen />
  if (!startup.ready && !(player && entry.hasEntered))
    return <LoadingScreen error={startup.error} retry={startup.retry} />
  const route = resolved.route
  if (route.page !== 'start' && route.page !== 'arcade' && !startup.sourceId)
    return <LoadingScreen />

  const labRoute = route.page === 'lab' ? route : fromLab?.route
  const toHub = () => navigate(routeHref('hub', { gameId: route.gameId }))

  return (
    <>
      {entry.loading && (
        <LoadingScreen
          error={entry.error}
          retry={entry.retry}
          back={() => navigate(routeHref('start'))}
        />
      )}
      {!entry.loading &&
        route.page === 'arcade' &&
        (ArcadePage ? (
          <ArcadePage route={route} />
        ) : !arcade.error ? (
          <ArcadeLoading route={route} />
        ) : (
          <LoadingScreen
            error={arcade.error}
            retry={arcade.retry}
            back={toHub}
          />
        ))}
      {!entry.loading && route.page === 'start' && (
        <StartMenu
          startup={startup}
          gameId={route.gameId}
          onChooseGame={(gameId) => navigate(routeHref('start', { gameId }))}
          onOpenGame={(gameId) => navigate(routeHref('hub', { gameId }))}
          onContinueWithoutSave={() => navigate(routeHref('hub'))}
          onCancelGame={() => navigate(routeHref('start'))}
        />
      )}
      {!entry.loading && route.page === 'hub' && (
        <WorldMap
          gameId={route.gameId}
          onCamp={() =>
            navigate(
              routeHref('camp', { gameId: route.gameId, mode: 'summary' })
            )
          }
          onLab={() =>
            navigate(
              routeHref('lab', { gameId: route.gameId, mode: 'collection' })
            )
          }
          onArcade={
            route.gameId
              ? () => navigate(routeHref('arcade', { gameId: route.gameId }))
              : undefined
          }
          onBack={() => navigate(routeHref('start'))}
        />
      )}
      {!entry.loading &&
        route.page === 'camp' &&
        (CampPage ? (
          <CampPage
            key={route.gameId}
            onBack={fromLab ? returnToLab : toHub}
            onOpenMap={toHub}
            destination={fromLab?.destination}
          />
        ) : (
          <LoadingScreen error={camp.error} retry={camp.retry} back={toHub} />
        ))}
      {labRoute &&
        (!entry.loading || fromLab) &&
        (LabMain ? (
          <LabMain
            route={labRoute}
            hidden={route.page !== 'lab' || entry.loading}
            onBack={toHub}
            onOpenInCamp={openInCamp}
            campReturns={labReturns}
          />
        ) : (
          <LoadingScreen error={lab.error} retry={lab.retry} back={toHub} />
        ))}
    </>
  )
}
