import { incompatibleHack } from '../../../services/storage/adventureStore'
import { useSelectedAdventure } from '../../context/useAdventureSelection'
import { useTranslation } from 'react-i18next'
import { i18n } from '../../../services/i18n'
import { useState } from 'react'
import { useAppNavigation } from '../../context/appNavigation'
import { SitePage } from '../../hub/SitePage'

import { routeHref, type AppRoute, type LabMode } from '../../routing'
import { NavigationScopeProvider } from '../navigationGuard'
import type { CampDestination } from '../campDestination'
import { LabHardware } from './LabHardware'
import { CollectionView, type CollectionScreen } from './CollectionView'
import { LabMenu, type CollectionTab, type OpenLabMode } from './LabMenu'
import { LabScreen } from './LabScreen'
import { LabSettings } from './LabSettings'
import { PatchNotes } from './PatchNotes'
import { UnsupportedToolScreen } from './ToolPage'

type LabRoute = Extract<AppRoute, { page: 'lab' }>

const getTitle = (): Record<LabMode, string> => ({
  collection: i18n.t('common:storage.lab'),
  transporter: i18n.t('lab:tools.transporter'),
  tools: i18n.t('lab:tools.researchTools'),
  gifts: i18n.t('lab:tools.mysteryGifts'),
  saves: i18n.t('lab:tools.cartridgeSaves'),
  dumps: i18n.t('lab:tools.romBiosDumps'),
  settings: i18n.t('common:actions.settings'),
  news: i18n.t('lab:tools.patchNotes'),
})
/**
 * The Lab opens Collections by default and supports `/lab/?mode=`. The route decides
 * the page; this component stays mounted (hidden) while the player visits
 * Camp from a PC entry, so Back returns to the same entry.
 */
export function LabMain({
  route,
  onBack,
  onOpenInCamp,
  campReturns,
  hidden = false,
}: {
  route: LabRoute
  /** Leaves the Lab for the Hub. */
  onBack: () => void
  /** Opens a PC entry's save or Camp Site match in Camp. */
  onOpenInCamp: (destination: CampDestination) => void
  /** Bumped each time the player comes back from Camp. */
  campReturns: number
  hidden?: boolean
}) {
  const { t } = useTranslation([
    'lab',
    'common',
    'arcade',
    'collections',
  ] as const)

  const { navigate } = useAppNavigation()
  const { gameId, tab } = route
  const mode = route.mode ?? 'collection'
  const [screen, setScreen] = useState<CollectionScreen>('home')
  const { adventure, loading } = useSelectedAdventure(gameId)
  const hack = adventure?.source.kind === 'hack'
  const blocked = incompatibleHack(adventure)
  const go: OpenLabMode = (next) => {
    navigate(routeHref('lab', { gameId, mode: next }))
  }
  const openCollection = (screen: CollectionTab) => {
    if (navigate(routeHref('lab', { gameId, mode: 'collection' }))) {
      setScreen(screen)
    }
  }
  const back = () => {
    if (mode === 'gifts' || mode === 'saves' || mode === 'dumps') go('tools')
    else if (mode !== 'collection') openCollection('home')
    else if (screen === 'entry') setScreen('grid')
    else if (screen !== 'home') setScreen('home')
    else onBack()
  }
  // A background selection refresh must not unmount an open collection draft.
  const preparing = loading && !adventure
  const showCollections = mode === 'collection' && !blocked && !preparing
  const title = getTitle()[mode]
  function workspace() {
    switch (mode) {
      case 'collection':
        return preparing ? (
          <p className="pc-empty" role="status">
            {t('arcade:adventures.preparing')}
          </p>
        ) : (
          <UnsupportedToolScreen
            title={t('collections:researchSystem')}
            message={t('arcade:adventures.incompatible')}
          />
        )
      case 'settings':
        return <LabSettings gameId={gameId} tab={tab ?? 'backups'} />
      case 'news':
        return <PatchNotes />
      default:
        return (
          <LabHardware
            mode={mode}
            title={title}
            hack={hack}
            blocked={blocked}
            onOpen={go}
          />
        )
    }
  }

  const active = mode === 'settings' || mode === 'transporter' ? mode : null

  return (
    <NavigationScopeProvider value={!hidden}>
      <div hidden={hidden}>
        <SitePage
          zone="lab"
          mode={
            mode === 'collection'
              ? screen === 'entry'
                ? 'grid'
                : screen === 'builder'
                  ? 'home'
                  : screen
              : mode === 'settings' || mode === 'transporter' || mode === 'news'
                ? mode
                : 'tools'
          }
          // The zone's name, as in Camp and the Arcade: each screen titles itself.
          page={t('common:storage.lab')}
          gameId={gameId}
          trainerName={adventure?.save?.trainer}
          onOpenMap={onBack}
          onBack={back}
          bodyClassName="lab-body"
        >
          {showCollections ? (
            <CollectionView
              screen={screen}
              setScreen={setScreen}
              onOpen={go}
              onOpenInCamp={onOpenInCamp}
              campReturns={campReturns}
            />
          ) : (
            <>
              <LabScreen current={mode} onOpen={go}>
                {workspace()}
              </LabScreen>
              <LabMenu
                active={active}
                unavailable={blocked || loading}
                onSelect={openCollection}
                onOpen={go}
              />
            </>
          )}
        </SitePage>
      </div>
    </NavigationScopeProvider>
  )
}
