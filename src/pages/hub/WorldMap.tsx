import { useTranslation } from 'react-i18next'
import type { Gen3GameId } from '../../services/saveLibrary'
import { incompatibleHack } from '../../services/storage/adventureStore'
import { useSelectedAdventure } from '../context/useAdventureSelection'
import { SiteCard } from './SiteCard'
import { SitePage } from './SitePage'

export function WorldMap({
  gameId,
  onCamp,
  onLab,
  onArcade,
  onBack,
}: {
  gameId: Gen3GameId | null
  onCamp: () => void
  onLab: () => void
  onArcade?: () => void
  onBack: () => void
}) {
  const { t } = useTranslation(['hub', 'common', 'arcade'] as const)
  const { adventure, loading } = useSelectedAdventure(gameId)
  const blocked = incompatibleHack(adventure)

  return (
    <SitePage
      page={t('WorldMap.pkcamp')}
      gameId={gameId}
      trainerName={adventure?.save?.trainer}
      onBack={onBack}
    >
      <nav
        className="site-tiles hub-map"
        aria-label={t('WorldMap.pkcampAreas')}
      >
        <SiteCard
          className="hub-map-arcade"
          title={t('common:storage.arcade')}
          description={
            onArcade
              ? t('WorldMap.playYourAdventure')
              : t('WorldMap.selectAGameFirst')
          }
          onClick={onArcade}
          disabled={!onArcade}
        />
        <SiteCard
          className="hub-map-camp"
          title={t('common:storage.camp')}
          disabled={blocked || loading}
          description={
            loading
              ? t('arcade:adventures.preparing')
              : blocked
                ? t('arcade:adventures.incompatible')
                : t('WorldMap.moveAndTradePokeMon')
          }
          onClick={onCamp}
        />
        <SiteCard
          className="hub-map-lab"
          title={t('common:storage.lab')}
          description={t('WorldMap.collectionsAndResearch')}
          onClick={onLab}
        />
        <button type="button" className="hub-map-change" onClick={onBack}>
          <span aria-hidden="true">←</span>
          {t('WorldMap.changeGame')}
        </button>
      </nav>
    </SitePage>
  )
}
