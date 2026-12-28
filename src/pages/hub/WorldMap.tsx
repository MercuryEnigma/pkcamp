import { useBubbleTransition } from './useBubbleTransition'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Gen3GameId } from '../../services/saveLibrary'
import { incompatibleHack } from '../../services/storage/adventureStore'
import { useSelectedAdventure } from '../context/useAdventureSelection'
import '../pokestorage/toolSelector.css'
import { CartridgeIcon } from './CartridgeButton'
import { HubArt } from './HubArt'
import { SitePage } from './SitePage'
import { ZoneIcon, type Zone } from './ZoneButton'

type Entrance = {
  zone: Zone
  title: string
  description: string
  onClick?: () => void
  disabled?: boolean
}

/**
 * Each tile mirrors its rail button's action and highlight. The rail owns
 * keyboard and screen-reader navigation, with the tiles as pointer targets.
 */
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
  const transition = useBubbleTransition()
  const { t } = useTranslation(['hub', 'common', 'arcade'] as const)
  const { adventure, loading } = useSelectedAdventure(gameId)
  const blocked = incompatibleHack(adventure)
  const id = useId()
  const [open, setOpen] = useState<Zone | null>(null)

  const entrances: Entrance[] = [
    {
      zone: 'camp',
      title: t('common:storage.camp'),
      description: loading
        ? t('arcade:adventures.preparing')
        : blocked
          ? t('arcade:adventures.incompatible')
          : t('WorldMap.moveAndTradePokeMon'),
      onClick: onCamp,
      disabled: blocked || loading,
    },
    {
      zone: 'lab',
      title: t('common:storage.lab'),
      description: t('WorldMap.collectionsAndResearch'),
      onClick: onLab,
    },
    {
      zone: 'arcade',
      title: t('common:storage.arcade'),
      description: onArcade
        ? t('WorldMap.playYourAdventure')
        : t('WorldMap.selectAGameFirst'),
      onClick: onArcade,
      disabled: !onArcade,
    },
  ]
  const enter = (entrance: Entrance, button: HTMLButtonElement) => {
    // Arcade shows progress on the cabinet itself.
    if (entrance.zone !== 'arcade') transition?.begin(button)
    entrance.onClick?.()
  }
  const lit = (entrance: Entrance) =>
    open === entrance.zone && !entrance.disabled ? '' : undefined
  const opens = (zone: Zone) => {
    const close = () =>
      setOpen((current) => (current === zone ? null : current))
    return {
      onPointerEnter: () => setOpen(zone),
      onPointerLeave: close,
      onFocus: () => setOpen(zone),
      onBlur: close,
    }
  }

  return (
    <SitePage
      page={t('WorldMap.pkcamp')}
      gameId={gameId}
      trainerName={adventure?.save?.trainer}
      onBack={onBack}
      bodyClassName="hub-body"
    >
      <div className="site-tiles hub-map">
        {entrances.map((entrance) => (
          <button
            key={entrance.zone}
            type="button"
            className={`hub-tile hub-map-${entrance.zone}`}
            tabIndex={-1}
            aria-hidden="true"
            data-open={lit(entrance)}
            onClick={(event) => enter(entrance, event.currentTarget)}
            disabled={entrance.disabled}
            {...opens(entrance.zone)}
          >
            <HubArt zone={entrance.zone} />
            <span className="hub-tile-sign">
              <strong>{entrance.title}</strong>
              <span id={`${id}-${entrance.zone}`}>{entrance.description}</span>
            </span>
          </button>
        ))}
        <button
          type="button"
          className="hub-map-change"
          onClick={(event) => {
            transition?.begin(event.currentTarget)
            onBack()
          }}
        >
          {gameId && <CartridgeIcon gameId={gameId} />}
          {gameId ? t('WorldMap.changeGame') : t('WorldMap.chooseAGame')}
        </button>
      </div>
      <nav
        className="tool-selector hub-rail"
        aria-label={t('WorldMap.pkcampAreas')}
      >
        {entrances.map((entrance) => (
          <button
            key={entrance.zone}
            type="button"
            data-zone={entrance.zone}
            data-open={lit(entrance)}
            aria-label={entrance.title}
            aria-describedby={`${id}-${entrance.zone}`}
            onClick={(event) => enter(entrance, event.currentTarget)}
            disabled={entrance.disabled}
            {...opens(entrance.zone)}
          >
            <ZoneIcon zone={entrance.zone} />
          </button>
        ))}
      </nav>
    </SitePage>
  )
}
