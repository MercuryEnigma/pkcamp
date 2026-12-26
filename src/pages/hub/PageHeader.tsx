import { modeLabel } from './modeLabel'
import { ModeIcon, type Mode } from './ModeIcon'
import { useHeaderBubbles } from './useHeaderBubbles'
import { ZoneButton, type Zone } from './ZoneButton'
import { useTranslation } from 'react-i18next'
import type { Gen3GameId } from '../../services/saveLibrary'
import { getGameLabel } from '../pokestorage/gameDisplay'
import { CartridgeButton } from './CartridgeButton'
import { DropboxMenu } from './DropboxMenu'
import './pageHeader.css'

export function PageHeader({
  page,
  zone,
  mode,
  onOpenMap,
  gameId,
  trainerName,
  onBack,
  onChangeGame,
  onOpenSettings,
  inert,
}: {
  page: string
  zone?: Zone
  mode?: Mode
  onOpenMap?: () => void
  gameId: Gen3GameId | null
  trainerName?: string | null
  onBack: () => void
  onChangeGame: () => void
  /** Opens Lab Settings → storage, after the Dropbox badge confirmed leaving. */
  onOpenSettings: () => void
  inert?: boolean
}) {
  const bubbles = useHeaderBubbles()
  const { t } = useTranslation(['hub', 'common'] as const)

  return (
    <header className="site-page-header" inert={inert}>
      <span className="site-page-game">
        {gameId ? getGameLabel(gameId) : ''}
        {gameId && trainerName?.trim() && (
          <span className="site-page-trainer">{trainerName.trim()}</span>
        )}
      </span>
      <div className="site-page-right">
        <div className="site-page-zone">
          <h1 className="site-page-title">{page}</h1>
          <div ref={bubbles} className="site-page-actions">
            <button
              type="button"
              className="camp-dropbox-badge site-page-back"
              onClick={onBack}
              title={t('common:actions.back')}
              aria-label={t('common:actions.back')}
            >
              <svg
                aria-hidden="true"
                width="1em"
                height="1em"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path fill="none" d="M20 10a8 8 0 1 0-8 8h6m-4-4 4 4-4 4" />
              </svg>
            </button>
            {mode && (
              <button
                type="button"
                className="camp-dropbox-badge site-mode-button"
                data-mode={mode}
                onClick={onBack}
                title={modeLabel(mode)}
                aria-label={`${modeLabel(mode)} · ${t('common:actions.back')}`}
              >
                <ModeIcon mode={mode} />
              </button>
            )}
            {zone && <ZoneButton zone={zone} onOpenMap={onOpenMap ?? onBack} />}
            {gameId && (
              <CartridgeButton gameId={gameId} onChangeGame={onChangeGame} />
            )}
            <DropboxMenu onOpenSettings={onOpenSettings} />
          </div>
        </div>
      </div>
    </header>
  )
}
