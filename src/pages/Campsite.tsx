import { useEffect, useRef, useState } from 'react'
import { StartMenu } from './hub/StartMenu'
import { WorldMap } from './hub/WorldMap'
import { useHubStartup } from './hub/useHubStartup'
import './pokestorage/camp.css'
import './hub/hub.css'
import { PokeStorageMain } from './pokestorage/PokeStorageMain'
import { LabMain } from './pokestorage/lab/LabMain'
import type { CampDestination } from './pokestorage/PokeStorageMain'
import { useAppNavigation } from './context/appNavigation'
import { resolveRoute, routeHref } from './routing'
import { activeGame } from '../services/activeGame'
import { collections } from '../services/collections'
import { guide } from '../services/guide'
import { useActiveGame } from './context/useActiveGame'
import { usePkHex } from './context/PkHexContext'
import type { StorageProvider } from '../services/storage'

export function Campsite() {
  const startup = useHubStartup()
  const { adapter } = usePkHex()
  const active = useActiveGame()
  const { location, navigate } = useAppNavigation()
  const resolved = resolveRoute(location)
  const previousProvider = useRef<StorageProvider | null>(null)
  // A Lab entry opened its Cabin or Camp Site in the Camp Zone. The Lab stays
  // mounted (hidden) so Back returns to the same entry.
  const [fromLab, setFromLab] = useState<{
    id: number
    destination: CampDestination
  } | null>(null)
  const [labReturns, setLabReturns] = useState(0)

  const openInCamp = (destination: CampDestination) => {
    setFromLab((current) => ({ id: (current?.id ?? 0) + 1, destination }))
    const gameId =
      destination.name === 'cabin'
        ? destination.gameId
        : resolved.kind === 'route'
          ? resolved.route.gameId
          : null
    navigate(
      routeHref('camp', {
        gameId,
        mode: destination.name === 'cabin' ? 'move' : 'campsite',
        run: destination.name === 'cabin' ? destination.adventureId : undefined,
      })
    )
  }
  const returnToLab = () => {
    setLabReturns((count) => count + 1)
    const gameId = resolved.kind === 'route' ? resolved.route.gameId : null
    navigate(routeHref('lab', { gameId, mode: 'collection' }))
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
  // Vanilla reference data follows the selected stock ROM.
  useEffect(() => {
    if (
      !startup.ready ||
      active.status !== 'ready' ||
      active.gameId !== routeGameId
    ) {
      guide.clear()
      return
    }
    const source = active.adventure?.source
    void guide.select(
      source?.kind === 'hack' ? null : routeGameId,
      startup.provider,
      {
        romHash: source?.kind === 'stock' ? source.romHash : undefined,
      }
    )
  }, [
    active.adventure,
    active.gameId,
    active.status,
    routeGameId,
    startup.provider,
    startup.ready,
  ])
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
    collections.selectProvider(startup.provider)
    if (!adapter) return
    void activeGame
      .select(
        routeGameId,
        startup.provider,
        adapter,
        routeRun,
        Boolean(
          activeGame.getSnapshot().adventure && !activeGame.getSnapshot().dirty
        )
      )
      .catch(() => {})
  }, [
    adapter,
    navigate,
    routeGameId,
    routePage,
    routeRun,
    startup.provider,
    startup.ready,
  ])

  useEffect(() => {
    if (!startup.ready || !adapter || !routeGameId || routePage === 'arcade')
      return
    const refresh = () => {
      if (
        activeGame.getSnapshot().status !== 'ready' ||
        activeGame.getSnapshot().dirty
      )
        return
      void activeGame
        .select(routeGameId, startup.provider, adapter, routeRun, true)
        .catch(() => {})
    }
    window.addEventListener('focus', refresh)
    const resume = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [
    adapter,
    routeGameId,
    routePage,
    routeRun,
    startup.provider,
    startup.ready,
  ])

  if (resolved.kind === 'redirect') return null
  const route = resolved.route
  if (route.page === 'arcade') return null
  if (route.page !== 'start' && (!startup.ready || !startup.sourceId))
    return null

  const toHub = () => {
    setFromLab(null)
    navigate(routeHref('hub', { gameId: route.gameId }))
  }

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
            navigate(routeHref('camp', { gameId: route.gameId, mode: 'move' }))
          }
          onLab={() => navigate(routeHref('lab', { gameId: route.gameId }))}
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
        <PokeStorageMain
          key={fromLab?.id ?? 'camp'}
          onBack={toHub}
          destination={fromLab?.destination}
          onReturn={fromLab ? returnToLab : undefined}
        />
      )}
      {(route.page === 'lab' || fromLab) && (
        <LabMain
          hidden={route.page !== 'lab'}
          onBack={toHub}
          onOpenInCamp={openInCamp}
          campReturns={labReturns}
        />
      )}
    </>
  )
}
