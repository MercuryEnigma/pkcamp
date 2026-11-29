import { useTranslation } from 'react-i18next'
import { useNavigationGuard } from './navigationGuard'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Gen3GameId } from '../../services/saveLibrary'
import {
  esp32TradeDevice,
  gbLinkTradeDevice,
  runTrade,
  tradeAvailability,
  type TradeSide,
  type TradeWrite,
} from '../../services/tradeDevice'
import { usePkHex } from '../context/PkHexContext'
import {
  clearSelection,
  describeError,
  gbaSwitchPair,
  isReady,
  isStored,
  statusForEvent,
  type SideName,
} from './tradeRules'
import type { TradeSidePanelProps } from './TradeSidePanel'
import { useStorageOffline } from './useStorage'

/** Props shared by every two-sided trade page. */
export interface TradeViewProps {
  /** Receives the box open for `initialGameId`, to reopen in its Cabin. */
  onBack?: (box?: number) => void
  /** Called after a trade changed what is stored. */
  onTraded?: () => void
  initialGameId?: Gen3GameId
  /** Box to open for `initialGameId`, e.g. the one open in its Cabin. */
  initialBox?: number
}

/**
 * State and actions of a two-sided trade: both sides, the running trade,
 * receipt, and cancellation. Pages only lay out the result and supply its text.
 */
export function useTradeSession({
  onBack,
  onTraded,
  initialGameId,
  initialBox,
}: TradeViewProps) {
  const { t } = useTranslation(['trade', 'common'] as const)

  const [left, setLeft] = useState<TradeSide | null>(
    initialGameId ? { device: 'save-backup', gameId: initialGameId } : null
  )
  const [right, setRight] = useState<TradeSide | null>(null)
  const [busy, setBusy] = useState(false)
  const confirmLeave = useNavigationGuard(
    busy,
    t('useTradeSession.cancelTheActiveTradeAndGoBack')
  )
  const [message, setMessage] = useState<string | null>(null)
  // Bumped after a completed trade so the selection panels reload their data
  // in place, keeping the box each side is viewing.
  const [reload, setReload] = useState(0)
  // Bumped after device connects so the Start button re-evaluates.
  const [, setDeviceRevision] = useState(0)
  const [switchKeysReady, setSwitchKeysReady] = useState<boolean | null>(null)
  // Receipts already saved in PkCamp, including while the room is open.
  const [lastTrade, setLastTrade] = useState<TradeWrite[] | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const { adapter } = usePkHex()
  const offline = useStorageOffline()

  useEffect(
    () => () => {
      abortRef.current?.abort()
      esp32TradeDevice.cancelTrade()
      gbLinkTradeDevice.cancelTrade()
      void esp32TradeDevice.disconnect().catch(() => {})
      void gbLinkTradeDevice.disconnect().catch(() => {})
    },
    []
  )

  const setSide = (
    name: SideName,
    update: (side: TradeSide | null) => TradeSide | null
  ) => {
    ;(name === 'left' ? setLeft : setRight)(update)
    setMessage(null)
  }

  const viaSwitch = gbaSwitchPair(left, right)
  const gbaSide = left?.device === 'gb-link' ? left : right
  // A trade writes PkCamp storage, so it waits while Dropbox is unreachable.
  const writesStorage = !viaSwitch && (isStored(left) || isStored(right))
  const ready =
    !(offline && writesStorage) &&
    left !== null &&
    right !== null &&
    (adapter !== null || viaSwitch) &&
    tradeAvailability(left, right) === 'ok' &&
    isReady(left, switchKeysReady === true, viaSwitch) &&
    isReady(right, switchKeysReady === true, viaSwitch)

  const startTrade = async () => {
    if (!left || !right || !ready) return
    // GBA ↔ Switch is a live relay and writes nothing, so it needs no save adapter.
    const relay = viaSwitch
    const pkAdapter = adapter ?? ({} as NonNullable<typeof adapter>)
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setMessage(
      relay
        ? t('useTradeSession.startingLink')
        : t('useTradeSession.startingTrade')
    )
    setLastTrade(null)
    let storageChanged = false
    try {
      const writes = await runTrade(left, right, controller.signal, {
        adapter: pkAdapter,
        onEvent: (event) => {
          const status = statusForEvent(event)
          if (status) setMessage(status)
        },
        onCommitted: (writes) => {
          storageChanged = writes.length > 0
          setLastTrade(writes)
          setReload((value) => value + 1)
          setMessage(t('useTradeSession.tradeComplete'))
        },
      })
      if (relay) {
        setMessage(t('useTradeSession.linkStopped'))
        return
      }
      setLastTrade(writes)
      storageChanged = writes.length > 0
      setMessage(t('useTradeSession.tradeComplete'))
      // The selected slots changed; start over with fresh grids.
      setLeft(clearSelection)
      setRight(clearSelection)
      setReload((value) => value + 1)
    } catch (cause) {
      setMessage(describeError(cause))
    } finally {
      if (abortRef.current === controller) abortRef.current = null
      setBusy(false)
      if (storageChanged) onTraded?.()
    }
  }

  const cancelTrade = () => {
    abortRef.current?.abort()
    esp32TradeDevice.cancelTrade()
    gbLinkTradeDevice.cancelTrade()
    setMessage(
      viaSwitch
        ? t('useTradeSession.stoppingLink')
        : t('useTradeSession.cancellingTrade')
    )
  }

  const boxRef = useRef(initialBox)
  const handleBoxChange = useCallback((box: number) => {
    boxRef.current = box
  }, [])

  const handleBack = () => {
    if (!confirmLeave()) return
    onBack?.(boxRef.current)
  }

  /** Everything a side's panel needs except its visible name. */
  const sideProps = (name: SideName): Omit<TradeSidePanelProps, 'name'> => {
    const value = name === 'left' ? left : right
    const other = name === 'left' ? right : left
    const fromCabin =
      value?.device === 'save-backup' && value.gameId === initialGameId
    return {
      reload,
      value,
      initialBox: fromCabin ? initialBox : undefined,
      onBoxChange: fromCabin ? handleBoxChange : undefined,
      other,
      disabled: busy,
      keysReady: switchKeysReady,
      onKeysReady: setSwitchKeysReady,
      onSource: (side) => setSide(name, () => side),
      onGbaGame: (gbaGame) =>
        setSide(name, (side) =>
          side?.device === 'gb-link' ? { ...side, gbaGame } : side
        ),
      onSelection: (slot) => {
        if (!busy)
          setSide(name, (side) =>
            side?.device === 'save-backup' && 'box' in slot
              ? { ...side, slot }
              : side?.device === 'camp-site' && 'site' in slot
                ? { ...side, slot }
                : side
          )
      },
      onDeviceChange: () => setDeviceRevision((value) => value + 1),
      onMessage: setMessage,
    }
  }

  return {
    initialGameId,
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
    handleBack,
    sideProps,
  }
}
