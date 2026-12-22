import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { activeGame } from '../../../services/activeGame'
import { collections } from '../../../services/collections'
import { ROSTER, type Gen3GameId } from '../../../services/saveLibrary'
import type { AdventureListing } from '../../../services/storage/adventureStore'
import { usePkHex } from '../../context/PkHexContext'
import { useConfirmNavigation } from '../navigationGuard'
import { storageErrorMessage, useStorageProvider } from '../useStorage'
import { getGameLabel } from '../gameDisplay'
import { downloadFile } from './downloadFile'

const GAMES = ROSTER[3] as readonly Gen3GameId[]

export function AdventureSettings({ current }: { current: Gen3GameId | null }) {
  const { t } = useTranslation('arcade')
  const gameSelectId = useId()
  const adventureSelectId = useId()
  const { provider, ready } = useStorageProvider()
  const { adapter } = usePkHex()
  const confirm = useConfirmNavigation()
  const [gameId, setGameId] = useState(current ?? GAMES[0])
  const [listing, setListing] = useState<AdventureListing | null>(null)
  const [selection, setSelection] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const store = provider.adventures
  const row = listing?.adventures.find(
    (adventure) => adventure.id === selection
  )

  useEffect(() => {
    if (!ready || !store) return
    let live = true
    store
      .list(gameId)
      .then((result) => {
        if (!live) return
        setListing(result)
        setSelection(result.activeId)
      })
      .catch((cause) => {
        if (live) setError(storageErrorMessage(cause))
      })
    return () => {
      live = false
    }
  }, [gameId, ready, store])

  async function apply() {
    if (!store || !selection || busy || !confirm()) return
    const snapshot = activeGame.getSnapshot()
    if (
      snapshot.dirty &&
      snapshot.gameId === gameId &&
      !window.confirm(t('adventures.discardDraft'))
    )
      return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await store.setActive({ gameId, adventureId: selection })
      if (
        adapter &&
        snapshot.provider === provider &&
        snapshot.gameId === gameId
      ) {
        await activeGame.select(gameId, provider, adapter, selection)
      }
      if (snapshot.gameId !== gameId)
        void collections.refreshSource(provider, gameId)
      setListing((previous) => previous && { ...previous, activeId: selection })
      setMessage(t('adventures.isActive'))
    } catch (cause) {
      setError(storageErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function manage(action: 'download' | 'restore') {
    if (!store || !row || !row.save || busy) return
    const ref = { gameId, adventureId: row.id }
    const name = row.name || t('adventures.original')
    if (
      action === 'restore' &&
      (!confirm() || !window.confirm(t('adventures.confirmRestore', { name })))
    )
      return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      if (action === 'download') {
        const saved = await store.getSave(ref)
        if (saved)
          downloadFile(saved.bytes, `${name.replace(/[/\\]/g, '-')}.sav`)
      } else {
        const restored = await store.restorePrevious(ref, row.save.id)
        if (!restored) {
          setMessage(t('adventures.noPrevious'))
          return
        }
        setListing(await store.list(gameId))
        const snapshot = activeGame.getSnapshot()
        if (
          adapter &&
          snapshot.gameId === gameId &&
          snapshot.adventure?.id === row.id &&
          snapshot.provider === provider &&
          !snapshot.dirty
        )
          await activeGame.select(gameId, provider, adapter, row.id, true)
        setMessage(t('adventures.restored'))
      }
    } catch (cause) {
      setError(storageErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="lab-settings-module lab-adventure-settings">
      <h3>{t('adventures.settingsTitle')}</h3>
      <p>{t('adventures.settingsNote')}</p>
      <label className="camp-settings-field" htmlFor={gameSelectId}>
        <span>{t('adventures.game')}</span>
        <select
          className="camp-select"
          id={gameSelectId}
          value={gameId}
          disabled={busy}
          onChange={(event) => {
            const value = GAMES.find((game) => game === event.target.value)
            if (!value) return
            setListing(null)
            setMessage(null)
            setError(null)
            setGameId(value)
          }}
        >
          {GAMES.map((game) => (
            <option key={game} value={game}>
              {getGameLabel(game)}
            </option>
          ))}
        </select>
      </label>
      <label className="camp-settings-field" htmlFor={adventureSelectId}>
        <span>{t('adventures.adventure')}</span>
        <select
          className="camp-select"
          id={adventureSelectId}
          value={selection}
          disabled={!listing || busy}
          onChange={(event) => {
            setSelection(event.target.value)
            setMessage(null)
          }}
        >
          {listing?.adventures.map((row) => (
            <option key={row.id} value={row.id}>
                {row.name || t('adventures.original')}
                {row.save?.trainer ? ` · ${row.save.trainer}` : ''}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="camp-upload-btn camp-upload-btn--primary"
        disabled={!listing || busy || selection === listing.activeId}
        onClick={() => void apply()}
      >
        {t('adventures.setActive')}
      </button>
      {row?.save && (
        <div className="camp-local-actions">
          <button
            type="button"
            className="camp-upload-btn"
            disabled={busy}
            onClick={() => void manage('download')}
          >
            {t('actions.downloadSav')}
          </button>
          <button
            type="button"
            className="camp-upload-btn"
            disabled={busy}
            onClick={() => void manage('restore')}
          >
            {t('adventures.restorePrevious')}
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
