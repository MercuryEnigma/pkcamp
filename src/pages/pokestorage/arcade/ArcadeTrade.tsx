import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { PokemonNode } from '../../../services/pkhex'
import type { Gen3GameId } from '../../../services/saveLibrary'
import { tradeSideKey, type TradeSide } from '../../../services/tradeDevice'
import { PkHexProvider } from '../../context/PkHexProvider'
import { useAdventureSelection } from '../../context/useAdventureSelection'
import { ModeIcon } from '../../hub/ModeIcon'
import { Panel } from '../../hub/Panel'
import { SitePage } from '../../hub/SitePage'
import { routeHref, type ArcadeRoute } from '../../routing'
import { TradePanel } from '../camp/TradePanel'
import { getGameLabel } from '../gameDisplay'
import {
  NavigationActionsProvider,
  NavigationGuardProvider,
  useNavigationGuards,
  type LeaveGuard,
} from '../navigationGuard'
import { PokemonSlotIcon } from '../PokemonSlotIcon'
import { SaveSelectionPanel } from '../TradeSelectionPanels'
import { tradeSources } from '../tradeSources'
import {
  storageErrorMessage,
  useSavedTheme,
  useSpriteResolver,
  useStorageProvider,
} from '../useStorage'
import { ArcadeCabinet } from './ArcadeCabinet'
import { ArcadeModes } from './ArcadeModes'
import { marqueeTitle, romTitle } from './arcadeTitle'
import '../camp/campPage.css'
import './adventures.css'
import './arcadeMenu.css'
import './arcadeTrade.css'

type Step = 'offer' | 'partner' | 'trade'

/**
 * Arcade Trade: Camp's trade, staged one step at a time on the cabinet's
 * screen, laid out like a PC box: the box (or partner list) fills the glass and
 * a side panel shows the Pokémon on each side and the next action. The player
 * offers a Pokémon from the active adventure, chooses a partner, then trades. It runs on the unisolated Arcade page, never beside a
 * running game, because a trade writes the stored save directly.
 */
export function ArcadeTrade({ route }: { route: ArcadeRoute }) {
  const guards = useNavigationGuards()
  // Arcade pages leave by full navigation; once the player confirmed, the
  // browser's own prompt would ask a second time.
  const leaving = useRef(false)
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current || !guards.hasGuards()) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [guards])
  const confirmLeave: LeaveGuard = () => {
    if (!guards.confirmLeave()) return false
    leaving.current = true
    return true
  }
  return (
    <NavigationGuardProvider value={guards.register}>
      <NavigationActionsProvider value={guards.confirmLeave}>
        <PkHexProvider>
          <TradeScreen gameId={route.gameId} confirmLeave={confirmLeave} />
        </PkHexProvider>
      </NavigationActionsProvider>
    </NavigationGuardProvider>
  )
}

