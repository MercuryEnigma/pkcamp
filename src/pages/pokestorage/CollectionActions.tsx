import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  memberEntry,
  type PokemonIdentity,
} from '../../services/collections/identity'
import { FAVORITES_ID, isBuiltInId } from './lab/builtInCollections'
import { collectionDisplay } from './lab/collectionDisplay'
import { StorageDialog } from './camp/StorageDialog'
import { useCollectionDraft } from './useCollectionEdits'
import './collectionActions.css'

/** Star and collection checklist for one Pokémon, inside a page's draft. */
export function CollectionActions({ identity }: { identity: PokemonIdentity }) {
  const { t } = useTranslation(['collections', 'common'])
  const draft = useCollectionDraft()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  const [name, setName] = useState('')
  const definitions = draft?.view.definitions ?? []
  const favorites = definitions.find((d) => d.id === FAVORITES_ID)
  if (!draft?.view.provider || !favorites) return null
  const busy = draft.saving
  const incomplete =
    identity.metLocation === undefined || identity.metLevel === undefined
  const custom = definitions.filter((d) => !isBuiltInId(d.id))
  const memberships = custom
    .filter((d) => memberEntry(d, identity) !== undefined)
    .map((d) => d.name)
    .join(', ')
  const starred = memberEntry(favorites, identity) !== undefined
  function run(action: () => void) {
    setError(false)
    try {
      action()
    } catch {
      setError(true)
    }
  }
  const toggle = (id: string, include: boolean) =>
    run(() => draft.setMember(id, identity, include))
  function close() {
    setOpen(false)
    setName('')
    setError(false)
  }
  return (
    <div className="collection-actions">
      <button
        type="button"
        aria-label={t('favorites')}
        title={t('favorites')}
        disabled={busy || (incomplete && !starred)}
        aria-pressed={starred}
        onClick={() => toggle(FAVORITES_ID, !starred)}
      >
        {starred ? '★' : '☆'}
      </button>
      {memberships && (
        <span className="collection-memberships" title={memberships}>
          {memberships}
        </span>
      )}
      <button
        type="button"
        aria-label={t('common:storage.collections')}
        title={t('common:storage.collections')}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {memberships ? '+' : t('common:storage.collections')}
      </button>
      {!open && error && <span role="alert">{t('updateError')}</span>}
      {open && (
        <StorageDialog title={t('common:storage.collections')} onClose={close}>
          <div className="membership-list">
            {incomplete && <p>{t('rescan')}</p>}
            {[favorites, ...custom].map((d) => (
              <label key={d.id}>
                <input
                  type="checkbox"
                  disabled={
                    busy ||
                    (incomplete && memberEntry(d, identity) === undefined)
                  }
                  checked={memberEntry(d, identity) !== undefined}
                  onChange={(e) => toggle(d.id, e.currentTarget.checked)}
                />
                {collectionDisplay(d).name}
              </label>
            ))}
            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (!name.trim() || busy || incomplete) return
                run(() => {
                  draft.create(name, identity)
                  setName('')
                })
              }}
            >
              <input
                type="text"
                value={name}
                disabled={busy}
                aria-label={t('collectionName')}
                placeholder={t('collectionName')}
                onChange={(e) => setName(e.target.value)}
              />
              <button
                type="submit"
                disabled={busy || incomplete || !name.trim()}
              >
                {t('CollectionHome.newCollection')}
              </button>
            </form>
            {error && <p role="alert">{t('updateError')}</p>}
          </div>
        </StorageDialog>
      )}
    </div>
  )
}
