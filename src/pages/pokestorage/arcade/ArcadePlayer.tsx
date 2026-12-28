import { ArcadeModes } from './ArcadeModes'
import { ArcadeCabinet } from './ArcadeCabinet'
import { marqueeTitle, romTitle } from './arcadeTitle'
import { i18n } from '../../../services/i18n'
import { useTranslation } from 'react-i18next'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  GbaInputTracker,
  type GbaButton,
} from '../../../services/emulator/input'
import {
  emulatorScreen,
  prepareMgba,
  startMgbaSession,
  type MgbaSession,
} from '../../../services/emulator/mgbaRuntime'
import {
  assertArcadeRomMatchesGame,
  identifyArcadeRom,
} from '../../../services/emulator/gbaRom'
import type { Gen3GameId } from '../../../services/saveLibrary'
import {
  AdventureConflict,
  hashBytes,
  type Adventure,
} from '../../../services/storage/adventureStore'
import {
  cachePatchedRom,
  getPatchedRom,
} from '../../../services/hackdex/hackdex'
import type { StorageProvider } from '../../../services/storage'
import { SitePage } from '../../hub/SitePage'
import { GAME_LABEL, getGameLabel } from '../gameDisplay'
import { storageErrorMessage, useStorageProvider } from '../useStorage'
import {
  bootSaveFor,
  completeSnapshot,
  type SessionSave,
} from './arcadeSession'
import {
  canReloadFiles,
  createSaveSync,
  exitDecision,
  initialSync,
  unsyncedSave,
  type SaveSync,
  type SyncState,
} from './arcadeSync'
import {
  loadConfirmRestart,
  saveConfirmRestart,
  type ArcadeAction,
} from './keyBindings'
import { useGbaInput } from './useGbaInput'
import { hasConnectedGamepad, useArcadeGamepad } from './useArcadeGamepad'
import { useArcadeDisplay } from './useArcadeDisplay'
import { useMediaQuery } from './useMediaQuery'
import { ArcadeMenu, type MenuView } from './ArcadeMenu'
import { SPEEDS, type Speed } from './speeds'
import { PlayerDialogs } from './PlayerDialogs'
import './arcadeStage.css'
import type { SkinAction } from './skins/delta/controllerSkin'
import { DeltaSkinController } from './skins/delta/DeltaSkinController'
import { useDeltaSkin } from './skins/delta/useDeltaSkin'
import { useSkinLibrary } from './skins/delta/useSkinLibrary'
import { routeHref } from '../../routing'
import './arcadePlayer.css'
import { PokedexGuide } from './PokedexGuide'
import { guide } from '../../../services/guide'
import { useAdventureSelection } from '../../context/useAdventureSelection'
import { usePreload } from '../../context/usePreload'
import { useAppNavigation } from '../../context/appNavigation'
import { useNavigationGuard } from '../navigationGuard'

/** How long a shortcut's confirmation shows under the screen. */
const FLASH_MS = 1500

/** Quiet period after mGBA syncs a save before it is read and checked. */
const SAVE_SETTLE_MS = 750
/** Mirrors `lab/downloadFile`, which this entry avoids importing (C2). */
function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer]))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  // Safari can cancel a download whose URL is revoked immediately.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Touch screens small enough that a skin should use its iPhone layout. */
const PHONE_QUERY =
  '(pointer: coarse) and (max-width: 37.5rem), (pointer: coarse) and (max-height: 37.5rem)'