function TradeScreen({
  gameId,
  confirmLeave,
}: {
  gameId: Gen3GameId
  confirmLeave: LeaveGuard
}) {
  const { t } = useTranslation([
    'arcade',
    'trade',
    'common',
    'pokemon-details',
  ] as const)
  const { provider, ready } = useStorageProvider()
  const resolver = useSpriteResolver()
  useSavedTheme()
  const selection = ready ? provider.adventures?.selection(gameId) : undefined
  const { listing, active, refreshing, error } =
    useAdventureSelection(selection)
  const game = getGameLabel(gameId)
  const gameTitle = t('ArcadePlayer.pokeMon', { value1: game })
  const hack = active?.source.kind === 'hack'
  const activeUrl =
    listing && !refreshing && !error
      ? routeHref('arcade', { gameId, run: listing.activeId })
      : null

  // A finished trade starts a fresh session, so both sides reload from storage.
  const [session, setSession] = useState(0)
  const [step, setStep] = useState<Step>('offer')
  const [box, setBox] = useState(0)
  const [offer, setOffer] = useState<PokemonNode | null>(null)

  const go = (href: string, replace = false) => {
    if (!confirmLeave()) return
    if (replace) window.location.replace(href)
    else window.location.assign(href)
  }
  /** `locked`: a trade is running or finished, so its steps stay put. */
  const back = (locked: boolean) => {
    if (!locked && step === 'trade') setStep('partner')
    else if (!locked && step === 'partner') setStep('offer')
    else go(activeUrl ?? routeHref('hub', { gameId }))
  }

  // Each step's main area takes focus as it opens; the partner list focuses
  // its first choice.
  const stepRefs = useRef<Record<Step, HTMLDivElement | null>>({
    offer: null,
    partner: null,
    trade: null,
  })
  const opened = useRef(false)
  useEffect(() => {
    if (!opened.current) {
      opened.current = true
      return
    }
    const view = stepRefs.current[step]
    const target =
      step === 'partner'
        ? view?.querySelector<HTMLElement>('.arcade-menu-item:enabled')
        : view?.querySelector<HTMLElement>('.arcade-trade-main')
    target?.focus()
  }, [step])
  const stepProps = (name: Step) => ({
    ref: (node: HTMLDivElement | null) => {
      stepRefs.current[name] = node
    },
    className: 'arcade-trade-step',
    hidden: step !== name,
  })

  const rail = (
    <ol className="arcade-trade-rail" aria-hidden="true">
      <li data-state={step === 'offer' ? 'current' : 'done'}>
        <span>1</span>
        {t('trade.offerStep')}
      </li>
      <li data-state={step === 'offer' ? 'next' : 'current'}>
        <span>2</span>
        {t('trade.title')}
      </li>
    </ol>
  )

  /** One side of the trade: its Pokémon, or what to do to choose one. */
  const card = (
    label: string,
    pokemon: PokemonNode | null,
    hint: string,
    change?: { title: string; disabled: boolean; onClick: () => void }
  ) => (
    <div className="arcade-trade-card" data-empty={!pokemon || undefined}>
      <span className="arcade-trade-card-label">{label}</span>
      {change && (
        <button
          type="button"
          className="arcade-trade-card-change"
          title={change.title}
          disabled={change.disabled}
          onClick={change.onClick}
        >
          {t('trade.change')}
        </button>
      )}
      <span className="arcade-trade-card-sprite">
        {pokemon ? (
          <PokemonSlotIcon slot={pokemon} resolver={resolver} size="100%" />
        ) : (
          <span className="camp-slot camp-slot--empty" />
        )}
      </span>
      <strong>
        {pokemon ? pokemon.nickname || `#${pokemon.species}` : hint}
      </strong>
      {pokemon && (
        <span className="arcade-trade-card-meta">
          {pokemon.isEgg
            ? t('common:pokemon.egg')
            : t('pokemon-details:PokemonSlotIcon.lv', { level: pokemon.level })}
        </span>
      )}
    </div>
  )
  const offerCard = (disabled: boolean, changeable: boolean) =>
    card(
      t('trade.offering'),
      offer,
      t('trade:TradeSelectionPanels.selectOnePokeMonFromTheBoxes'),
      changeable
        ? {
            title: t('trade.changeOffer'),
            disabled,
            onClick: () => setStep('offer'),
          }
        : undefined
    )

  /** The partner's name, standing in for Camp's select in the grid title. */
  const partnerName = (side: TradeSide | null, title?: string) => {
    if (!side) return ''
    if (title && side.device === 'save-backup')
      return `${getGameLabel(side.gameId)} · ${title}`
    if (title) return title
    const key = tradeSideKey(side)
    return (
      tradeSources(null).find((option) => tradeSideKey(option.side) === key)
        ?.label ?? ''
    )
  }
  const receiveHint = (side: TradeSide | null) =>
    side?.device === 'camp-site'
      ? t('trade:TradeSelectionPanels.selectOnePokeMonFromACampSite')
      : side?.device === 'save-backup'
        ? t('trade:TradeSelectionPanels.selectOnePokeMonFromTheBoxes')
        : t('trade.chosenOnConsole')

  /**
   * The page around the screen. Once a trade can start, it renders inside
   * `TradePanel`, so Back and the Trade button read its lock directly.
   */
  const page = (body: ReactNode, locked = false) => (
    <SitePage
      zone="arcade"
      mode="trade"
      onOpenMap={() => go(routeHref('hub', { gameId }))}
      page={t('common:storage.arcade')}
      gameId={gameId}
      trainerName={active?.save?.trainer}
      bodyClassName="adventure-body"
      onBack={() => back(locked)}
    >
      <ArcadeCabinet
        marquee={marqueeTitle(
          romTitle(active, gameTitle),
          active?.save?.trainer
        )}
      >
        <Panel label={t('trade.title')} className="arcade-trade">
          <div className="arcade-trade-layout">
            {rail}
            {body}
          </div>
        </Panel>
      </ArcadeCabinet>
      <ArcadeModes
        current="trade"
        busy={!activeUrl}
        tradeBlocked={hack ? t('trade.hackBlocked') : null}
        onAdventure={() =>
          go(routeHref('arcade', { gameId, mode: 'adventure' }))
        }
        onPlay={() => {
          if (activeUrl) go(activeUrl, true)
        }}
        onTv={() => {
          if (listing && activeUrl)
            go(
              routeHref('arcade', {
                gameId,
                mode: 'tv',
                run: listing.activeId,
              }),
              true
            )
        }}
        onTrade={() => {
          if (!locked) setStep('offer')
        }}
      />
    </SitePage>
  )

  if (error) return page(<p role="alert">{storageErrorMessage(error)}</p>)
  if (!listing) return page(<p role="status">{t('adventures.loading')}</p>)
  if (hack) return page(<p role="status">{t('trade.hackBlocked')}</p>)
  if (!active?.save) return page(<p>{t('trade.noSave')}</p>)
  return (
    <TradePanel
      key={session}
      gameId={gameId}
      onTraded={() => {}}
      onEnd={() => {
        setOffer(null)
        setStep('offer')
        setSession((value) => value + 1)
      }}
      sourceControl={(title, side) => (
        <span>{partnerName(side.value, title)}</span>
      )}
    >
      {(left, right, footer, counterpart) => {
        const offered =
          left.value?.device === 'save-backup' && !!left.value.slot
        return page(
          <>
            <div {...stepProps('offer')}>
              <h2 className="arcade-trade-title">{t('trade.offerTitle')}</h2>
              <div className="arcade-trade-main" tabIndex={-1}>
                <div className="trade-panel arcade-trade-grid">
                  <SaveSelectionPanel
                    gameId={gameId}
                    initialBox={box}
                    onBoxChange={setBox}
                    reload={left.reload}
                    renderSource={(title) => title ?? null}
                    disabled={left.disabled}
                    onSelect={(slot, name, pokemon) => {
                      left.onSelection(slot, name)
                      setOffer(pokemon)
                    }}
                  />
                </div>
              </div>
              <div className="arcade-trade-side">
                {offerCard(left.disabled, false)}
                <footer className="trade-footer">
                  <div className="trade-actions">
                    <button
                      type="button"
                      className="camp-upload-btn camp-upload-btn--primary"
                      disabled={!offered}
                      onClick={() =>
                        setStep(counterpart.value ? 'trade' : 'partner')
                      }
                    >
                      {t('trade.next')}
                    </button>
                  </div>
                </footer>
              </div>
            </div>

            <div {...stepProps('partner')}>
              <div className="arcade-trade-main" tabIndex={-1}>
                <h2 className="arcade-trade-label">
                  {t('trade.partnerTitle')}
                </h2>
                <div className="arcade-menu-list arcade-trade-partners">
                  {tradeSources(left.value).map(
                    ({ label, side, available }) => {
                      const key = tradeSideKey(side)
                      const chosen =
                        !!counterpart.value &&
                        tradeSideKey(counterpart.value) === key
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`arcade-menu-item arcade-menu-item--next${chosen ? ' arcade-menu-item--primary' : ''}`}
                          aria-current={chosen || undefined}
                          disabled={!available || left.disabled}
                          onClick={() => {
                            if (!chosen) counterpart.choose(side)
                            setStep('trade')
                          }}
                        >
                          {label}
                        </button>
                      )
                    }
                  )}
                </div>
              </div>
              <div className="arcade-trade-side">
                {offerCard(left.disabled, true)}
              </div>
            </div>

            <div {...stepProps('trade')}>
              <div className="arcade-trade-main" tabIndex={-1}>
                <div className="arcade-trade-grid">{right}</div>
              </div>
              <div className="arcade-trade-side">
                {offerCard(left.disabled, true)}
                <span className="arcade-trade-swap" aria-hidden="true">
                  <ModeIcon mode="trade" />
                </span>
                {card(
                  t('trade.receiving'),
                  counterpart.pokemon,
                  receiveHint(counterpart.value),
                  {
                    title: t('trade.changePartner'),
                    disabled: left.disabled,
                    onClick: () => setStep('partner'),
                  }
                )}
                {footer}
              </div>
            </div>
          </>,
          left.disabled
        )
      }}
    </TradePanel>
  )
}
