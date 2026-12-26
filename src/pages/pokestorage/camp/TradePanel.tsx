import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Gen3GameId } from '../../../services/saveLibrary'
import type { PokemonNode } from '../../../services/pkhex'
import type { TradeSide } from '../../../services/tradeDevice'
import { getGameLabel } from '../gameDisplay'
import { TradeSidePanel, type TradeSidePanelProps } from '../TradeSidePanel'
import { useTradeSession } from '../useTradeSession'

/** The other side's source, for layouts that choose it outside its panel. */
export interface TradeCounterpart {
  value: TradeSide | null
  choose: (side: TradeSide | null) => void
  /** The Pokémon last picked on this side; kept after the trade completes. */
  pokemon: PokemonNode | null
}

/**
 * The trade section of Camp and the Arcade: the selected game's save on one
 * side and the counterpart (another save, a device or the Camp Sites) on the
 * other.
 */
export function TradePanel({
  children,
  gameId,
  onTraded,
  onEnd,
  sourceControl,
}: {
  children: (
    left: Omit<TradeSidePanelProps, 'name'>,
    right: ReactNode,
    footer: ReactNode,
    counterpart: TradeCounterpart
  ) => ReactNode
  gameId: Gen3GameId | null
  /** Called after a trade changed what is stored. */
  onTraded: () => void
  onEnd: () => void
  /** Replaces the other side's source select (see `TradeSidePanel`). */
  sourceControl?: TradeSidePanelProps['sourceControl']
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

  const [offered, setOffered] = useState('')
  const [requested, setRequested] = useState('')
  const [requestedPokemon, setRequestedPokemon] = useState<PokemonNode | null>(
    null
  )
  const [stopping, setStopping] = useState(false)
  const [ending, setEnding] = useState(false)
  useEffect(() => {
    if (!busy && ending) onEnd()
  }, [busy, ending, onEnd])

  const stop = () => {
    setStopping(true)
    if (lastTrade) setEnding(true)
    cancelTrade()
  }

  const left = sideProps('left')
  const right = sideProps('right')
  const locked = busy || !!lastTrade
  const chooseRight = (source: TradeSide | null) => {
    setRequested('')
    setRequestedPokemon(null)
    right.onSource(source)
  }
  return children(
    {
      ...left,
      disabled: locked,
      onSelection: (slot, name) => {
        left.onSelection(slot, name)
        setOffered(name)
      },
    },
    <TradeSidePanel
      name={t('TradePanel.otherSide')}
      {...right}
      sourceControl={sourceControl}
      onSource={chooseRight}
      onSelection={(slot, name, pokemon) => {
        right.onSelection(slot, name)
        setRequested(name)
        setRequestedPokemon(pokemon ?? null)
      }}
      disabled={locked}
    />,
    <footer className="trade-footer" aria-label={t('TradePanel.trade')}>
      <div className="trade-status">
        {!message && (
          <p>
            {gameId && (
              <strong>
                {t('TradePanel.yourSide')} · {getGameLabel(gameId)} ·{' '}
              </strong>
            )}
            {offered || t('TradeSelectionPanels.selectOnePokeMonFromTheBoxes')}
            {requested && ` ↔ ${requested}`}
            {offered && !requested && right.value?.device === 'camp-site' && (
              <> · {t('TradeSelectionPanels.selectOnePokeMonFromACampSite')}</>
            )}
          </p>
        )}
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
            <p>{t('TradePanel.onTheSwitchLeadATradeCenterGroupUpstairsIn')}</p>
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
    </footer>,
    { value: right.value, choose: chooseRight, pokemon: requestedPokemon }
  )
}
