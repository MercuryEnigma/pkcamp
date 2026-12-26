import { ModeIcon } from '../../hub/ModeIcon'
import { useTranslation } from 'react-i18next'
import '../toolSelector.css'

export type ArcadeMode = 'adventure' | 'play' | 'trade' | 'tv'

/**
 * The Arcade's modes: choose an adventure, play it, play it on a TV, or trade
 * from its save.
 */
export function ArcadeModes({
  current,
  onAdventure,
  onPlay,
  onTrade,
  onTv,
  busy,
  tradeBlocked,
  inert,
}: {
  current: ArcadeMode
  onAdventure: () => void
  onPlay: () => void
  onTrade: () => void
  onTv: () => void
  /** No adventure is ready to play yet. Trade needs no ROM, so it stays. */
  busy: boolean
  /** Why Trade is unavailable, such as a ROM hack's read-only save. */
  tradeBlocked?: string | null
  inert?: boolean
}) {
  const { t } = useTranslation(['arcade', 'common'] as const)
  return (
    <nav
      className="tool-selector arcade-modes"
      inert={inert}
      aria-label={t('common:storage.arcade')}
    >
      <button
        type="button"
        aria-label={t('adventures.adventure')}
        aria-pressed={current === 'adventure'}
        onClick={onAdventure}
      >
        <ModeIcon mode="adventure" />
      </button>
      <button
        type="button"
        aria-label={t('adventures.play')}
        aria-pressed={current === 'play'}
        disabled={busy}
        onClick={onPlay}
      >
        <ModeIcon mode="play" />
      </button>
      <button
        type="button"
        aria-label={t('tvMode.title')}
        aria-pressed={current === 'tv'}
        disabled={busy}
        onClick={onTv}
      >
        <ModeIcon mode="tv" />
      </button>
      <button
        type="button"
        aria-label={t('trade.title')}
        aria-pressed={current === 'trade'}
        disabled={current !== 'trade' && !!tradeBlocked}
        title={tradeBlocked ?? undefined}
        onClick={onTrade}
      >
        <ModeIcon mode="trade" />
      </button>
    </nav>
  )
}
