import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { assertArcadeRomMatchesGame } from '../../../services/emulator/gbaRom'
import {
  ORIGINAL_ADVENTURE,
  type AdventureListing,
} from '../../../services/storage/adventureStore'
import { importHackRom } from '../../../services/hackdex/hackdex'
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
import './adventures.css'

type Step = 'list' | 'new' | 'stock' | 'hacks'
export function ArcadePicker({ route }: { route: ArcadeRoute }) {
  const { t, i18n } = useTranslation(['arcade', 'common'])
  const { gameId } = route
  const { provider, ready } = useStorageProvider()
  const store = provider.adventures
  useSavedTheme()
  const [listing, setListing] = useState<AdventureListing | null>(null)
  const [hasRom, setHasRom] = useState(false)
  const [step, setStep] = useState<Step>(route.hack ? 'hacks' : 'list')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const task = useRef<AbortController | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const processed = useRef(false)
  const pickerUrl = routeHref('arcade', { gameId })
  const launch = useCallback(
    (id: string) =>
      window.location.assign(routeHref('arcade', { gameId, run: id })),
    [gameId]
  )
  const game = getGameLabel(gameId)

  useEffect(() => {
    if (!ready || !store) return
    let live = true
    Promise.all([store.list(gameId), provider.hasRom(gameId)])
      .then(([result, rom]) => {
        if (!live) return
        setListing(result)
        setHasRom(rom)
        if (processed.current || (!route.trainer && !route.hack)) return
        processed.current = true
        const scope = route.hack
          ? result.adventures.filter(
              ({ source }) =>
                source.kind === 'hack' && source.slug === route.hack
            )
          : result.adventures
        const trainer = route.trainer && resolveTrainer(scope, route.trainer)
        if (trainer) {
          launch(trainer.id)
          return
        }
        if (route.trainer) {
          window.history.replaceState(
            null,
            '',
            routeHref('arcade', { gameId, hack: route.hack })
          )
          if (!route.hack) setNotice(t('adventures.trainerNotFound'))
        }
        const existing = route.hack && mostRecentlyPlayed(scope)[0]
        if (existing) launch(existing.id)
      })
      .catch((cause) => {
        if (live) setError(storageErrorMessage(cause))
      })
    return () => {
      live = false
    }
  }, [
    gameId,
    provider,
    ready,
    retry,
    store,
    launch,
    route.hack,
    route.trainer,
    t,
  ])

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
      launch(await store.create(gameId, '', { kind: 'stock', romHash }))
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
      launch(await store.create(gameId, source.title, source, true))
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

  const rows = mostRecentlyPlayed(listing?.adventures ?? []).filter(
    (row) =>
      row.id !== ORIGINAL_ADVENTURE ||
      row.save ||
      row.lastPlayedAt ||
      (hasRom && listing?.adventures.length === 1)
  )
  const hacks = rows.filter((row) => row.source.kind === 'hack')
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' })
  const title =
    step === 'stock'
      ? t('adventures.stock', { game })
      : step === 'hacks'
        ? t('adventures.hack')
        : t('adventures.new')

  return (
    <SitePage
      page={t('ArcadePlayer.arcade')}
      gameId={gameId}
      bodyClassName="adventure-body"
      onBack={() => window.location.assign(routeHref('hub', { gameId }))}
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
                  setRetry((value) => value + 1)
                }}
              >
                {t('adventures.tryAgain')}
              </button>
            )}
          </>
        )}
        {!listing && !error && <p role="status">{t('adventures.loading')}</p>}
        {listing && !rows.length && <p>{t('adventures.empty')}</p>}
        {[...rows]
          .sort(
            (a, b) =>
              Number(b.id === listing?.activeId) -
              Number(a.id === listing?.activeId)
          )
          .map((row) => {
            const trainer =
              row.save?.trainer || row.name || t('adventures.newTrainer')
            const gameTitle =
              row.source.kind === 'hack'
                ? row.source.title || row.name || row.source.slug
                : game
            const played = row.lastPlayedAt ?? row.save?.savedAt
            const active = row.id === listing?.activeId
            return (
              <div className="adventure-row" key={row.id} data-active={active}>
                <div>
                  <h3>
                    {trainer}
                    {active && (
                      <>
                        {' '}
                        <span>{t('adventures.active')}</span>
                      </>
                    )}
                  </h3>
                  <p>
                    {gameTitle} ·{' '}
                    {played
                      ? t('adventures.lastPlayed', {
                          date: date.format(new Date(played)),
                        })
                      : t('adventures.noSave')}
                  </p>
                </div>
                <button
                  type="button"
                  className={
                    active
                      ? 'camp-upload-btn camp-upload-btn--primary'
                      : 'camp-upload-btn'
                  }
                  disabled={busy}
                  onClick={() => launch(row.id)}
                >
                  {t(row.save ? 'adventures.resume' : 'adventures.play')}
                </button>
              </div>
            )
          })}
        {listing?.legacyRecovery && (
          <button
            type="button"
            className="camp-upload-btn"
            disabled={busy}
            onClick={() =>
              perform(async () => {
                await store?.recoverLegacy(gameId, t('adventures.recovered'))
                setRetry((value) => value + 1)
              })
            }
          >
            {t('adventures.recover')}
          </button>
        )}
      </Panel>
      <Dialog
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
                {t('adventures.back')}
              </button>
            )}
            <button
              type="button"
              className="camp-upload-btn"
              onClick={busy ? () => task.current?.abort() : backToList}
            >
              {t('adventures.cancel')}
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
                {t(hasRom ? 'adventures.start' : 'adventures.chooseRom')}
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
                      onClick={() => launch(row.id)}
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
    </SitePage>
  )
}
