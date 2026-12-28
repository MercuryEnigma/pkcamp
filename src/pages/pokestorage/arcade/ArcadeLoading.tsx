import { useTranslation } from 'react-i18next'
import { useAppNavigation } from '../../context/appNavigation'
import { SitePage } from '../../hub/SitePage'
import { routeHref, type ArcadeRoute } from '../../routing'
import { getGameLabel } from '../gameDisplay'
import { ArcadeCabinet } from './ArcadeCabinet'

/** The cabinet and Back button ship with the Hub so entering Arcade never
 * depends on downloading the player or resolving the active adventure. */
export function ArcadeLoading({ route }: { route: ArcadeRoute }) {
  const { gameId, mode } = route
  const { navigate } = useAppNavigation()
  const { t } = useTranslation(['arcade', 'common'] as const)
  return (
    <SitePage
      zone="arcade"
      mode={mode ?? 'play'}
      page={t('common:storage.arcade')}
      gameId={gameId}
      onBack={() => navigate(routeHref('hub', { gameId }))}
      bodyClassName="arcade-loading"
    >
      <ArcadeCabinet
        marquee={t('ArcadePlayer.pokeMon', { value1: getGameLabel(gameId) })}
      >
        <p role="status">{t('adventures.loading')}</p>
      </ArcadeCabinet>
    </SitePage>
  )
}
