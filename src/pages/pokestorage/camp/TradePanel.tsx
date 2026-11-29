import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Gen3GameId } from '../../../services/saveLibrary'
import {
  esp32TradeDevice,
  gbLinkTradeDevice,
} from '../../../services/tradeDevice'
import { Panel } from '../../hub/Panel'
import { TradeSidePanel } from '../TradeSidePanel'
import type { SideName } from '../tradeRules'
import { useTradeSession } from '../useTradeSession'

/**
 * The trade section of Camp: the selected game's save on one side and the
 * counterpart (another save, a device or the Camp Sites) on the other.
 */
export function TradePanel({
  gameId,
  onTraded,
  onEnd,
}: {
  gameId: Gen3GameId | null
  /** Called after a trade changed what is stored. */
  onTraded: () => void
  onEnd: () => void
}) {
  const { t } = useTranslation(['trade', 'common'] as const)

  const {
    viaSwitch,
    gbaSide,
    writesStorage,
    ready,
    busy,
    message,
    lastTrade,
    offline,
    startTrade,
    cancelTrade,
    sideProps,
  } = useTradeSession({ initialGameId: gameId ?? undefined, onTraded })

  const [stopping, setStopping] = useState(false)
  const [ending, setEnding] = useState(false)
  const [focusedSide, setFocusedSide] = useState<SideName>('left')
  const [selectedNames, setSelectedNames] = useState<
    Partial<Record<SideName, string>>
  >({})
  useEffect(() => {
    if (!busy && ending) onEnd()
  }, [busy, ending, onEnd])

  const stop = () => {
    setStopping(true)
    if (lastTrade) setEnding(true)
    cancelTrade()
  }

  const sides = [
    { id: 'left', name: t('TradePanel.yourSide'), props: sideProps('left') },
    { id: 'right', name: t('TradePanel.otherSide'), props: sideProps('right') },
  ] as const

  const sideSummary = ({ id, props: { value } }: (typeof sides)[number]) => {
    if (!value) return t('TradeSidePanel.chooseASource')
    if (value.device === 'gb-link' || value.device === 'esp32') {
      const device =
        value.device === 'gb-link' ? gbLinkTradeDevice : esp32TradeDevice
      if (device.state === 'trading') return t('TradeSidePanel.trading')
      return device.state === 'connected'
        ? t('TradeSidePanel.connected')
        : t('TradeSidePanel.notConnected')
    }
    return (
      (value.slot && selectedNames[id]) || t('TradePanel.noPokemonSelected')
    )
  }

  return (
    <Panel label={t('TradePanel.trade')} className="trade-panel">
      <div
        className="trade-side-switch"
        role="group"
        aria-label={t('TradePanel.tradeSide')}
      >
        {sides.map((side) => (
          <button
            key={side.id}
            type="button"
            aria-pressed={focusedSide === side.id}
            onClick={() => setFocusedSide(side.id)}
          >
            <strong>{side.name}</strong>
            <span>{sideSummary(side)}</span>
          </button>
        ))}
      </div>
      <div className="trade-sides">
        {sides.map(({ id, name, props }) => (
          <TradeSidePanel
            key={id}
            name={name}
            focused={focusedSide === id}
            {...props}
            onSelection={(slot, pokemonName) => {
              if (busy) return
              props.onSelection(slot, pokemonName)
              setSelectedNames((current) => ({ ...current, [id]: pokemonName }))
            }}
          />
        ))}
      </div>

      <footer className="trade-footer">
        <div className="trade-status">
          {message && <p aria-live="polite">{message}</p>}
          {offline && writesStorage && (
            <p>
              {t(
                'TradePanel.dropboxIsUnreachableTradesThatChangePkcampStorageArePaused'
              )}
            </p>
          )}
          {viaSwitch && (
            <div>
              <p>
                {t('TradePanel.onTheSwitchLeadATradeCenterGroupUpstairsIn')}
              </p>
              <p>
                {gbaSide?.device === 'gb-link' && gbaSide.gbaGame === 'wireless'
                  ? t('TradePanel.onTheGbaJoinTheGroup')
                  : gbaSide?.device === 'gb-link' && gbaSide.gbaGame === 'cable'
                    ? t('TradePanel.onTheGbaTalkToTheMiddleCounterUpstairsIn')
                    : t('TradePanel.chooseTheGameOnTheGba')}
              </p>
              <p>
                {t('TradePanel.bothPlayersChooseTheirPokeMonOnTheirOwnConsole')}
              </p>
            </div>
          )}
        </div>

        <div className="trade-actions">
          <button
            type="button"
            className="camp-upload-btn camp-upload-btn--primary"
            disabled={(stopping && busy) || (!busy && !lastTrade && !ready)}
            onClick={() => {
              if (busy) stop()
              else if (lastTrade) onEnd()
              else {
                setStopping(false)
                void startTrade()
              }
            }}
          >
            {stopping && busy
              ? t('TradePanel.stopping')
              : lastTrade
                ? t('TradePanel.endTrade')
                : viaSwitch
                  ? busy
                    ? t('TradePanel.stopLink')
                    : t('TradePanel.startLink')
                  : busy
                    ? t('TradePanel.cancelTrade')
                    : t('TradePanel.startTrade')}
          </button>
        </div>
      </footer>
    </Panel>
  )
}
