import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { activeGame } from '../../../services/activeGame'
import { collections } from '../../../services/collections'
import { ROSTER, type Gen3GameId } from '../../../services/saveLibrary'
import type { Adventure } from '../../../services/storage/adventureStore'
import { useAdventureSelection } from '../../context/useAdventureSelection'
import { useConfirmNavigation } from '../navigationGuard'
import { storageErrorMessage, useStorageProvider } from '../useStorage'
import { getGameLabel } from '../gameDisplay'
import { AdventureList } from '../AdventureList'
import { downloadFile } from './downloadFile'

const GAMES = ROSTER[3] as readonly Gen3GameId[]

export function AdventureSettings({ current }: { current: Gen3GameId | null }) {
  const { t } = useTranslation(['arcade', 'common'] as const)
  const gameSelectId = useId()
  const { provider, ready } = useStorageProvider()
  const confirm = useConfirmNavigation()
  const [gameId, setGameId] = useState(current ?? GAMES[0])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const store = provider.adventures
  const selectionService = ready ? store?.selection(gameId) : undefined
  const { listing, error: loadError } = useAdventureSelection(selectionService)

  async function apply(selection: string) {
    if (!selectionService || !selection || busy || !confirm()) return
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
      await selectionService.select(selection)
      if (
        snapshot.dirty &&
        snapshot.gameId === gameId &&
        activeGame.getSnapshot() === snapshot
      )
        activeGame.discardDraft()
      if (snapshot.gameId !== gameId)
        void collections.refreshSource(provider, gameId)
      setMessage(t('adventures.isActive'))
    } catch (cause) {
      setError(storageErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function manage(row: Adventure, action: 'download' | 'restore') {
    if (!store || !row || !row.save || busy) return
    const ref = { gameId, adventureId: row.id }
    const name = row.save.trainer || row.name || t('adventures.original')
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
      <h3>{t('common:storage.adventures')}</h3>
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
      {!listing && !error && !loadError && (
        <p role="status">{t('adventures.loading')}</p>
      )}
      {listing && (
        <section
          className="lab-adventure-list"
          aria-label={t('adventures.adventure')}
        >
          {!listing.adventures.some((row) => row.save) && (
            <p>{t('adventures.empty')}</p>
          )}
          <AdventureList
            game={getGameLabel(gameId)}
            rows={listing.adventures.filter((row) => row.save)}
            activeId={listing.activeId}
            actions={(row, active) => (
              <div className="lab-adventure-actions">
                {!active && (
                  <button
                    type="button"
                    className="camp-upload-btn camp-upload-btn--primary"
                    disabled={busy}
                    onClick={() => void apply(row.id)}
                  >
                    {t('adventures.setActive')}
                  </button>
                )}
                {row.save && (
                  <>
                    <button
                      type="button"
                      className="camp-upload-btn"
                      disabled={busy}
                      onClick={() => void manage(row, 'download')}
                    >
                      {t('common:actions.downloadSave')}
                    </button>
                    <button
                      type="button"
                      className="camp-upload-btn"
                      disabled={busy}
                      onClick={() => void manage(row, 'restore')}
                    >
                      {t('adventures.restorePrevious')}
                    </button>
                  </>
                )}
              </div>
            )}
          />
        </section>
      )}
      {message && <p role="status">{message}</p>}
      {(error || loadError) && (
        <p role="alert">{error ?? storageErrorMessage(loadError)}</p>
      )}
    </section>
  )
}
