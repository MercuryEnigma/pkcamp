import { useAppNavigation } from '../../context/appNavigation'
import { useBubbleTransition } from '../../hub/useBubbleTransition'
import { LoadingScreen } from '../../hub/LoadingScreen'
import { ArcadeLoading } from './ArcadeLoading'
import { ArcadeCabinet } from './ArcadeCabinet'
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
import { storageErrorMessage, useStorageProvider } from '../useStorage'
import { mostRecentlyPlayed, resolveTrainer } from './adventureRouting'
import { AdventureList } from '../AdventureList'
import './adventures.css'

type Step = 'list' | 'new' | 'stock' | 'hacks'
export function ArcadePicker({ route }: { route: ArcadeRoute }) {
  const { t } = useTranslation(['arcade', 'common'])
  const { gameId } = route
  const { provider, ready } = useStorageProvider()
  const store = provider.adventures
  const transition = useBubbleTransition()
  const { navigate } = useAppNavigation()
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
  const fileChoice = useRef<HTMLButtonElement | null>(null)
  const chooseFile = (button: HTMLButtonElement) => {
    fileChoice.current = button
    fileInput.current?.click()
  }
  const processed = useRef(false)
  const pickerUrl = routeHref('arcade', { gameId, mode: 'adventure' })
  const autoPlay = !route.mode && !route.hack && !route.trainer && !loadError
  const activeUrl =
    listing && !refreshing && !loadError
      ? routeHref('arcade', { gameId, run: listing.activeId })
      : null

  // Resolve the provider's current selection before entering the player.
  useEffect(() => {
    if (!autoPlay || !activeUrl || processed.current) return
    processed.current = true
    navigate(activeUrl, { replace: true })
  }, [autoPlay, activeUrl, navigate])
  /** The page the cabinet's base has open on the screen, if any. */
  const [cabinetPage, setCabinetPage] = useState<'controls' | 'skins' | null>(
    null
  )
  // Keep the transition tied to the storage write. A fast selection should
  // never wait on a timer, and a slow one should always show progress.
  const launch = useCallback(
    async (id: string, signal: AbortSignal) => {
      if (!selection) return
      signal.throwIfAborted()
      setStep('list')
      await selection.select(id)
      signal.throwIfAborted()
      navigate(routeHref('arcade', { gameId, run: id }), { replace: true })
    },
    [gameId, selection, navigate]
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

  const perform = useCallback(
    (action: (signal: AbortSignal) => Promise<void>) => {
      if (task.current) return
      const controller = new AbortController()
      task.current = controller
      setBusy(true)
      setError(null)
      void action(controller.signal)
        .catch((cause) => {
          if (!controller.signal.aborted) {
            transition?.finish()
            setError(storageErrorMessage(cause))
          }
        })
        .finally(() => {
          if (task.current === controller) {
            setBusy(false)
            task.current = null
          }
        })
    },
    [transition]
  )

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
      navigate(
        routeHref('arcade', { gameId, mode: 'adventure', hack: route.hack }),
        { replace: true }
      )
    }
    const existing = route.hack && mostRecentlyPlayed(scope)[0]
    if (existing) perform((signal) => launch(existing.id, signal))
  }, [listing, gameId, launch, route.hack, route.trainer, perform, navigate])

  useEffect(() => () => task.current?.abort(), [provider])

  function createStock(file?: File) {
    if (!store) return
    setStep('stock')
    perform(async (signal) => {
      const rom = file
        ? { bytes: new Uint8Array(await file.arrayBuffer()), extension: 'gba' }
        : await provider.getRom(gameId)
      if (!rom) {
        transition?.finish()
        setHasRom(false)
        return
      }
      assertArcadeRomMatchesGame(gameId, rom.bytes)
      const romHash = await store.putRom(rom)
      if (file && !hasRom) await provider.putRom(gameId, rom)
      signal.throwIfAborted()
      await launch(store.begin(gameId, '', { kind: 'stock', romHash }), signal)
    })
  }

  function onFile(file?: File) {
    if (!file || !store) return
    if (file.size > 32 * 1024 * 1024 || !/\.gba$/i.test(file.name)) {
      setError(t('adventures.invalidRom'))
      return
    }
    if (fileChoice.current) transition?.begin(fileChoice.current)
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
        signal
      )
    })
  }

  function backToList() {
    transition?.finish()
    task.current?.abort()
    processed.current = true
    setStep('list')
    setError(null)
    if (route.hack || route.trainer) navigate(pickerUrl, { replace: true })
  }

  if (autoPlay) return <ArcadeLoading route={route} />
  if ((!listing && !error) || (busy && step === 'list'))
    return <LoadingScreen />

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
      onOpenMap={() => navigate(routeHref('hub', { gameId }))}
      page={t('common:storage.arcade')}
      gameId={gameId}
      trainerName={active?.save?.trainer}
      bodyClassName="adventure-body"
      onBack={() =>
        step !== 'list'
          ? backToList()
          : navigate(activeUrl ?? routeHref('hub', { gameId }))
      }
    >
      <ArcadeCabinet
        marquee={marqueeTitle(
          romTitle(active, gameTitle),
          active?.save?.trainer
        )}
        start={(['controls', 'skins'] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={cabinetPage === id}
            disabled={busy}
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
                  onClick={(event) => {
                    transition?.begin(event.currentTarget)
                    perform((signal) => launch(row.id, signal))
                  }}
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
                onClick={backToList}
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
                onClick={(event) => {
                  if (!hasRom) return setStep('stock')
                  transition?.begin(event.currentTarget)
                  createStock()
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
                  onClick={(event) => {
                    if (!hasRom) return chooseFile(event.currentTarget)
                    transition?.begin(event.currentTarget)
                    createStock()
                  }}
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
                  onClick={(event) => chooseFile(event.currentTarget)}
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
                        onClick={(event) => {
                          transition?.begin(event.currentTarget)
                          perform((signal) => launch(row.id, signal))
                        }}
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
          if (activeUrl) navigate(activeUrl, { replace: true })
        }}
        onTv={() => {
          if (listing && activeUrl)
            navigate(
              routeHref('arcade', {
                gameId,
                mode: 'tv',
                run: listing.activeId,
              }),
              { replace: true }
            )
        }}
        tradeBlocked={
          active?.source.kind === 'hack' ? t('trade.hackBlocked') : null
        }
        onTrade={() => navigate(routeHref('arcade', { gameId, mode: 'trade' }))}
      />
    </SitePage>
  )
}
