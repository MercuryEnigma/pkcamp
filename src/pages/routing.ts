import { ROSTER, type Gen3GameId } from '../services/saveLibrary'
import { ADVENTURE_ID } from '../services/storage/adventureStore'

export const SUPPORTED_GAMES = new Set(ROSTER[3] as readonly Gen3GameId[])

export type CampMode = 'summary' | 'group' | 'move' | 'campsite' | 'trade'
export type LabMode =
  | 'collection'
  | 'transporter'
  | 'tools'
  | 'gifts'
  | 'saves'
  | 'dumps'
  | 'settings'
  | 'news'
export type SettingsTab =
  | 'backups'
  | 'appearance'
  | 'storage'
  | 'hardware'
  | 'arcade-controls'
  | 'arcade-skin'
  | 'adventures'

export type ArcadeRoute = {
  page: 'arcade'
  /**
   * `adventure` keeps the picker open; `trade` opens Trade, which never runs a
   * game; `tv` opens a run in TV Mode.
   */
  mode?: 'adventure' | 'trade' | 'tv'
  gameId: Gen3GameId
  trainer?: string
  hack?: string
  run?: string
}

export type AppRoute =
  | { page: 'start'; gameId: Gen3GameId | null }
  | { page: 'hub'; gameId: Gen3GameId | null }
  | { page: 'camp'; gameId: Gen3GameId | null; mode: CampMode; run?: string }
  | {
      page: 'lab'
      gameId: Gen3GameId | null
      mode: LabMode | null
      tab: SettingsTab | null
    }
  | ArcadeRoute

export type RouteResolution =
  { kind: 'route'; route: AppRoute } | { kind: 'redirect'; href: string }

const CAMP_MODES = new Set<CampMode>([
  'summary',
  'group',
  'move',
  'campsite',
  'trade',
])
const LAB_MODES = new Set<LabMode>([
  'collection',
  'transporter',
  'tools',
  'gifts',
  'saves',
  'dumps',
  'settings',
  'news',
])
const SETTINGS_TABS = new Set<SettingsTab>([
  'backups',
  'appearance',
  'storage',
  'hardware',
  'arcade-controls',
  'arcade-skin',
  'adventures',
])

function basePath(base: string): string {
  const withLeadingSlash = base.startsWith('/') ? base : `/${base}`
  return withLeadingSlash.endsWith('/')
    ? withLeadingSlash
    : `${withLeadingSlash}/`
}

function single(params: URLSearchParams, name: string): string | null {
  const values = params.getAll(name)
  return values.length <= 1 ? (values[0] ?? null) : '__duplicate__'
}

function gameFrom(params: URLSearchParams): Gen3GameId | null | undefined {
  const value = single(params, 'game')
  if (value === null) return null
  if (!value || !SUPPORTED_GAMES.has(value as Gen3GameId)) return undefined
  return value as Gen3GameId
}

function relativePage(pathname: string, base: string): string | null {
  const root = basePath(base)
  const rootWithoutSlash = root.slice(0, -1)
  if (pathname === rootWithoutSlash || pathname === root) return 'start'
  if (!pathname.startsWith(root)) return null
  const relative = pathname.slice(root.length).replace(/\/+$/, '')
  return relative || 'start'
}

export function routeHref(
  page: AppRoute['page'],
  options: {
    gameId?: Gen3GameId | null
    mode?: CampMode | LabMode | ArcadeRoute['mode'] | null
    tab?: SettingsTab | null
    adventure?: string
    trainer?: string
    hack?: string
    run?: string
  } = {},
  base = import.meta.env.BASE_URL
): string {
  const root = basePath(base)
  const pathname = page === 'start' ? root : `${root}${page}/`
  const params = new URLSearchParams()
  if (options.gameId) params.set('game', options.gameId)
  if (options.mode) params.set('mode', options.mode)
  if (options.tab) params.set('tab', options.tab)
  if (page === 'arcade') {
    if (options.adventure) params.set('adventure', options.adventure)
    if (options.trainer) params.set('trainer', options.trainer)
    if (options.hack) params.set('hack', options.hack)
  }
  if ((page === 'arcade' || page === 'camp') && options.run)
    params.set('run', options.run)
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname
}

