import { useTranslation } from 'react-i18next'
import type { Gen3GameId } from '../../services/saveLibrary'
import { getGameLabel } from '../pokestorage/gameDisplay'
import './gameCartridge.css'

/** A cartridge in its version color, outlined in the surrounding text color. */
export function CartridgeIcon({ gameId }: { gameId: Gen3GameId }) {
  return (
    <svg
      className="game-cartridge-icon"
      data-version={gameId}
      viewBox="0 0 32 24"
      aria-hidden="true"
    >
      <path
        d="M2 3h28v5h-2v13H4V8H2Z"
        fill="var(--arcade-version)"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M8 18V8h16v10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  )
}

export function CartridgeButton({
  gameId,
  onChangeGame,
}: {
  gameId: Gen3GameId
  onChangeGame: () => void
}) {
  const { t } = useTranslation('hub')
  const label = `${t('WorldMap.changeGame')} (${getGameLabel(gameId)})`
  return (
    <button
      type="button"
      className="camp-dropbox-badge site-cartridge-button"
      aria-label={label}
      title={label}
      onClick={onChangeGame}
    >
      <CartridgeIcon gameId={gameId} />
    </button>
  )
}
