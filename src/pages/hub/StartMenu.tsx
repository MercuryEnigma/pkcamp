import { useHeaderBubbles } from './useHeaderBubbles'
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { activeGame } from '../../services/activeGame'
import { device } from '../../services/device'
import { assertArcadeRomMatchesGame } from '../../services/emulator/gbaRom'
import { ROSTER, type Gen3GameId } from '../../services/saveLibrary'
import { latestAdventureSave } from '../../services/storage/adventureStore'
import type { StorageProvider } from '../../services/storage'
import { dropboxAccount } from '../../services/storage/dropbox'
import { SPRITE_SOURCES } from '../../services/sprites/catalog'
import { spriteResolver } from '../../services/sprites/resources'
import { useAppNavigation } from '../context/appNavigation'
import { useActiveGame } from '../context/useActiveGame'
import { GbLinkTaskPanel } from '../pokestorage/GbLinkTaskPanel'
import { SpriteSourcePreview } from '../pokestorage/SpriteSourcePreview'
import { getGameLabel } from '../pokestorage/gameDisplay'
import {
  storageErrorMessage,
  useDropboxStatus,
} from '../pokestorage/useStorage'
import { routeHref } from '../routing'
import { CartridgeButton } from './CartridgeButton'
import { DropboxMenu } from './DropboxMenu'
import { GameCartridge } from './GameCartridge'
import { useHubStartup } from './useHubStartup'

const GAMES = ROSTER[3] as readonly Gen3GameId[]
type GameFiles = { rom: boolean; save: boolean; trainer?: string | null }