/** Parses and canonicalizes every public pkCamp page URL. */
export function resolveRoute(
  location: Pick<Location, 'pathname' | 'search'>,
  base = import.meta.env.BASE_URL
): RouteResolution {
  const page = relativePage(location.pathname, base)
  const params = new URLSearchParams(location.search)
  const gameId = gameFrom(params)
  const toStart = (): RouteResolution => ({
    kind: 'redirect',
    href: routeHref('start', {}, base),
  })
  if (gameId === undefined || page === null) return toStart()

  const mode = single(params, 'mode')
  const tab = single(params, 'tab')
  switch (page) {
    case 'start':
      if (mode !== null || tab !== null) return toStart()
      return { kind: 'route', route: { page, gameId } }
    case 'hub':
      if (mode !== null || tab !== null) return toStart()
      return { kind: 'route', route: { page, gameId } }
    case 'camp': {
      if (tab !== null) return toStart()
      if (mode === null) {
        return {
          kind: 'redirect',
          href: routeHref('camp', { gameId, mode: 'summary' }, base),
        }
      }
      if (!CAMP_MODES.has(mode as CampMode)) return toStart()
      if (mode === 'campsite' && gameId === null) {
        return {
          kind: 'redirect',
          href: routeHref('camp', { mode: 'summary' }, base),
        }
      }
      const run = single(params, 'run')
      if (run !== null && (!gameId || !ADVENTURE_ID.test(run))) return toStart()
      return {
        kind: 'route',
        route: {
          page,
          gameId,
          mode: mode as CampMode,
          ...(run ? { run } : {}),
        },
      }
    }
    case 'lab': {
      if (mode !== null && !LAB_MODES.has(mode as LabMode)) return toStart()
      if (tab !== null) {
        if (mode !== 'settings' || !SETTINGS_TABS.has(tab as SettingsTab))
          return toStart()
      }
      return {
        kind: 'route',
        route: {
          page,
          gameId,
          mode: mode as LabMode | null,
          tab: tab as SettingsTab | null,
        },
      }
    }
    case 'arcade': {
      if (
        (mode !== null &&
          mode !== 'adventure' &&
          mode !== 'trade' &&
          mode !== 'tv') ||
        tab !== null
      )
        return toStart()
      if (gameId === null) {
        return {
          kind: 'redirect',
          href: routeHref('hub', {}, base),
        }
      }
      const adventure = single(params, 'adventure')
      const trainer = single(params, 'trainer')
      const hack = single(params, 'hack')
      const run = single(params, 'run')
      const ot = adventure ?? trainer
      const safeOt =
        ot &&
        ot.length <= 80 &&
        ot.trim() &&
        !Array.from(ot).some(
          (character) =>
            character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127
        ) &&
        ot !== '__duplicate__' &&
        !(adventure !== null && trainer !== null)
          ? ot
          : undefined
      const safeHack =
        hack && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(hack) && hack.length <= 128
          ? hack
          : undefined
      const safeRun = run && ADVENTURE_ID.test(run) ? run : undefined
      if (
        (ot !== null && !safeOt) ||
        (hack !== null && !safeHack) ||
        (run !== null && (!safeRun || safeOt || safeHack))
      ) {
        return {
          kind: 'redirect',
          href: routeHref(
            'arcade',
            {
              gameId,
              adventure: safeOt,
              hack: safeHack,
            },
            base
          ),
        }
      }
      return {
        kind: 'route',
        route: {
          page,
          gameId,
          ...((mode === 'adventure' || mode === 'trade') && !safeRun
            ? { mode }
            : {}),
          ...(mode === 'tv' && safeRun ? { mode } : {}),
          ...(safeOt ? { trainer: safeOt } : {}),
          ...(safeHack ? { hack: safeHack } : {}),
          ...(safeRun ? { run: safeRun } : {}),
        },
      }
    }
    default:
      return toStart()
  }
}
