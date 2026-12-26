import { i18n } from '../../services/i18n'
import type { Gen3GameId } from '../../services/saveLibrary'
import {
  esp32TradeDevice,
  gbLinkTradeDevice,
  tradeAvailability,
  type TradeSide,
} from '../../services/tradeDevice'
import { getGameLabel } from './gameDisplay'

/*
 * The places a trade's other side can come from. Camp's source select and the
 * Arcade's partner list share this list.
 */

const SAVE_IDS: readonly Gen3GameId[] = [
  'ruby',
  'sapphire',
  'emerald',
  'firered',
  'leafgreen',
]

/** Selectable sources. Selections are added once a Pokémon is picked. */
const getSourceOptions = (): readonly { label: string; side: TradeSide }[] => [
  ...SAVE_IDS.map((gameId) => ({
    label: i18n.t('trade:TradeSidePanel.backup', {
      value1: getGameLabel(gameId),
    }),
    side: { device: 'save-backup', gameId } as TradeSide,
  })),
  {
    label: i18n.t('common:storage.campSites'),
    side: { device: 'camp-site' },
  },
  {
    label: i18n.t('trade:TradeSidePanel.gameBoyAdvanceViaGbLink'),
    side: { device: 'gb-link' },
  },
  {
    label: i18n.t('trade:TradeSidePanel.switchViaEsp32'),
    side: { device: 'esp32' },
  },
]

/**
 * Sources this browser can connect, each marked whether it can trade with
 * `other`.
 */
export function tradeSources(other: TradeSide | null) {
  return getSourceOptions()
    .filter(({ side }) => {
      if (side.device === 'gb-link') return gbLinkTradeDevice.supported
      if (side.device === 'esp32') return esp32TradeDevice.supported
      return true
    })
    .map((option) => ({
      ...option,
      available: !other || tradeAvailability(option.side, other) === 'ok',
    }))
}
