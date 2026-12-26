import { useEffect, useRef, useState } from 'react'
import { StartMenu } from './hub/StartMenu'
import { WorldMap } from './hub/WorldMap'
import { useHubStartup } from './hub/useHubStartup'
import './pokestorage/camp.css'
import './hub/hub.css'
import { CampPage } from './pokestorage/camp/CampPage'
import { LabMain } from './pokestorage/lab/LabMain'
import type { CampDestination } from './pokestorage/campDestination'
import { useAppNavigation } from './context/appNavigation'
import { resolveRoute, routeHref, type AppRoute } from './routing'
import { activeGame } from '../services/activeGame'
import { collections } from '../services/collections'
import { useAdventureServices } from './context/useAdventureServices'
import type { StorageProvider } from '../services/storage'

export function Campsite() {
  const startup = useHubStartup()
  const { location, navigate } = useAppNavigation()
  const resolved = resolveRoute(location)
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
    if (resolved.route.page === 'arcade') {
      window.location.replace(
        routeHref('arcade', {
          gameId: resolved.route.gameId,
          mode: resolved.route.mode,
          adventure: resolved.route.trainer,
          hack: resolved.route.hack,
          run: resolved.route.run,
        })
      )
      return
    }
    if (
      resolved.route.page !== 'start' &&
      (startup.error || (startup.ready && !startup.sourceId))
    ) {
      navigate(routeHref('start'), { replace: true, guard: false })
    }
  }, [navigate, resolved, startup.error, startup.ready, startup.sourceId])

  const routePage = resolved.kind === 'route' ? resolved.route.page : null
  const routeGameId = resolved.kind === 'route' ? resolved.route.gameId : null
  const routeRun =
    resolved.kind === 'route' && resolved.route.page === 'camp'
      ? resolved.route.run
      : undefined
  // Scope the destination to this visit, including when leaving via browser
  // history, the cartridge or Settings. A vetoed navigation keeps the visit.
  if (
    fromLab &&
    (routePage !== 'camp' || routeGameId !== fromLab.route.gameId)
  ) {
    setFromLab(null)
  }
  const loadAdventure =
    startup.ready &&
    !!routePage &&
    routePage !== 'arcade' &&
    (routePage !== 'start' || !!routeGameId)
  useAdventureServices(startup.provider, routeGameId, loadAdventure, routeRun)

  useEffect(() => {
    const providerChanged =
      previousProvider.current !== null &&
      previousProvider.current !== startup.provider
    if (providerChanged) {
      previousProvider.current = startup.provider
      collections.clearProvider()
      activeGame.clear()
      navigate(routeHref('start'), { replace: true, guard: false })
      return
    }
    if (!startup.ready) return
    previousProvider.current = startup.provider
    if (!routePage || routePage === 'arcade') return
    if (routePage === 'start' && !routeGameId) {
      activeGame.clear()
      return
    }
  }, [navigate, routeGameId, routePage, startup.provider, startup.ready])

  if (resolved.kind === 'redirect') return null
  const route = resolved.route
  if (route.page === 'arcade') return null
  if (route.page !== 'start' && (!startup.ready || !startup.sourceId))
    return null

  const labRoute = route.page === 'lab' ? route : fromLab?.route
  const toHub = () => navigate(routeHref('hub', { gameId: route.gameId }))

  return (
    <>
      {route.page === 'start' && (
        <StartMenu
          startup={startup}
          gameId={route.gameId}
          onChooseGame={(gameId) => navigate(routeHref('start', { gameId }))}
          onOpenGame={(gameId) => navigate(routeHref('hub', { gameId }))}
          onContinueWithoutSave={() => navigate(routeHref('hub'))}
          onCancelGame={() => navigate(routeHref('start'))}
        />
      )}
      {route.page === 'hub' && (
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
              ? () =>
                  window.location.assign(
                    routeHref('arcade', { gameId: route.gameId })
                  )
              : undefined
          }
          onBack={() => navigate(routeHref('start'))}
        />
      )}
      {route.page === 'camp' && (
        <CampPage
          key={route.gameId}
          onBack={fromLab ? returnToLab : toHub}
          onOpenMap={toHub}
          destination={fromLab?.destination}
        />
      )}
      {labRoute && (
        <LabMain
          route={labRoute}
          hidden={route.page !== 'lab'}
          onBack={toHub}
          onOpenInCamp={openInCamp}
          campReturns={labReturns}
        />
      )}
    </>
  )
}