export function ArcadePlayer({
  gameId,
  run,
  tv = false,
}: {
  gameId: Gen3GameId
  run: string
  /** Opened in TV Mode: wait for a controller, then play full screen. */
  tv?: boolean
}) {
  const { t } = useTranslation(['arcade', 'common'] as const)

  const gameName = t('ArcadePlayer.pokeMon', { value1: getGameLabel(gameId) })
  const { provider, ready } = useStorageProvider()
  // Only playback needs the shared core. The cabinet can load files and
  // accept input while the background download started by Site finishes.
  const emulator = usePreload(prepareMgba)
  const [adventure, setAdventure] = useState<Adventure | null>(null)
  useEffect(() => {
    if (!adventure) return
    const { source } = adventure
    void guide.select(source.kind === 'stock' ? gameId : null, provider, {
      romHash: source.kind === 'stock' ? source.romHash : undefined,
    })
  }, [adventure, gameId, provider])
  const fileBase = adventure?.name || `Pokemon ${GAME_LABEL[gameId]}`
  const commitRef = useRef<string | null>(null)
  const saveOperations = useRef(new WeakMap<SessionSave, string>())
  const autoStarted = useRef(false)
  const { navigate } = useAppNavigation()
  const { listing } = useAdventureSelection(
    provider.adventures?.selection(gameId)
  )
  const currentRun = listing?.adventures.find((row) => row.id === run)
  const hack = (adventure ?? currentRun)?.source.kind === 'hack'
  const trainer = (currentRun ?? adventure)?.save?.trainer?.trim()
  const adventureName = trainer || adventure?.name || t('adventures.original')
  const opened = useRef<{
    provider: StorageProvider
    run: string
    gameId: Gen3GameId
  } | null>(null)
  const screenRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDialogElement>(null)
  const menuViewRef = useRef<HTMLDivElement>(null)
  const exitRef = useRef<HTMLDialogElement>(null)
  const restartRef = useRef<HTMLDialogElement>(null)
  /** Which dialog paused play, so closing that one resumes it. */
  const pausedByRef = useRef<
    'menu' | 'exit' | 'restart' | 'guide' | 'tv' | null
  >(null)
  const startingRef = useRef<AbortController | null>(null)
  const fileTaskRef = useRef(false)
  const romInputRef = useRef<HTMLInputElement>(null)
  const saveInputRef = useRef<HTMLInputElement>(null)
  const coarsePointer = useMediaQuery('(pointer: coarse)')
  const portrait = useMediaQuery('(orientation: portrait)')
  const phone = useMediaQuery(PHONE_QUERY)
  const skinLibrary = useSkinLibrary()
  const skin = useDeltaSkin(skinLibrary, {
    orientation: portrait ? 'portrait' : 'landscape',
    device: phone ? 'phone' : 'desktop',
  })
  /** Speed to return to when a held fast-forward is released. */
  const fastForwardFromRef = useRef<Speed | null>(null)
  const sessionRef = useRef<MgbaSession | null>(null)
  const inputRef = useRef<GbaInputTracker | null>(null)
  const saveCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [rom, setRom] = useState<Uint8Array | null>(null)
  /** Camp's save (or a loaded SAV file) for the next Start. */
  const [save, setSave] = useState<Uint8Array | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)
  /** Auto-sync of in-game saves; see `arcadeSync.ts`. */
  const [sync, setSync] = useState<SyncState>(() => initialSync(null))
  const syncRef = useRef<SaveSync | null>(null)
  /** Where this game's saves go, captured at Start. */
  const [destination, setDestination] = useState<StorageProvider | null>(null)
  const destinationRef = useRef<StorageProvider | null>(null)
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fileBusy, setFileBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** 0–100, as the menu's slider shows it. */
  const [volume, setVolume] = useState(100)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState<Speed>(1)
  const [confirmRestart, setConfirmRestart] = useState(loadConfirmRestart)
  const [menuView, setMenuView] = useState<MenuView>('main')
  /** The provider whose Camp files are loaded. */
  const [loaded, setLoaded] = useState<StorageProvider | null>(null)
  /** Mirrors `paused` for listeners; updated wherever `paused` is set. */
  const pausedRef = useRef(false)
  /** Runs a shortcut with the current state; kept fresh for the listener. */
  const shortcutRef = useRef<(action: ArcadeAction) => void>(() => {})
  /** A shortcut's short confirmation, e.g. "Speed 2×". */
  const [flash, setFlash] = useState<string | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [pageOpen, setPageOpen] = useState(false)
  const inMenu = pageOpen || guideOpen
  // Inline dialogs keep native focus and close events without leaving the CRT.
  const showPage = (page: HTMLDialogElement | null) => {
    if (!page || page.open) return
    page.show()
    page.scrollTop = 0
    setPageOpen(true)
  }
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const {
    bindings,
    bindingsRef,
    capturing,
    capturingRef,
    captureKey,
    restoreDefaultKeys,
    cancelCapture,
  } = useGbaInput(inputRef, pausedRef, shortcutRef)

  const gamepad = useArcadeGamepad(
    inputRef,
    pausedRef,
    menuView === 'controller'
  )
  const { suspend: suspendGamepad } = gamepad
  const {
    displayRef,
    mode,
    changeMode,
    mirroringPrompt,
    native,
    canEnterFullscreen,
    enterFullscreen,
    dismissPrompt,
    onEscape,
  } = useArcadeDisplay()
  /** TV Mode is waiting for a controller before it goes full screen. */
  const [tvPending, setTvPending] = useState(tv)
  /** The menu page is open (on any of its views). */
  const [menuOpen, setMenuOpen] = useState(false)
  /**
   * The cabinet's buttons switch between and close the menu's pages, so they
   * stay live over the menu; any other page, TV Mode or pairing holds them.
   */
  const deckInert =
    mode !== null || tvPending || guideOpen || (pageOpen && !menuOpen)
  /** Which cabinet button the menu's current view belongs to. */
  const menuPage: 'controls' | 'skins' | 'menu' =
    menuView === 'buttons' || menuView === 'controller'
      ? 'controls'
      : menuView === 'skins'
        ? 'skins'
        : 'menu'
  // The TV Mode link is used once; a reload plays normally.
  useEffect(() => {
    if (tv)
      navigate(routeHref('arcade', { gameId, run }), {
        replace: true,
        guard: false,
      })
  }, [tv, gameId, run, navigate])
  const showSkin =
    !mode || (!gamepad.controller && (mode === 'tv' || coarsePointer))

  const unsynced = unsyncedSave(sync)
  /** Keeps Camp files from reloading over a game or a save Camp lacks. */
  const holdFiles = busy || fileBusy || !canReloadFiles(sync, running)
  // Held files are intentionally kept, so they are not "loading".
  const loadingFiles = gameId !== null && !holdFiles && loaded !== provider
  // A confirmation can close onto another page, such as Advanced options.
  useEffect(() => {
    const display = displayRef.current
    if (!display) return
    const syncPages = () =>
      setPageOpen(Boolean(display.querySelector('.arcade-menu[open]')))
    display.addEventListener('close', syncPages, true)
    return () => display.removeEventListener('close', syncPages, true)
  }, [displayRef])
  const decision = exitDecision(sync, running)
  // Browser history uses the shared leave guard. Cabinet actions have their
  // own exit dialog and bypass the guard only once that decision is final.
  useNavigationGuard(
    decision.kind === 'ask',
    decision.kind === 'ask' ? decision.message : ''
  )
  useLayoutEffect(() => {
    const screen = emulatorScreen()
    screen.className = 'arcade-screen'
    screenRef.current?.prepend(screen)
    return () => screen.remove()
  }, [])
  const notice =
    destination && provider !== destination && (running || unsynced)
      ? t('ArcadePlayer.youSwitchedToThisGameKeepsSavingTo', {
          label: provider.label,
          label2: destination.label,
        })
      : null
  const effectiveVolume = muted ? 0 : volume / 100
  // Speed and volume can change while mGBA starts; apply the latest ones.
  const settingsRef = useRef({ volume: effectiveVolume, speed })
  useEffect(() => {
    settingsRef.current = { volume: effectiveVolume, speed }
  }, [effectiveVolume, speed])

  /** Diagnostics for developers and the browser checks, in the console. */
  const appendLog = (message: string) => console.debug(`[arcade] ${message}`)

  const replaceRef = useRef<HTMLDialogElement>(null)
  const resolveReplacement = useRef<((answer: boolean) => void) | null>(null)
  const [replacement, setReplacement] = useState('')
  const confirmReplacement = (message: string) =>
    new Promise<boolean>((resolve) => {
      const page = replaceRef.current
      if (!page || page.open) return resolve(false)
      resolveReplacement.current = resolve
      setReplacement(message)
      page.returnValue = ''
      showPage(page)
    })

  /** Asks before an action that would lose progress; true to proceed. */
  const confirmDiscard = (action: string) =>
    decision.kind === 'leave' ||
    confirmReplacement(
      t('ArcadePlayer.confirmDiscard', {
        message: decision.message,
        action: action,
      })
    )

  // One sync driver per mounted player. Writes go only to the storage the
  // game started with, through the shared wrapper (cache + change events).
  useEffect(() => {
    const driver = createSaveSync({
      initial: initialSync(null),
      write: async (session) => {
        const target = destinationRef.current
        const store = target?.adventures
        if (!target || !store)
          throw new Error(t('ArcadePlayer.noStorageForThisGame'))
        let operation = saveOperations.current.get(session)
        if (!operation) {
          operation = crypto.randomUUID()
          saveOperations.current.set(session, operation)
        }
        try {
          const saved = await store.commit(
            { gameId, adventureId: run },
            session.bytes,
            commitRef.current,
            operation
          )
          commitRef.current = saved.commitId
        } catch (cause) {
          if (cause instanceof AdventureConflict) return 'conflict'
          throw cause
        }
        appendLog(
          t('ArcadePlayer.savedIndexTo', {
            saveIndex: session.saveIndex,
            label: target.label,
          })
        )
        return 'saved'
      },
      onChange: setSync,
      errorMessage: storageErrorMessage,
    })
    syncRef.current = driver
    return () => {
      driver.close()
      if (syncRef.current === driver) syncRef.current = null
    }
    // `appendLog` only writes to the console; `gameId` is fixed per page.
  }, [gameId, run, t])

  useEffect(() => {
    if (!gameId || !ready || holdFiles) return
    let cancelled = false
    const load = async () => {
      const store = provider.adventures
      const ref = { gameId, adventureId: run }
      const row = await store?.get(ref)
      if (!store || !row) {
        if (!cancelled)
          navigate(routeHref('arcade', { gameId, mode: 'adventure' }), {
            replace: true,
          })
        return
      }
      if (cancelled) return
      // Direct run links skip the picker. Select before asking for a missing ROM.
      if (
        opened.current?.provider !== provider ||
        opened.current.run !== run ||
        opened.current.gameId !== gameId
      ) {
        await store.selection(gameId).select(run)
        opened.current = { provider, run, gameId }
      }
      if (cancelled) return
      const [bytes, storedSave] = await Promise.all([
        row.source.kind === 'hack'
          ? getPatchedRom(row.source)
          : (row.source.romHash
              ? store.getRom(row.source.romHash)
              : provider.getRom(gameId)
            ).then((stored) => stored?.bytes ?? null),
        store.getSave(ref),
      ])
      if (cancelled) return
      if (bytes && row.source.kind === 'stock') {
        assertArcadeRomMatchesGame(gameId, bytes)
        if (
          row.source.romHash &&
          (await hashBytes(bytes)) !== row.source.romHash
        )
          throw new Error(t('adventures.wrongRom'))
      }
      if (cancelled) return
      const stored = storedSave?.bytes ?? null
      const boot = bootSaveFor(stored)
      setAdventure(row)
      setRom(bytes)
      setSave(boot.kind === 'save' ? boot.bytes : null)
      setBootError(boot.kind === 'invalid' ? boot.message : null)
      commitRef.current = storedSave?.commitId ?? null
      syncRef.current?.dispatch({ type: 'loaded', baseline: stored })
      destinationRef.current = null
      setDestination(null)
    }
    void load()
      .catch((cause) => {
        if (!cancelled) setError(storageErrorMessage(cause))
      })
      .finally(() => {
        if (!cancelled) setLoaded(provider)
      })
    return () => {
      cancelled = true
    }
  }, [gameId, run, provider, ready, holdFiles, t, navigate])

  const pause = useCallback(
    (reason: string) => {
      if (!sessionRef.current || pausedRef.current) return
      sessionRef.current.pause()
      suspendGamepad()
      inputRef.current?.releaseAll()
      pausedRef.current = true
      setPaused(true)
      appendLog(i18n.t('arcade:ArcadePlayer.paused', { reason: reason }))
    },
    [suspendGamepad]
  )

  const resume = () => {
    if (!sessionRef.current) return
    sessionRef.current.resume()
    pausedRef.current = false
    pausedByRef.current = null
    setPaused(false)
  }

  // A provider switch pauses play; it never redirects this session's saves.
  useEffect(() => {
    if (destination && provider !== destination)
      pause(t('ArcadePlayer.storageChanged'))
    // `pause` reads only refs and state setters, so it is not a dependency.
  }, [provider, destination, pause, t])

  useEffect(() => {
    const visibility = () => {
      if (document.hidden) pause('hidden')
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      if (saveCheckTimerRef.current) clearTimeout(saveCheckTimerRef.current)
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
      startingRef.current?.abort()
      startingRef.current = null
      inputRef.current?.releaseAll()
      sessionRef.current?.stop()
      sessionRef.current = null
      inputRef.current = null
    }
    // The stable callback reads only refs and state setters.
  }, [pause])

  // Each menu page starts at its first control.
  useEffect(() => {
    if (menuRef.current?.open) {
      menuRef.current.scrollTop = 0
      menuViewRef.current
        ?.querySelector<HTMLElement>(
          '.arcade-menu-view:not([hidden]) :is(button, input)'
        )
        ?.focus()
    }
  }, [menuView])

  /** The emulator's current save when complete, without adopting it. */
  const readSnapshot = (): SessionSave | null =>
    completeSnapshot(sessionRef.current?.getSave() ?? null)

  /** Hands the game's settled save to auto-sync when it is complete. */
  const settleSave = () => {
    const snapshot = readSnapshot()
    appendLog(
      snapshot
        ? t('ArcadePlayer.completeSaveIndex', { saveIndex: snapshot.saveIndex })
        : t('ArcadePlayer.saveSnapshotIncompleteKeepingThePreviousSave')
    )
    if (snapshot)
      syncRef.current?.dispatch({ type: 'game-saved', save: snapshot })
  }

  /**
   * Ends the running game without asking; callers confirm first. A save the
   * game just wrote is still synced unless `keepSave` is false.
   */
  const endSession = (keepSave = true) => {
    if (saveCheckTimerRef.current) {
      clearTimeout(saveCheckTimerRef.current)
      saveCheckTimerRef.current = null
      if (keepSave) settleSave()
    }
    suspendGamepad()
    inputRef.current?.releaseAll()
    sessionRef.current?.stop()
    inputRef.current = null
    sessionRef.current = null
    setRunning(false)
    pausedRef.current = false
    pausedByRef.current = null
    setPaused(false)
    appendLog(t('ArcadePlayer.mgbaStopped'))
  }

  const importRom = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    input.value = ''
    setError(null)
    if (!file || startingRef.current || fileTaskRef.current) return
    autoStarted.current = true
    fileTaskRef.current = true
    setFileBusy(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (startingRef.current) return
      if (adventure?.source.kind === 'hack') {
        await cachePatchedRom(adventure.source, bytes)
        setRom(bytes)
        return
      }
      const identity = identifyArcadeRom(bytes)
      if (!identity) {
        setError(t('ArcadePlayer.thatFileIsNotASupportedPokeMonGen3'))
        return
      }
      if (gameId) {
        try {
          assertArcadeRomMatchesGame(gameId, bytes)
        } catch (cause) {
          setError(storageErrorMessage(cause))
          return
        }
        if (running) {
          // Replacing the cartridge stops the game, so ask like leaving.
          if (
            !(await confirmDiscard(
              t('ArcadePlayer.replaceTheRomTheGameWillStop')
            ))
          )
            return
          endSession()
        } else if (
          rom &&
          !(await confirmReplacement(
            t('ArcadePlayer.replaceTheStoredRom', { gameName: gameName })
          ))
        ) {
          return
        }
        try {
          const source = { bytes, extension: 'gba' }
          if (!adventure) throw new Error(t('adventures.invalidRun'))
          if (adventure.source.kind === 'stock' && adventure.source.romHash) {
            await provider.adventures?.linkStockRom(
              { gameId, adventureId: run },
              source
            )
          } else {
            await provider.putRom(gameId, source)
          }
        } catch (cause) {
          setError(storageErrorMessage(cause))
          return
        }
      }
      setRom(bytes)
      appendLog(
        t('ArcadePlayer.romBytes', {
          gameCode: identity.gameCode,
          length: bytes.length,
        })
      )
    } catch (cause) {
      setError(storageErrorMessage(cause))
    } finally {
      fileTaskRef.current = false
      setFileBusy(false)
    }
  }

  /**
   * Loads a `.sav` into the next game only, stopping a running one. It
   * reaches Camp only through an in-game save, never directly: the player
   * validates structure here, while Cabin owns PKHeX game matching.
   */
  const importSave = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    input.value = ''
    setError(null)
    if (hack || !file || startingRef.current || fileTaskRef.current) return
    fileTaskRef.current = true
    setFileBusy(true)
    try {
      if (!(await confirmDiscard(t('ArcadePlayer.replaceItWithThisSavFile'))))
        return
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (startingRef.current) return
      const boot = bootSaveFor(bytes)
      if (boot.kind === 'invalid') {
        setError(boot.message)
        return
      }
      // The new save needs a fresh boot; the player already agreed to stop.
      if (sessionRef.current) endSession(false)
      const bootBytes = boot.kind === 'save' ? boot.bytes : null
      setSave(bootBytes)
      setBootError(null)
      syncRef.current?.dispatch({ type: 'imported', bytes: bootBytes })
      destinationRef.current = null
      setDestination(null)
      appendLog(
        boot.kind === 'save'
          ? t('ArcadePlayer.savSelectedBytesIndex', {
              length: bytes.length,
              saveIndex: boot.saveIndex,
            })
          : t('ArcadePlayer.blankSavSelectedStartingANewGame')
      )
    } catch (cause) {
      setError(storageErrorMessage(cause))
    } finally {
      fileTaskRef.current = false
      setFileBusy(false)
    }
  }

  /** Bytes the next Start boots: the newest save this page knows of. */
  const bootBytes =
    unsynced?.bytes ?? (sync.lastSyncedAt !== null ? sync.baseline : save)

  const start = async () => {
    if (!emulator.ready || !rom || startingRef.current || fileTaskRef.current)
      return
    const controller = new AbortController()
    startingRef.current = controller
    setBusy(true)
    setError(null)
    try {
      const session = await startMgbaSession({
        rom,
        save: bootBytes ?? undefined,
        signal: controller.signal,
        onSaveChanged: () => {
          appendLog('saveDataUpdatedCallback')
          if (saveCheckTimerRef.current) clearTimeout(saveCheckTimerRef.current)
          saveCheckTimerRef.current = setTimeout(() => {
            saveCheckTimerRef.current = null
            if (sessionRef.current === session) settleSave()
          }, SAVE_SETTLE_MS)
        },
        onCrash: () => {
          if (sessionRef.current === session)
            setError(t('ArcadePlayer.theEmulatorCrashed'))
        },
      })
      if (controller.signal.aborted) {
        session.stop()
        return
      }
      sessionRef.current = session
      inputRef.current = new GbaInputTracker((button, pressed) =>
        session.setButton(button, pressed)
      )
      session.setVolume(settingsRef.current.volume)
      session.setSpeed(settingsRef.current.speed)
      // A save Camp lacks still belongs to the storage it started with.
      if (!(unsynced && destinationRef.current)) {
        destinationRef.current = provider
      }
      setDestination(destinationRef.current)
      setRunning(true)
      pausedRef.current = false
      setPaused(false)
      appendLog(t('ArcadePlayer.mgbaStarted'))
      const store = provider.adventures
      if (store) {
        void (async () => {
          const romHash =
            adventure?.source.kind === 'stock' && !adventure.source.romHash
              ? await store.putRom({ bytes: rom, extension: 'gba' })
              : undefined
          await store.markPlayed({ gameId, adventureId: run }, romHash)
        })().catch((cause) => setError(storageErrorMessage(cause)))
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
    } finally {
      if (startingRef.current === controller) {
        startingRef.current = null
        setBusy(false)
      }
    }
  }

  /** Restarts from the game's last in-game save, then keeps playing. */
  const restartNow = () => {
    if (!sessionRef.current) return
    suspendGamepad()
    inputRef.current?.releaseAll()
    sessionRef.current.reset()
    if (pausedRef.current) resume()
    appendLog('reset')
  }

  /** Restart, asking first unless the player turned that off. */
  const restart = () => {
    if (!sessionRef.current) return
    if (!confirmRestart) {
      restartNow()
      return
    }
    // Hold the game still while the question is up.
    if (!pausedRef.current) {
      pause(t('ArcadePlayer.restartQuestion'))
      pausedByRef.current = 'restart'
    }
    showPage(restartRef.current)
    restartRef.current
      ?.querySelector<HTMLElement>('.arcade-menu-item--primary')
      ?.focus()
  }
  const restartClosed = () => {
    const pausedByRestart = pausedByRef.current === 'restart'
    pausedByRef.current = null
    if (pausedByRestart && sessionRef.current && pausedRef.current) resume()
  }

  const retrySave = () => syncRef.current?.dispatch({ type: 'retry' })

  /** Where leaving goes once any unsaved progress is dealt with. */
  const exitTargetRef = useRef<string | null>(null)
  const navigateAway = () => {
    provider.adventures?.dropPending({ gameId, adventureId: run })
    navigate(exitTargetRef.current ?? routeHref('hub', { gameId }), {
      guard: false,
    })
  }

  /** Back and Exit Arcade: leave directly only when nothing is at stake. */
  const leave = (target: string | null = null) => {
    exitTargetRef.current = target
    if (decision.kind === 'leave') {
      navigateAway()
      return
    }
    if (running && !pausedRef.current) {
      pause('exit')
      pausedByRef.current = 'exit'
    }
    showPage(exitRef.current)
    // The safe choice, not the first recovery action, starts focused.
    exitRef.current
      ?.querySelector<HTMLElement>('.arcade-menu-item--primary')
      ?.focus()
  }
  const exitClosed = () => {
    const pausedByExit = pausedByRef.current === 'exit'
    pausedByRef.current = null
    if (pausedByExit && sessionRef.current && pausedRef.current) resume()
  }

  const selectMenuView = (view: MenuView) => {
    if (view !== 'buttons') cancelCapture()
    if (view !== 'controller') gamepad.capture(null)
    setMenuView(view)
  }

  /** The pause menu: opening it pauses play, closing it resumes. */
  const openMenu = (view: MenuView = 'main') => {
    if (running && !pausedRef.current) {
      pause('menu')
      pausedByRef.current = 'menu'
    }
    selectMenuView(view)
    showPage(menuRef.current)
    setMenuOpen(true)
  }
  /** A cabinet button shows its page, or closes it when it is open. */
  const deckButton = (page: typeof menuPage, label: string) => (
    <button
      type="button"
      inert={deckInert}
      aria-pressed={menuOpen && menuPage === page}
      onClick={() => {
        if (menuRef.current?.open && menuPage === page) menuRef.current.close()
        else
          openMenu(
            page === 'controls'
              ? 'buttons'
              : page === 'skins'
                ? 'skins'
                : 'main'
          )
      }}
    >
      {label}
    </button>
  )
  const menuClosed = () => {
    // A close event can land after a shortcut has already reopened it.
    if (menuRef.current?.open) return
    setMenuOpen(false)
    selectMenuView('main')
    if (pausedByRef.current !== 'menu') return
    if (sessionRef.current && pausedRef.current) resume()
  }
  const exitFromMenu = () => {
    // The exit dialog takes over the menu's pause, so play stays paused.
    if (pausedByRef.current === 'menu') pausedByRef.current = 'exit'
    menuRef.current?.close()
    leave()
  }

  const guideFromMenu = () => {
    if (hack) return
    // The Guide takes over the menu's pause, so play stays paused.
    if (pausedByRef.current === 'menu') pausedByRef.current = 'guide'
    menuRef.current?.close()
    setGuideOpen(true)
  }

  const changeConfirmRestart = (next: boolean) => {
    setConfirmRestart(next)
    saveConfirmRestart(next)
  }

  const changeVolume = (next: number) => {
    setVolume(next)
    if (next > 0) setMuted(false)
    sessionRef.current?.setVolume(next / 100)
  }

  const toggleMute = () => {
    setMuted(!muted)
    sessionRef.current?.setVolume(muted ? volume / 100 : 0)
  }

  const changeSpeed = (next: Speed) => {
    setSpeed(next)
    sessionRef.current?.setSpeed(next)
  }

  const showFlash = (message: string) => {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    setFlash(message)
    flashTimerRef.current = setTimeout(() => setFlash(null), FLASH_MS)
  }

  const runShortcut = (action: ArcadeAction) => {
    // A page's close event lands after it closes, so read the pages
    // themselves: a shortcut pressed right after ✕ must not see it as open.
    const pageShown =
      guideOpen ||
      Boolean(displayRef.current?.querySelector('.arcade-menu[open]'))
    if (
      pageShown &&
      (action !== 'menu' || !menuRef.current?.open || replaceRef.current?.open)
    )
      return
    switch (action) {
      case 'menu':
        // The Menu key toggles; focus may not be inside the open menu.
        if (menuRef.current?.open) menuRef.current.close()
        else openMenu()
        return
      case 'mute':
        toggleMute()
        showFlash(
          muted
            ? t('arcade:ArcadePlayer.soundOn')
            : t('arcade:ArcadePlayer.soundOff')
        )
        return
      case 'speed': {
        const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
        changeSpeed(next)
        showFlash(t('arcade:ArcadePlayer.speed', { next: next }))
        return
      }
      case 'guide':
        if (loadingFiles || hack) break
        if (running && !paused) {
          pause('guide')
          pausedByRef.current = 'guide'
        }
        setGuideOpen(true)
        return
      case 'restart':
        restart()
        return
    }
  }
  useEffect(() => {
    shortcutRef.current = runShortcut
  })

  const handleButton = (button: GbaButton, pressed: boolean, source: string) =>
    pressed
      ? inputRef.current?.setSource(source, [button])
      : inputRef.current?.releaseSource(source)

  const handleSkinAction = (action: SkinAction, pressed: boolean) => {
    if (action === 'fastForward') {
      if (pressed) {
        fastForwardFromRef.current ??= speed
        changeSpeed(SPEEDS[SPEEDS.length - 1])
      } else if (fastForwardFromRef.current !== null) {
        changeSpeed(fastForwardFromRef.current)
        fastForwardFromRef.current = null
      }
    } else if (pressed) {
      shortcutRef.current(action)
    }
  }

  /** The newest save to download: the running game's, else the next boot. */
  const downloadSave = () => {
    const bytes = (running ? readSnapshot()?.bytes : null) ?? bootBytes
    if (bytes) download(bytes, `${fileBase} (Arcade).sav`)
    else setError(t('ArcadePlayer.thereIsNoSaveYetSaveInsideTheGameFirst'))
  }
  const canDownload = running || bootBytes !== null

  const pending =
    loadingFiles || (!emulator.ready && !emulator.error)
      ? t('common:actions.loading')
      : busy
        ? t('common:status.starting')
        : null
  const status =
    emulator.error ??
    pending ??
    (gameId && !rom
      ? t('common:storage.romNeeded')
      : running
        ? paused
          ? t('arcade:actions.paused')
          : t('arcade:ArcadePlayer.playing')
        : t('arcade:ArcadePlayer.readyToPlay'))

  const canPlay =
    emulator.ready &&
    !!rom &&
    !running &&
    !busy &&
    !loadingFiles &&
    (bootError === null || bootBytes !== save)
  const filesLocked = loadingFiles || fileBusy || busy
  useEffect(() => {
    if (
      !canPlay ||
      inMenu ||
      tvPending ||
      autoStarted.current ||
      (coarsePointer && !navigator.userActivation?.hasBeenActive)
    )
      return
    autoStarted.current = true
    void start()
    // Start reads the loaded bytes from this render and runs once per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPlay, coarsePointer, inMenu, tvPending])

  /**
   * Plays full screen on the controller. Fullscreen needs a click or key
   * press, so when a controller connecting brings this here the display
   * fills the window and offers fullscreen in its bar.
   */
  const enterTvMode = () => {
    // Wait for neutral input even when the controller was already connected.
    suspendGamepad()
    setTvPending(false)
    menuRef.current?.close()
    changeMode('tv')
    if (canPlay) void start()
    else if (pausedByRef.current === 'tv') resume()
  }
  const cancelTvMode = () => {
    setTvPending(false)
    if (pausedByRef.current === 'tv') resume()
  }
  /** TV Mode needs a controller: without one, the screen waits for it. */
  const chooseTvMode = () => {
    if (tvPending) {
      cancelTvMode()
      return
    }
    if (hasConnectedGamepad()) {
      enterTvMode()
      return
    }
    if (running && !paused) {
      pause(t('tvMode.title'))
      pausedByRef.current = 'tv'
    }
    setTvPending(true)
  }
  // The controller connecting is the go-ahead.
  useEffect(() => {
    if (emulator.ready && !loadingFiles && tvPending && gamepad.controller)
      enterTvMode()
    // Entering reads this render's files and session; it runs once per wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tvPending, gamepad.controller, loadingFiles, emulator.ready])

  const saveChip =
    sync.status === 'saving' ? (
      t('common:actions.saving')
    ) : sync.status === 'saved' ? (
      t('ArcadePlayer.saved')
    ) : sync.status === 'failed' ? (
      <button type="button" onClick={retrySave}>
        {t('ArcadePlayer.couldNotSaveTryAgain')}
      </button>
    ) : sync.status === 'conflict' ? (
      <button type="button" onClick={() => openMenu('advanced')}>
        {t('ArcadePlayer.couldNotSaveSeeMenu')}
      </button>
    ) : null

  return (
    <SitePage
      zone="arcade"
      mode="play"
      page={t('common:storage.arcade')}
      gameId={gameId}
      trainerName={trainer}
      className="arcade-player"
      bodyClassName="arcade-player-body"
      headerInert={mode !== null || inMenu}
      onBack={() => leave()}
      onChangeGame={() => leave(routeHref('start'))}
      onOpenSettings={() => {
        // The Dropbox badge already ran the shared leave guard.
        exitTargetRef.current = routeHref('lab', {
          gameId,
          mode: 'settings',
          tab: 'storage',
        })
        navigateAway()
      }}
    >
      <p className="arcade-status" role="status">
        {status}
      </p>

      <div className="arcade-messages" inert={mode !== null || inMenu}>
        {emulator.error && (
          <p className="arcade-message" role="alert">
            {emulator.error}{' '}
            <button type="button" onClick={emulator.retry}>
              {t('common:actions.retry')}
            </button>
          </p>
        )}
        {notice && <p className="arcade-message">{notice}</p>}
        {!loadingFiles && !rom && (
          <p className="arcade-message">
            {t('ArcadePlayer.noRomInCamp', { game: gameName })}{' '}
            <button
              type="button"
              disabled={filesLocked}
              onClick={() => romInputRef.current?.click()}
            >
              {t(hack ? 'adventures.relink' : 'common:actions.chooseGameRom')}
            </button>
          </p>
        )}
        {bootError && bootBytes === save && (
          <p className="arcade-message">{bootError}</p>
        )}
        {error && <p className="arcade-message">{error}</p>}
      </div>

      <div className="arcade-play-area">
        <ArcadeCabinet
          start={
            <>
              {deckButton('controls', t('ArcadeMenu.controls'))}
              {deckButton('skins', t('ArcadeMenu.skins'))}
            </>
          }
          end={deckButton('menu', t('keyBindings.menu'))}
          marquee={marqueeTitle(
            romTitle(currentRun ?? adventure, gameName),
            trainer
          )}
        >
          <div
            ref={displayRef}
            className="arcade-display"
            data-mode={mode ?? undefined}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (
                event.key !== 'Escape' ||
                event.defaultPrevented ||
                capturingRef.current
              )
                return
              const page =
                event.target instanceof Element
                  ? event.target.closest('dialog[open]')
                  : null
              if (page instanceof HTMLDialogElement) {
                event.preventDefault()
                page.close()
              } else if (mode) onEscape()
            }}
          >
            {mode && (
              <div
                className="arcade-display-controls"
                data-arcade-display-controls
              >
                <button type="button" onClick={() => changeMode(null)}>
                  {mode === 'tv'
                    ? t('tvMode.exit')
                    : t('ArcadeMenu.leaveFullScreen')}
                </button>
                {mode === 'tv' && !native && canEnterFullscreen && (
                  <button type="button" onClick={enterFullscreen}>
                    {t('ArcadeMenu.fullScreen')}
                  </button>
                )}
                {mirroringPrompt && (
                  <div className="arcade-mirroring-prompt">
                    <p role="status">{t('tvMode.instructions')}</p>
                    <button type="button" onClick={dismissPrompt}>
                      {t('tvMode.dismiss')}
                    </button>
                  </div>
                )}
              </div>
            )}
            {tvPending && (
              <div
                className="arcade-tv-pairing"
                role="group"
                aria-labelledby="arcade-tv-pairing-title"
              >
                <h2 id="arcade-tv-pairing-title">{t('tvMode.title')}</h2>
                <p>{t('tvMode.needsController')}</p>
                {gamepad.available && <p>{t('controller.pairing')}</p>}
                <p className="arcade-tv-pairing-status" role="status">
                  {gamepad.controller && (loadingFiles || !emulator.ready)
                    ? (emulator.error ?? t('common:actions.loading'))
                    : gamepad.available
                      ? t('controller.waiting')
                      : t('controller.unavailable')}
                </p>
                <button type="button" onClick={cancelTvMode}>
                  {t('common:actions.cancel')}
                </button>
              </div>
            )}
            <div
              className="arcade-stage"
              inert={inMenu || tvPending}
              data-builtin={showSkin && !skinLibrary.archive ? true : undefined}
              data-skin={showSkin ? 'delta' : undefined}
            >
              <div className="arcade-screen-area">
                <div className="arcade-screen-column">
                  <div className="arcade-bezel">
                    <div className="arcade-border-screen" ref={screenRef}>
                      {!tvPending && (!running || paused) && (
                        <div className="arcade-power-actions">
                          <button
                            type="button"
                            className="arcade-power"
                            disabled={running ? false : !canPlay}
                            onClick={() => (running ? resume() : void start())}
                          >
                            {running
                              ? t('ArcadePlayer.resume')
                              : (pending ??
                                (bootBytes !== save
                                  ? t('ArcadePlayer.continue')
                                  : t('ArcadePlayer.play')))}
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="arcade-bezel-strip">
                      <p
                        className="arcade-save-chip"
                        role="status"
                        data-status={sync.status}
                      >
                        {flash ?? saveChip}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              {showSkin && (
                <DeltaSkinController
                  skin={skin}
                  screenRef={screenRef}
                  disabled={!running || paused}
                  onButtonDown={(button, source) =>
                    handleButton(button, true, source)
                  }
                  onButtonUp={(button, source) =>
                    handleButton(button, false, source)
                  }
                  onAction={handleSkinAction}
                />
              )}
            </div>
            <dialog
              ref={menuRef}
              className="arcade-menu"
              data-view={menuView}
              aria-labelledby={`arcade-menu-title-${menuView}`}
              onClose={menuClosed}
              onKeyDown={(event) => {
                // A key capture's keys are the window listener's.
                if (capturingRef.current) return
                if (event.code === bindingsRef.current.menu) {
                  // The Menu key closes the menu it opened. Stop here: once
                  // closed, the window listener would read it as "open".
                  event.preventDefault()
                  event.stopPropagation()
                  menuRef.current?.close()
                } else if (event.key === 'Escape' && menuView !== 'main') {
                  // Escape cancels a remap or returns to the parent view.
                  event.preventDefault()
                  if (gamepad.capturing) gamepad.capture(null)
                  else
                    selectMenuView(
                      menuView === 'controller' ? 'buttons' : 'main'
                    )
                }
              }}
            >
              <div ref={menuViewRef}>
                <ArcadeMenu
                  menuView={menuView}
                  setMenuView={selectMenuView}
                  running={running}
                  sync={sync}
                  close={() => menuRef.current?.close()}
                  muted={muted}
                  toggleMute={toggleMute}
                  volume={volume}
                  changeVolume={changeVolume}
                  speed={speed}
                  changeSpeed={changeSpeed}
                  displayMode={mode}
                  changeDisplayMode={changeMode}
                  gamepad={gamepad}
                  exitFromMenu={exitFromMenu}
                  openGuide={loadingFiles || hack ? undefined : guideFromMenu}
                  adventureName={adventureName}
                  canImportSave={!hack}
                  bindings={bindings}
                  capturing={capturing}
                  captureKey={captureKey}
                  confirmRestart={confirmRestart}
                  changeConfirmRestart={changeConfirmRestart}
                  restoreDefaultKeys={restoreDefaultKeys}
                  canDownload={canDownload}
                  downloadSave={downloadSave}
                  filesLocked={filesLocked}
                  chooseSave={() => saveInputRef.current?.click()}
                  rom={rom}
                  downloadRom={() => rom && download(rom, `${fileBase}.gba`)}
                  chooseRom={() => romInputRef.current?.click()}
                  skinLibrary={skinLibrary}
                />
              </div>
            </dialog>

            <PlayerDialogs
              exitRef={exitRef}
              restartRef={restartRef}
              decision={decision}
              running={running}
              exitClosed={exitClosed}
              restartClosed={restartClosed}
              retrySave={retrySave}
              downloadSave={downloadSave}
              navigateAway={navigateAway}
              restartNow={restartNow}
            />

            {guideOpen && !hack && (
              <PokedexGuide
                gameId={gameId}
                onClose={() => {
                  setGuideOpen(false)
                  if (pausedByRef.current === 'guide') resume()
                }}
              />
            )}
            <dialog
              ref={replaceRef}
              closedby="closerequest"
              className="arcade-menu arcade-dialog arcade-replace"
              aria-labelledby="arcade-replace-title"
              onClose={(event) => {
                resolveReplacement.current?.(
                  event.currentTarget.returnValue === 'replace'
                )
                resolveReplacement.current = null
              }}
            >
              <header className="arcade-menu-header">
                <h2 id="arcade-replace-title">
                  {t('ArcadeMenu.advancedOptions')}
                </h2>
              </header>
              <form method="dialog" className="arcade-menu-body">
                <p className="arcade-menu-save">{replacement}</p>
                <div className="arcade-menu-list">
                  <button
                    className="arcade-menu-item arcade-menu-item--primary"
                    value="cancel"
                  >
                    {t('common:actions.cancel')}
                  </button>
                  <button className="arcade-menu-item" value="replace">
                    {t('common:actions.continue')}
                  </button>
                </div>
              </form>
            </dialog>
          </div>
        </ArcadeCabinet>

        {!mode && (
          <ArcadeModes
            inert={inMenu}
            current={tvPending ? 'tv' : 'play'}
            busy={!running && !canPlay}
            onAdventure={() =>
              leave(routeHref('arcade', { gameId, mode: 'adventure' }))
            }
            onPlay={() => {
              if (tvPending) cancelTvMode()
              else if (!running) void start()
              else if (paused) resume()
              else displayRef.current?.focus()
            }}
            onTv={chooseTvMode}
            tradeBlocked={hack ? t('trade.hackBlocked') : null}
            onTrade={() =>
              leave(routeHref('arcade', { gameId, mode: 'trade' }))
            }
          />
        )}
      </div>
      <input
        ref={romInputRef}
        type="file"
        accept=".gba"
        hidden
        onChange={(event) => void importRom(event.target)}
      />
      <input
        ref={saveInputRef}
        type="file"
        accept=".sav"
        hidden
        onChange={(event) => void importSave(event.target)}
      />
    </SitePage>
  )
}
