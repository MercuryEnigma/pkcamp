import { boxLabel } from '../../services/i18n'
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PokemonNode, SaveGame } from '../../services/pkhex'
import type { Gen3GameId } from '../../services/saveLibrary'
import { CAMP_SITE_SIZE } from '../../services/storage'
import {
  activeStockSave,
  captureStockSave,
} from '../../services/storage/adventureAccess'
import { gbLinkTradeDevice } from '../../services/tradeDevice'
import { usePkHex } from '../context/PkHexContext'
import { useActiveGame } from '../context/useActiveGame'
import {
  isSamePosition,
  loadCampEntries,
  positionOf,
  type CampEntry,
  type CampPosition,
} from './campPositions'
import { getGameLabel } from './gameDisplay'
import { GbaSavePanel } from './GbaSavePanel'
import { StorageGrid } from './camp/StorageGrid'
import { assertSaveMatchesCabin } from './saveVersion'
import {
  storageErrorMessage,
  useSpriteResolver,
  useStorageOffline,
  useStorageProvider,
} from './useStorage'

const GENERATION = 3 as const

/** Box grid of one stored save backup. Selects exactly one Pokémon. */
export function SaveSelectionPanel({
  gameId,
  initialBox = 0,
  onBoxChange,
  reload,
  renderSource,
  disabled,
  onSelect,
}: {
  gameId: Gen3GameId
  /** Box to open first. */
  initialBox?: number
  onBoxChange?: (box: number) => void
  /** Changes after a completed trade: reload the save, keep the open box. */
  reload: number
  renderSource: (title?: string) => ReactNode
  disabled: boolean
  onSelect: (
    slot: { box: number; index: number; pk3: Uint8Array; adventureId?: string },
    pokemonName: string,
    pokemon: PokemonNode
  ) => void
}) {
  const { t } = useTranslation(['trade', 'common'] as const)

  const { adapter, loading: adapterLoading, error: adapterError } = usePkHex()
  const resolver = useSpriteResolver()
  const { provider, ready } = useStorageProvider()
  const active = useActiveGame()
  const offline = useStorageOffline()
  const [storedGame, setStoredGame] = useState<SaveGame | null>(null)
  const [boxIndex, setBoxIndex] = useState(initialBox)
  // Bumped after the player adds a backup here, to reload the save in place.
  const [refresh, setRefresh] = useState(0)
  const [storedAdventureId, setStoredAdventureId] = useState<
    string | undefined
  >()
  const [gbaReading, setGbaReading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  useEffect(() => {
    onBoxChange?.(boxIndex)
  }, [boxIndex, onBoxChange])
  // A selection only counts for the load it was made in.
  const [selection, setSelection] = useState<{
    box: number
    slot: number
    reload: number
  }>()
  const selected = selection?.reload === reload ? selection : undefined
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<string | null>(null)
  // A trade or backup upload can change what is stored independently of Camp.
  const matchesActiveSave =
    reload === 0 &&
    refresh === 0 &&
    active.provider === provider &&
    active.gameId === gameId &&
    active.adventure?.source.kind !== 'hack' &&
    !active.saveDirty
  const reuseActiveSave = matchesActiveSave && active.status === 'ready'
  const awaitingActiveSave = matchesActiveSave && active.status === 'loading'
  const game = reuseActiveSave ? active.save : storedGame

  // The loaded save stays rendered until its reload replaces it.
  const gameRef = useRef<SaveGame | null>(null)
  useEffect(() => () => gameRef.current?.dispose(), [])

  useEffect(() => {
    if (!adapter || !ready || reuseActiveSave || awaitingActiveSave) return
    let current = true
    activeStockSave(provider, gameId)
      .then((stored) => {
        if (!current) return
        const previous = gameRef.current
        const loaded = stored ? adapter.load(stored.bytes) : null
        try {
          if (loaded) assertSaveMatchesCabin(gameId, loaded)
        } catch (cause) {
          loaded?.dispose()
          throw cause
        }
        gameRef.current = loaded
        setStoredGame(loaded)
        setStoredAdventureId(stored?.adventureId)
        previous?.dispose()
        setMessage(null)
      })
      .catch((cause: unknown) => {
        if (current) setMessage(storageErrorMessage(cause))
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [
    adapter,
    gameId,
    provider,
    ready,
    reload,
    refresh,
    reuseActiveSave,
    awaitingActiveSave,
  ])

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !adapter) return
    try {
      const target = await captureStockSave(provider, gameId)
      const bytes = new Uint8Array(await file.arrayBuffer())
      const loaded = adapter.load(bytes)
      try {
        assertSaveMatchesCabin(gameId, loaded)
      } finally {
        loaded.dispose()
      }
      await target.write(bytes)
      setActionError(null)
      setRefresh((n) => n + 1)
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? storageErrorMessage(cause)
          : t('common:storage.unableToOpenThatBackup')
      )
    }
  }

  const fallback = (content: ReactNode) => (
    <>
      {renderSource()}
      <div className="trade-body">{content}</div>
    </>
  )
  if (adapterLoading || awaitingActiveSave || (!reuseActiveSave && loading))
    return fallback(
      <p className="camp-trade-note">
        {t('TradeSelectionPanels.loadingBackup')}
      </p>
    )
  if (adapterError) {
    return fallback(
      <p className="camp-trade-note">
        {t('TradeSelectionPanels.pkhexFailedToLoad', {
          message: adapterError.message,
        })}
      </p>
    )
  }
  if (message && !reuseActiveSave)
    return fallback(<p className="camp-trade-note">{message}</p>)
  if (!game || !adapter) {
    return fallback(
      <div className="camp-trade-empty">
        <p className="camp-trade-note">
          {t('TradeSelectionPanels.noBackupIsStoredYet', {
            value1: getGameLabel(gameId),
          })}
        </p>
        <div className="camp-transfer-group">
          <span className="camp-transfer-group-label">
            {t('common:storage.addASave')}
          </span>
          {gbLinkTradeDevice.supported && (
            <button
              type="button"
              className="camp-transfer-btn"
              disabled={gbaReading || offline}
              onClick={() => setGbaReading(true)}
            >
              {t('common:storage.fromGba')}
            </button>
          )}
          <label className="camp-transfer-btn">
            {t('common:storage.fromFile')}
            <input
              className="camp-file-input--hidden"
              type="file"
              accept=".sav"
              disabled={!adapter || offline}
              onChange={(event) => void handleUpload(event)}
            />
          </label>
        </div>
        {gbaReading && (
          <GbaSavePanel
            mode="read"
            gameId={gameId}
            onSave={() => {
              setGbaReading(false)
              setActionError(null)
              setRefresh((n) => n + 1)
            }}
            onClose={() => setGbaReading(false)}
          />
        )}
        {actionError && <p className="camp-trade-note">{actionError}</p>}
      </div>
    )
  }

  const box = game.boxes[boxIndex]
  const title = boxLabel(box.name, boxIndex)
  const cycle = (delta: number) =>
    setBoxIndex(
      (current) => (current + delta + game.boxes.length) % game.boxes.length
    )
  return (
    <StorageGrid
      label={t('TradeSelectionPanels.roomPosition', {
        current: boxIndex + 1,
        total: game.boxes.length,
      })}
      title={title}
      titleControl={renderSource(title)}
      source="save"
      gameId={gameId}
      resolver={resolver}
      slots={box.slots}
      onPrevious={() => cycle(-1)}
      onNext={() => cycle(1)}
      selection={(slot) => selected?.box === boxIndex && selected.slot === slot}
      onSlot={
        disabled
          ? undefined
          : (slot) => {
              const pokemon = box.slots[slot]
              if (!pokemon) return
              setSelection({ box: boxIndex, slot, reload })
              onSelect(
                {
                  adventureId: reuseActiveSave
                    ? active.adventure?.id
                    : storedAdventureId,
                  box: boxIndex,
                  index: slot,
                  pk3: adapter.exportPokemonFile(pokemon),
                },
                pokemon.nickname || `#${pokemon.species}`,
                pokemon
              )
            }
      }
    />
  )
}

/** Camp Sites grid. Selects exactly one Pokémon by position. */
export function CampSelectionPanel({
  reload,
  renderSource,
  disabled,
  onSelect,
}: {
  /** Changes after a completed trade: reload Camp Sites, keep the open site. */
  reload: number
  renderSource: (title?: string) => ReactNode
  disabled: boolean
  onSelect: (
    slot: { site: number; index: number; pk3: Uint8Array },
    pokemonName: string,
    pokemon: PokemonNode
  ) => void
}) {
  const { t } = useTranslation(['trade', 'common'] as const)

  const { adapter, loading: adapterLoading, error: adapterError } = usePkHex()
  const resolver = useSpriteResolver()
  const { provider, ready } = useStorageProvider()
  const [entries, setEntries] = useState<(CampEntry | null)[]>([])
  const [siteIndex, setSiteIndex] = useState(0)
  // A selection only counts for the load it was made in.
  const [selection, setSelection] = useState<{
    position: CampPosition
    reload: number
  }>()
  const selected = selection?.reload === reload ? selection.position : null
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!adapter || !ready) return
    let active = true
    provider
      .getCamp(GENERATION)
      .then((camp) => {
        if (!active) return
        setEntries(loadCampEntries(camp, adapter).entries)
        setMessage(null)
      })
      .catch((cause: unknown) => {
        if (active) setMessage(storageErrorMessage(cause))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [adapter, provider, ready, reload])

  const fallback = (content: ReactNode) => (
    <>
      {renderSource()}
      <div className="trade-body">{content}</div>
    </>
  )
  if (adapterLoading || loading)
    return fallback(
      <p className="camp-trade-note">
        {t('TradeSelectionPanels.loadingCampSites')}
      </p>
    )
  if (adapterError) {
    return fallback(
      <p className="camp-trade-note">
        {t('TradeSelectionPanels.pkhexFailedToLoad', {
          message: adapterError.message,
        })}
      </p>
    )
  }
  if (message) return fallback(<p className="camp-trade-note">{message}</p>)
  if (!adapter || entries.every((entry) => entry === null)) {
    return fallback(
      <p className="camp-trade-note">{t('common:storage.campIsEmpty')}</p>
    )
  }

  const siteCount = Math.max(1, Math.ceil(entries.length / CAMP_SITE_SIZE))
  const visible = entries.slice(
    siteIndex * CAMP_SITE_SIZE,
    (siteIndex + 1) * CAMP_SITE_SIZE
  )

  const title = t('TradeSelectionPanels.campSitePosition', {
    current: siteIndex + 1,
    total: siteCount,
  })
  const cycle = (delta: number) =>
    setSiteIndex((current) => (current + delta + siteCount) % siteCount)
  return (
    <StorageGrid
      label={t('TradeSelectionPanels.chooseOneCamper')}
      title={title}
      titleControl={renderSource(title)}
      source="camp"
      resolver={resolver}
      slots={visible.map((entry) => entry?.pokemon ?? null)}
      onPrevious={() => cycle(-1)}
      onNext={() => cycle(1)}
      selection={(index) =>
        isSamePosition(positionOf(siteIndex * CAMP_SITE_SIZE + index), selected)
      }
      onSlot={
        disabled
          ? undefined
          : (index) => {
              const entry = visible[index]
              if (!entry) return
              const position = positionOf(siteIndex * CAMP_SITE_SIZE + index)
              setSelection({ position, reload })
              onSelect(
                { ...position, pk3: entry.file.bytes.slice() },
                entry.pokemon.nickname || `#${entry.pokemon.species}`,
                entry.pokemon
              )
            }
      }
    />
  )
}
