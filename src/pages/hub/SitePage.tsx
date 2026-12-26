import type { Mode } from './ModeIcon'
import type { Zone } from './ZoneButton'
import { useContext, type ReactNode } from 'react'
import type { Gen3GameId } from '../../services/saveLibrary'
import {
  AppNavigationContext,
  type NavigateOptions,
} from '../context/appNavigation'
import { routeHref } from '../routing'
import { PageHeader } from './PageHeader'
import '../pokestorage/camp.css'
import './hub.css'
import './siteComponents.css'

/**
 * The shared page frame: one board that fills the viewport, with the shared
 * header on top and a body that takes the remaining height. Pages lay out
 * their body in percentages of it and scroll long content inside panels, so
 * the page itself never scrolls.
 */
export function SitePage({
  page,
  zone,
  mode,
  onOpenMap,
  gameId,
  trainerName,
  onBack,
  onChangeGame,
  onOpenSettings,
  headerInert,
  className,
  bodyClassName,
  children,
}: {
  page: string
  zone?: Zone
  mode?: Mode
  onOpenMap?: () => void
  gameId: Gen3GameId | null
  trainerName?: string | null
  onBack: () => void
  onChangeGame?: () => void
  onOpenSettings?: () => void
  headerInert?: boolean
  className?: string
  bodyClassName?: string
  children: ReactNode
}) {
  const navigation = useContext(AppNavigationContext)
  const navigate = (href: string, options?: NavigateOptions) => {
    if (navigation) navigation.navigate(href, options)
    else window.location.assign(href)
  }
  return (
    <main className={`camp-root hub-root site-page ${className ?? ''}`}>
      <section className="site-board">
        <PageHeader
          page={page}
          zone={zone}
          mode={mode}
          onOpenMap={onOpenMap}
          gameId={gameId}
          trainerName={trainerName}
          inert={headerInert}
          onBack={onBack}
          onChangeGame={onChangeGame ?? (() => navigate(routeHref('start')))}
          // The badge has already confirmed leaving.
          onOpenSettings={
            onOpenSettings ??
            (() =>
              navigate(
                routeHref('lab', { gameId, mode: 'settings', tab: 'storage' }),
                { guard: false }
              ))
          }
        />
        <div className={`site-body ${bodyClassName ?? ''}`}>{children}</div>
      </section>
    </main>
  )
}