export function StartMenu({
  startup,
  gameId,
  onChooseGame,
  onOpenGame,
  onContinueWithoutSave,
  onCancelGame,
}: {
  startup: ReturnType<typeof useHubStartup>
  gameId: Gen3GameId | null
  onChooseGame: (gameId: Gen3GameId) => void
  onOpenGame: (gameId: Gen3GameId) => void
  onContinueWithoutSave: () => void
  onCancelGame: () => void
}) {
  const bubbles = useHeaderBubbles()
  const { t } = useTranslation(['start', 'common'] as const)

  const setupDialog = useRef<HTMLDialogElement>(null)
  const romDialog = useRef<HTMLDialogElement>(null)
  const saveInput = useRef<HTMLInputElement>(null)
  const romInput = useRef<HTMLInputElement>(null)
  const readyLabel = ({ trainer }: GameFiles) =>
    trainer
      ? t('StartMenu.trainerReady', { trainer })
      : t('StartMenu.saveReady')
  const pendingAction = useRef<(() => void) | null>(null)
  const active = useActiveGame()
  const { navigate } = useAppNavigation()
  // Lab Settings is gated on first-run setup; until then the badge keeps the
  // sign-in dialog. The badge has already confirmed leaving.
  const openStorageSettings = startup.sourceId
    ? () =>
        navigate(routeHref('lab', { mode: 'settings', tab: 'storage' }), {
          guard: false,
        })
    : undefined
  const [sourceId, setSourceId] = useState(
    startup.sourceId ?? SPRITE_SOURCES[0].id
  )
  const [romGameId, setRomGameId] = useState<Gen3GameId | null>(null)
  const [deviceTask, setDeviceTask] = useState<'save' | 'rom' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const status = useDropboxStatus()
  const [checked, setChecked] = useState<{
    provider: StorageProvider
    files: Partial<Record<Gen3GameId, GameFiles>>
    error: string | null
  } | null>(null)
  const current = checked?.provider === startup.provider ? checked : null

  useEffect(() => {
    if (!startup.ready) return
    let cancelled = false
    const provider = startup.provider
    const update = (id: Gen3GameId, files: GameFiles) => {
      if (cancelled) return
      setChecked((previous) => ({
        provider,
        files: {
          ...(previous?.provider === provider ? previous.files : {}),
          [id]: files,
        },
        error: previous?.provider === provider ? previous.error : null,
      }))
    }
    const failed = (cause: unknown) => {
      if (!cancelled)
        setChecked((previous) => ({
          provider,
          files: previous?.provider === provider ? previous.files : {},
          error: storageErrorMessage(cause),
        }))
    }
    const unsubscribe = GAMES.map((id) => {
      const selection = provider.adventures?.selection(id)
      const rom = provider.hasRom(id)
      if (!selection) {
        void Promise.all([rom, provider.hasSave(id)]).then(
          ([rom, save]) => update(id, { rom, save }),
          failed
        )
        return
      }
      let hasRom: boolean | undefined
      const read = () => {
        const { listing, error } = selection.getSnapshot()
        if (error) return failed(error)
        if (!listing || hasRom === undefined) return
        const latest = latestAdventureSave(listing.adventures)
        update(id, { rom: hasRom, save: !!latest, trainer: latest?.trainer })
      }
      void rom.then((value) => {
        hasRom = value
        read()
      }, failed)
      return selection.subscribe(read)
    })
    return () => {
      cancelled = true
      for (const release of unsubscribe) release?.()
    }
  }, [refresh, startup.provider, startup.ready])

  const afterSetup = (action: () => void) => {
    if (startup.sourceId) action()
    else {
      pendingAction.current = action
      setupDialog.current?.showModal()
    }
  }
  const saveSetup = async () => {
    setBusy(true)
    setError(null)
    try {
      await startup.provider.saveSettings({
        spriteSourceId: sourceId,
        themeId: startup.themeId,
      })
      setupDialog.current?.close()
      const action = pendingAction.current
      pendingAction.current = null
      action?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  const connect = async () => {
    setBusy(true)
    setError(null)
    try {
      await dropboxAccount.signIn()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  const choose = (id: Gen3GameId) => {
    const hasSave = current?.files[id]?.save
    afterSetup(() => {
      if (hasSave) onOpenGame(id)
      else onChooseGame(id)
    })
  }
  const openRom = (id: Gen3GameId) => {
    setRomGameId(id)
    setDeviceTask(null)
    setError(null)
    romDialog.current?.showModal()
  }
  const replaceSave = async (file: File) => {
    if (!gameId) return
    setBusy(true)
    setError(null)
    try {
      await activeGame.replaceSave(new Uint8Array(await file.arrayBuffer()))
      setRefresh((value) => value + 1)
      onOpenGame(gameId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
      if (saveInput.current) saveInput.current.value = ''
    }
  }
  const storeRom = async (id: Gen3GameId, bytes: Uint8Array, name: string) => {
    assertArcadeRomMatchesGame(id, bytes)
    const extension = name.split('.').pop()?.toLowerCase() || 'gba'
    await startup.provider.putRom(id, { bytes, extension })
    setRefresh((value) => value + 1)
  }

  if (gameId) {
    const files = current?.files[gameId]
    return (
      <main className="camp-root hub-root hub-start">
        <section className="site-board hub-start-board hub-acquire">
          <header className="site-start-header">
            <div ref={bubbles} className="site-start-actions">
              <CartridgeButton gameId={gameId} onChangeGame={onCancelGame} />
              <DropboxMenu onOpenSettings={openStorageSettings} />
            </div>
          </header>
          <div className="hub-start-body hub-acquire-body">
            <button
              type="button"
              className="hub-inline-back"
              onClick={onCancelGame}
            >
              {t('StartMenu.chooseAnotherGame')}
            </button>
            <h1>
              {files?.save
                ? t('StartMenu.continue', { value1: getGameLabel(gameId) })
                : t('StartMenu.addASave', { value1: getGameLabel(gameId) })}
            </h1>
            <p>
              {files?.save
                ? readyLabel(files)
                : t('StartMenu.uploadASaveFileOrReadItFromACartridge')}
            </p>
            {files?.save && (
              <button
                className="hub-primary-action"
                onClick={() => onOpenGame(gameId)}
              >
                {t('StartMenu.continueToPkcamp')}
              </button>
            )}
            <div className="hub-acquire-actions">
              <button
                onClick={() => saveInput.current?.click()}
                disabled={busy || active.status !== 'ready'}
              >
                {files?.save
                  ? t('StartMenu.replaceSaveFile')
                  : t('common:actions.uploadSave')}
              </button>
              <button
                onClick={() =>
                  setDeviceTask(deviceTask === 'save' ? null : 'save')
                }
                disabled={busy || active.status !== 'ready'}
              >
                {t('StartMenu.readFromGba')}
              </button>
            </div>
            <input
              ref={saveInput}
              type="file"
              accept=".sav,.srm,application/octet-stream"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void replaceSave(file)
              }}
            />
            {active.status === 'loading' && (
              <p role="status">
                {t('StartMenu.preparing', { value1: getGameLabel(gameId) })}
              </p>
            )}
            {(active.error || error) && (
              <p role="alert" className="camp-error">
                {error ?? active.error?.message}
              </p>
            )}
            {deviceTask === 'save' && (
              <GbLinkTaskPanel
                title={t('StartMenu.readSave', {
                  value1: getGameLabel(gameId),
                })}
                steps={[
                  t('common:hardware.connectGbLink'),
                  t('common:hardware.insertAndBoot', {
                    value1: getGameLabel(gameId),
                  }),
                ]}
                progressLabel={t('common:status.readingTheSave')}
                startLabel={t('common:actions.continue')}
                onClose={() => setDeviceTask(null)}
                describeError={(cause, cancelled) =>
                  cancelled
                    ? t('StartMenu.theSaveReadWasCancelled')
                    : cause instanceof Error
                      ? cause.message
                      : String(cause)
                }
                run={async (task) => {
                  const bytes = await device.readSave({ ...task, gameId })
                  task.signal.throwIfAborted()
                  await activeGame.replaceSave(bytes)
                  setRefresh((value) => value + 1)
                  onOpenGame(gameId)
                  return t('StartMenu.saveAdded')
                }}
              />
            )}
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className="camp-root hub-root hub-start">
      <section className="site-board hub-start-board">
        <header className="site-start-header">
          <div ref={bubbles} className="site-start-actions">
            <DropboxMenu onOpenSettings={openStorageSettings} />
          </div>
        </header>
        <div className="hub-start-body">
          <h1 className="hub-start-sign">
            <span>{t('StartMenu.selectAGameToVisitTheCampsite')}</span>
          </h1>
          {(startup.error || current?.error) && (
            <p role="alert" className="camp-error">
              {startup.error ?? current?.error}{' '}
              <button onClick={startup.retry}>
                {t('common:actions.retry')}
              </button>
            </p>
          )}
          <div className="hub-start-carts">
            <div className="game-cartridge-grid">
              {GAMES.map((id) => {
                const files = current?.files[id]
                return (
                  <GameCartridge
                    key={id}
                    gameId={id}
                    onSelect={() => choose(id)}
                    onRom={files && !files.rom ? () => openRom(id) : undefined}
                    saveStatus={
                      !files
                        ? t('common:status.checking')
                        : files.save
                          ? readyLabel(files)
                          : t('start:StartMenu.newGame')
                    }
                    romStatus={
                      !files
                        ? ''
                        : files.rom
                          ? t('common:storage.romReady')
                          : t('common:storage.romNeeded')
                    }
                    romReady={files?.rom === true}
                  />
                )
              })}
            </div>
          </div>
          <button
            className="hub-continue-without"
            disabled={!startup.ready}
            onClick={() => afterSetup(onContinueWithoutSave)}
          >
            {t('StartMenu.continueToTheCampsite')}
          </button>
        </div>
      </section>
      <footer className="hub-start-footer">
        <div className="hub-credits">
          <p>
            {t('StartMenu.madePossibleByTheseProjectsAndTheirContributors')}
          </p>
          <p>
            <a href="https://github.com/kwsch/PKHeX">{t('StartMenu.pkhex')}</a>{' '}
            ·{' '}
            <a href="https://github.com/EthanThatOneKid/pkhex-wasm">
              {t('StartMenu.pkhexWasm')}
            </a>{' '}
            ·{' '}
            <a href="https://github.com/GB-Link/GB-Link-Switch-LDN">
              {t('StartMenu.gbLink')}
            </a>{' '}
            ·{' '}
            <a href="https://github.com/GB-Link/gb-cart-doctor-web">
              {t('StartMenu.gbLinkCartDoctor')}
            </a>
          </p>
          <p>
            {SPRITE_SOURCES.map((source, index) => (
              <span key={source.id}>
                {index > 0 && ' · '}
                <a href={source.homepage}>{source.label.split(' — ')[0]}</a>
              </span>
            ))}
          </p>
          <p>{t('StartMenu.pokeMonNintendoCreaturesIncGameFreakInc')}</p>
        </div>
        <a
          className="hub-license"
          href="https://github.com/MercuryEnigma/pkcamp/blob/main/LICENSE"
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('StartMenu.license')}
        </a>
      </footer>

      <dialog
        ref={setupDialog}
        className="hub-dialog hub-dialog--setup"
        onClose={() => setError(null)}
      >
        <h2>{t('StartMenu.welcomeToPkcamp')}</h2>
        <label className="hub-source-label">
          {t('StartMenu.chooseYourSpriteSource')}
          <select
            value={sourceId}
            onChange={(event) => setSourceId(event.target.value)}
          >
            {SPRITE_SOURCES.map((source) => (
              <option key={source.id} value={source.id}>
                {source.label}
              </option>
            ))}
          </select>
        </label>
        <SpriteSourcePreview resolver={spriteResolver(sourceId)} />
        {status.state !== 'connected' && dropboxAccount.isConfigured() && (
          <>
            <p>{t('StartMenu.signInToDropboxToUseYourSavesAcrossDevices')}</p>
            <button
              disabled={busy || status.state === 'connecting'}
              onClick={() => void connect()}
            >
              {t('common:actions.signInToDropbox')}
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="hub-dialog-actions">
          <button disabled={busy} onClick={() => setupDialog.current?.close()}>
            {t('common:actions.close')}
          </button>
          <button
            disabled={busy || !startup.ready}
            onClick={() => void saveSetup()}
          >
            {busy ? t('common:actions.saving') : t('common:actions.continue')}
          </button>
        </div>
      </dialog>

      <dialog
        ref={romDialog}
        className="hub-dialog"
        onClose={() => {
          setDeviceTask(null)
          setError(null)
        }}
      >
        <h2>
          {romGameId
            ? t('StartMenu.rom', { value1: getGameLabel(romGameId) })
            : t('common:storage.gameRom')}
        </h2>
        <p>{t('StartMenu.chooseARomFileOrReadTheCartridgeWithA')}</p>
        <div className="hub-dialog-actions hub-dialog-actions--start">
          <button onClick={() => romInput.current?.click()} disabled={busy}>
            {t('common:actions.chooseGameRom')}
          </button>
          <button
            onClick={() => setDeviceTask(deviceTask === 'rom' ? null : 'rom')}
            disabled={busy}
          >
            {t('StartMenu.readFromGba')}
          </button>
        </div>
        <input
          ref={romInput}
          type="file"
          accept=".gba,application/octet-stream"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (!file || !romGameId) return
            setBusy(true)
            setError(null)
            void file
              .arrayBuffer()
              .then((buffer) =>
                storeRom(romGameId, new Uint8Array(buffer), file.name)
              )
              .then(() => romDialog.current?.close())
              .catch((cause) =>
                setError(cause instanceof Error ? cause.message : String(cause))
              )
              .finally(() => {
                setBusy(false)
                if (romInput.current) romInput.current.value = ''
              })
          }}
        />
        {deviceTask === 'rom' && romGameId && (
          <GbLinkTaskPanel
            title={t('StartMenu.readRom', { value1: getGameLabel(romGameId) })}
            steps={[
              t('common:hardware.connectGbLink'),
              t('common:hardware.insertAndBoot', {
                value1: getGameLabel(romGameId),
              }),
            ]}
            progressLabel={t('common:storage.readingRom')}
            startLabel={t('common:actions.continue')}
            onClose={() => setDeviceTask(null)}
            describeError={(cause, cancelled) =>
              cancelled
                ? t('StartMenu.theRomReadWasCancelled')
                : cause instanceof Error
                  ? cause.message
                  : String(cause)
            }
            run={async (task) => {
              const bytes = await device.readRom({
                ...task,
                gameId: romGameId,
              })
              task.signal.throwIfAborted()
              await storeRom(romGameId, bytes, `${romGameId}.gba`)
              romDialog.current?.close()
              return t('StartMenu.romAdded')
            }}
          />
        )}
        {error && (
          <p role="alert" className="camp-error">
            {error}
          </p>
        )}
        <div className="hub-dialog-actions">
          <button onClick={() => romDialog.current?.close()}>
            {t('common:actions.close')}
          </button>
        </div>
      </dialog>
    </main>
  )
}
