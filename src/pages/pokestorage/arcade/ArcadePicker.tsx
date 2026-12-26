import { ArcadeCabinet, type CartridgeLoad } from './ArcadeCabinet'
import { marqueeTitle, romTitle } from './arcadeTitle'
import { ArcadeModes } from './ArcadeModes'
import { CabinetPage } from './CabinetPage'
import {
  ArcadeControlsSettings,
  ArcadeSkinSettings,
} from '../lab/ArcadeSettings'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { assertArcadeRomMatchesGame } from '../../../services/emulator/gbaRom'
import { importHackRom } from '../../../services/hackdex/hackdex'
import { useAdventureSelection } from '../../context/useAdventureSelection'
import { Dialog } from '../../hub/Dialog'
import { Panel } from '../../hub/Panel'
import { SiteCard } from '../../hub/SiteCard'
import { SitePage } from '../../hub/SitePage'
import { routeHref, type ArcadeRoute } from '../../routing'
import { getGameLabel } from '../gameDisplay'
import {
  storageErrorMessage,
  useSavedTheme,
  useStorageProvider,
} from '../useStorage'
import { mostRecentlyPlayed, resolveTrainer } from './adventureRouting'
import { AdventureList } from '../AdventureList'
import './adventures.css'

type Step = 'list' | 'new' | 'stock' | 'hacks'
export function ArcadePicker({ route }: { route: ArcadeRoute }) {
  const { t } = useTranslation(['arcade', 'common'])
  const { gameId } = route
  const { provider, ready } = useStorageProvider()
  const store = provider.adventures
  useSavedTheme()
  const selection = ready ? store?.selection(gameId) : undefined
  const {
    listing,
    active,
    refreshing,
    error: loadError,
  } = useAdventureSelection(selection)
  const [hasRom, setHasRom] = useState(false)
  const [step, setStep] = useState<Step>(route.hack ? 'hacks' : 'list')
  const notice =
    listing &&
    route.trainer &&
    !route.hack &&
    !resolveTrainer(listing.adventures, route.trainer)
      ? t('adventures.trainerNotFound')
      : null
  const [actionError, setError] = useState<string | null>(null)
  const error =
    actionError ?? (loadError ? storageErrorMessage(loadError) : null)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const task = useRef<AbortController | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const processed = useRef(false)
  const pickerUrl = routeHref('arcade', { gameId, mode: 'adventure' })
  const autoPlay = !route.mode && !route.hack && !route.trainer && !loadError
  const activeUrl =
    listing && !refreshing && !loadError
      ? routeHref('arcade', { gameId, run: listing.activeId })
      : null

  // Resolve the provider's current selection before entering the isolated player.
  useEffect(() => {
    if (!autoPlay || !activeUrl || processed.current) return
    processed.current = true
    window.location.replace(activeUrl)
  }, [autoPlay, activeUrl])
  const [load, setLoad] = useState<CartridgeLoad | null>(null)
  const [loadTitle, setLoadTitle] = useState<string | null>(null)
  /** The page the cabinet's base has open on the screen, if any. */
  const [cabinetPage, setCabinetPage] = useState<'controls' | 'skins' | null>(
    null
  )
  // A page restored from the back/forward cache drops the finished load.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      setLoad(null)
      setLoadTitle(null)
    }
    window.addEventListener('pageshow', restored)
    return () => window.removeEventListener('pageshow', restored)
  }, [])
  /**
   * Opens an adventure in the player. One the player chose is first loaded
   * into the cabinet: its cartridge goes in and the marquee takes its title
   * while the selection saves.
   */
  const launch = useCallback(
    async (id: string, signal: AbortSignal, chosen?: { title: string }) => {
      if (!selection) return
      signal.throwIfAborted()
      const animate =
        chosen && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      let lightTimer: number | undefined
      let finishTimer: number | undefined
      const loaded = animate
        ? new Promise<void>((resolve) => {
            setStep('list')
            setLoad({ gameId, phase: 'insert' })
            lightTimer = window.setTimeout(() => {
              if (signal.aborted) return
              setLoadTitle(chosen.title)
              setLoad({ gameId, phase: 'lit' })
            }, 550)
            finishTimer = window.setTimeout(resolve, 1100)
          })
        : null
      try {
        await selection.select(id)
        await loaded
        signal.throwIfAborted()
      } catch (cause) {
        setLoad(null)
        setLoadTitle(null)
        throw cause
      } finally {
        window.clearTimeout(lightTimer)
        window.clearTimeout(finishTimer)
      }
      window.location.replace(routeHref('arcade', { gameId, run: id }))
    },
    [gameId, selection]
  )
  const game = getGameLabel(gameId)
  const gameTitle = t('ArcadePlayer.pokeMon', { value1: game })

  useEffect(() => {
    if (!ready || !store || autoPlay) return
    let live = true
    provider
      .hasRom(gameId)
      .then((rom) => {
        if (live) setHasRom(rom)
      })
      .catch((cause) => {
        if (live) setError(storageErrorMessage(cause))
      })
    return () => {
      live = false
    }
  }, [provider, gameId, ready, store, retry, autoPlay])

  useEffect(() => {
    if (!listing) return
    if (processed.current || (!route.trainer && !route.hack)) return
    processed.current = true
    const saved = listing.adventures.filter((row) => row.save)
    const scope = route.hack
      ? saved.filter(
          ({ source }) => source.kind === 'hack' && source.slug === route.hack
        )
      : saved
    const trainer = route.trainer && resolveTrainer(scope, route.trainer)
    if (trainer) {
      perform((signal) => launch(trainer.id, signal))
      return
    }
    if (route.trainer) {
      window.history.replaceState(
        null,
        '',
        routeHref('arcade', { gameId, hack: route.hack })
      )
    }
    const existing = route.hack && mostRecentlyPlayed(scope)[0]
    if (existing) perform((signal) => launch(existing.id, signal))
  }, [listing, gameId, launch, route.hack, route.trainer, t])

  useEffect(() => () => task.current?.abort(), [provider])

  function perform(action: (signal: AbortSignal) => Promise<void>) {
    if (task.current) return
    const controller = new AbortController()
    task.current = controller
    setBusy(true)
    setError(null)
    void action(controller.signal)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(storageErrorMessage(cause))
      })
      .finally(() => {
        if (task.current === controller) {
          setBusy(false)
          task.current = null
        }
      })
  }

  function createStock(file?: File) {
    if (!store) return
    setStep('stock')
    perform(async (signal) => {
      const rom = file
        ? { bytes: new Uint8Array(await file.arrayBuffer()), extension: 'gba' }
        : await provider.getRom(gameId)
      if (!rom) {
        setHasRom(false)
        return
      }
      assertArcadeRomMatchesGame(gameId, rom.bytes)
      const romHash = await store.putRom(rom)
      if (file && !hasRom) await provider.putRom(gameId, rom)
      signal.throwIfAborted()
      await launch(
        store.begin(gameId, '', { kind: 'stock', romHash }),
        signal,
        { title: gameTitle }
      )
    })
  }

  function onFile(file?: File) {
    if (!file || !store) return
    if (file.size > 32 * 1024 * 1024 || !/\.gba$/i.test(file.name)) {
      setError(t('adventures.invalidRom'))
      return
    }
    if (step === 'stock') {
      createStock(file)
      return
    }
    perform(async (signal) => {
      const source = await importHackRom(file)
      signal.throwIfAborted()
      const existing = hacks.find(
        (row) =>
          row.source.kind === 'hack' &&
          row.source.outputHash === source.outputHash
      )
      await launch(
        existing?.id ?? store.begin(gameId, source.title, source),
        signal,
        {
          title: marqueeTitle(
            romTitle(
              existing ?? { source, name: source.title ?? '' },
              gameTitle
            ),
            existing?.save?.trainer
          ),
        }
      )
    })
  }

  function backToList() {
    task.current?.abort()
    processed.current = true
    setStep('list')
    setError(null)
    if (route.hack || route.trainer)
      window.history.replaceState(null, '', pickerUrl)
  }

  if (autoPlay) return <p role="status">{t('adventures.loading')}</p>

  const rows = (listing?.adventures ?? []).filter((row) => row.save)
  const hacks = mostRecentlyPlayed(
    rows.filter((row) => row.source.kind === 'hack')
  )
  const title =
    step === 'stock'
      ? t('adventures.stock', { game })
      : step === 'hacks'
        ? t('adventures.hack')
        : t('adventures.new')

  return (
    <SitePage
      zone="arcade"
      mode="adventure"
      onOpenMap={() => window.location.assign(routeHref('hub', { gameId }))}
      page={t('common:storage.arcade')}
      gameId={gameId}
      trainerName={active?.save?.trainer}
      bodyClassName="adventure-body"
      onBack={() =>
        step !== 'list'
          ? backToList()
          : window.location.assign(activeUrl ?? routeHref('hub', { gameId }))
      }
    >
      <ArcadeCabinet
        marquee={
          loadTitle ??
          marqueeTitle(romTitle(active, gameTitle), active?.save?.trainer)
        }
        load={load}
        start={(['controls', 'skins'] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={cabinetPage === id}
            disabled={busy || load !== null}
            onClick={() => setCabinetPage(cabinetPage === id ? null : id)}
          >
            {t(id === 'controls' ? 'ArcadeMenu.controls' : 'ArcadeMenu.skins')}
          </button>
        ))}
      >
        <Panel label={t('adventures.choose')} className="adventure-panel">
          <div className="adventure-heading">
            <h2>{t('adventures.choose')}</h2>
            <button
              type="button"
              className="camp-upload-btn camp-upload-btn--primary"
              disabled={!listing || busy}
              onClick={() => {
                setError(null)
                setStep('new')
              }}
            >
              {t('adventures.new')}
            </button>
          </div>
          {notice && <p role="status">{notice}</p>}
          {step === 'list' && error && (
            <>
              <p role="alert">{error}</p>
              {!listing && (
                <button
                  type="button"
                  className="camp-upload-btn adventure-retry"
                  onClick={() => {
                    setError(null)
                    void selection?.refresh()
                    setRetry((value) => value + 1)
                  }}
                >
                  {t('common:actions.retry')}
                </button>
              )}
            </>
          )}
          {!listing && !error && <p role="status">{t('adventures.loading')}</p>}
          {listing && !rows.length && <p>{t('adventures.empty')}</p>}
          {listing && (
            <AdventureList
              rows={rows}
              activeId={listing.activeId}
              game={game}
              actions={(row, active) => (
                <button
                  type="button"
                  className={
                    active
                      ? 'camp-upload-btn camp-upload-btn--primary'
                      : 'camp-upload-btn'
                  }
                  disabled={busy}
                  onClick={() =>
                    perform((signal) =>
                      launch(row.id, signal, {
                        title: marqueeTitle(
                          romTitle(row, gameTitle),
                          row.save?.trainer
                        ),
                      })
                    )
                  }
                >
                  {t(row.save ? 'adventures.resume' : 'adventures.play')}
                </button>
              )}
            />
          )}
          {listing?.legacyRecovery && (
            <button
              type="button"
              className="camp-upload-btn"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await store?.recoverLegacy(gameId, t('adventures.recovered'))
                })
              }
            >
              {t('adventures.recover')}
            </button>
          )}
        </Panel>
        <Dialog
          inline
          title={title}
          open={step !== 'list'}
          onClose={backToList}
          closeDisabled={busy}
          className="adventure-dialog"
          actions={
            <>
              {step !== 'new' && !busy && (
                <button
                  type="button"
                  className="camp-upload-btn"
                  onClick={() => {
                    setError(null)
                    setStep('new')
                  }}
                >
                  {t('common:actions.back')}
                </button>
              )}
              <button
                type="button"
                className="camp-upload-btn"
                onClick={busy ? () => task.current?.abort() : backToList}
              >
                {t('common:actions.cancel')}
              </button>
            </>
          }
        >
          <input
            ref={fileInput}
            type="file"
            accept=".gba"
            hidden
            onChange={(event) => {
              onFile(event.currentTarget.files?.[0])
              event.currentTarget.value = ''
            }}
          />
          {step === 'new' && (
            <div className="adventure-choices">
              <SiteCard
                title={t('adventures.stock', { game })}
                description={t('adventures.stockDetail')}
                onClick={() => {
                  if (hasRom) createStock()
                  else setStep('stock')
                }}
              />
              <SiteCard
                title={t('adventures.hack')}
                description={t('adventures.hackDetail')}
                onClick={() => setStep('hacks')}
              />
            </div>
          )}
          {step === 'stock' && (
            <>
              {!hasRom && <p>{t('adventures.addGameHelp', { game })}</p>}
              {!busy && (
                <button
                  type="button"
                  className="camp-upload-btn camp-upload-btn--primary"
                  onClick={() =>
                    hasRom ? createStock() : fileInput.current?.click()
                  }
                >
                  {t(
                    hasRom ? 'adventures.start' : 'common:actions.chooseGameRom'
                  )}
                </button>
              )}
              {busy && <p role="status">{t('adventures.openingGame')}</p>}
            </>
          )}
          {step === 'hacks' && (
            <>
              <div className="adventure-actions">
                <a
                  className="camp-upload-btn"
                  href="https://hackdex.app/"
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('adventures.openHackdex')}
                </a>
                <button
                  type="button"
                  className="camp-upload-btn camp-upload-btn--primary"
                  disabled={!listing || busy}
                  onClick={() => fileInput.current?.click()}
                >
                  {t('adventures.loadHack')}
                </button>
              </div>
              {busy && <p role="status">{t('adventures.openingGame')}</p>}
              <h3>{t('adventures.previousHacks')}</h3>
              {!listing ? (
                <p role="status">{t('adventures.loading')}</p>
              ) : hacks.length === 0 ? (
                <p>{t('adventures.noUploads')}</p>
              ) : (
                <ul className="adventure-hacks">
                  {hacks.map((row) => (
                    <li className="adventure-row" key={row.id}>
                      <span>
                        {row.source.kind === 'hack' &&
                          (row.source.title || row.name || row.source.slug)}
                      </span>
                      <button
                        type="button"
                        className="camp-upload-btn"
                        disabled={busy}
                        onClick={() =>
                          perform((signal) => launch(row.id, signal))
                        }
                      >
                        {t(row.save ? 'adventures.resume' : 'adventures.play')}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {step !== 'list' && error && <p role="alert">{error}</p>}
        </Dialog>
        {cabinetPage && (
          <CabinetPage
            key={cabinetPage}
            title={t(
              cabinetPage === 'controls'
                ? 'ArcadeMenu.controls'
                : 'ArcadeMenu.skins'
            )}
            onClose={() => setCabinetPage(null)}
          >
            {cabinetPage === 'controls' ? (
              <ArcadeControlsSettings />
            ) : (
              <ArcadeSkinSettings />
            )}
          </CabinetPage>
        )}
      </ArcadeCabinet>
      <ArcadeModes
        current="adventure"
        busy={!activeUrl || busy}
        onAdventure={backToList}
        onPlay={() => {
          if (activeUrl) window.location.replace(activeUrl)
        }}
        onTv={() => {
          if (listing && activeUrl)
            window.location.replace(
              routeHref('arcade', { gameId, mode: 'tv', run: listing.activeId })
            )
        }}
        tradeBlocked={
          active?.source.kind === 'hack' ? t('trade.hackBlocked') : null
        }
        onTrade={() =>
          window.location.assign(routeHref('arcade', { gameId, mode: 'trade' }))
        }
      />
    </SitePage>
  )
}
