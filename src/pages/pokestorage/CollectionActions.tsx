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

/** The page draft's view of one Pokémon's memberships, or null without one. */
function useMembership(identity: PokemonIdentity) {
  const draft = useCollectionDraft()
  const [error, setError] = useState(false)
  const definitions = draft?.view.definitions ?? []
  const favorites = definitions.find((d) => d.id === FAVORITES_ID)
  if (!draft?.view.provider || !favorites) return null
  function run(action: () => void) {
    setError(false)
    try {
      action()
    } catch {
      setError(true)
    }
  }
  return {
    draft,
    favorites,
    custom: definitions.filter((d) => !isBuiltInId(d.id)),
    busy: draft.saving,
    incomplete:
      identity.metLocation === undefined || identity.metLevel === undefined,
    error,
    clearError: () => setError(false),
    run,
    toggle: (id: string, include: boolean) =>
      run(() => draft.setMember(id, identity, include)),
  }
}

/**
 * Star and collection checklist for one Pokémon, inside a page's draft. The
 * checklist opens in a dialog unless `onOpenList` shows it elsewhere.
 */
export function CollectionActions({
  identity,
  onOpenList,
}: {
  identity: PokemonIdentity
  onOpenList?: () => void
}) {
  const { t } = useTranslation(['collections', 'common'])
  const membership = useMembership(identity)
  const [open, setOpen] = useState(false)
  if (!membership) return null
  const { favorites, custom, busy, incomplete, error, toggle } = membership
  const memberships = custom
    .filter((d) => memberEntry(d, identity) !== undefined)
    .map((d) => d.name)
    .join(', ')
  const starred = memberEntry(favorites, identity) !== undefined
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
        className="collection-actions-list"
        aria-label={t('common:storage.collections')}
        title={t('common:storage.collections')}
        aria-haspopup={onOpenList ? undefined : 'dialog'}
        onClick={() => {
          membership.clearError()
          if (onOpenList) onOpenList()
          else setOpen(true)
        }}
      >
        {memberships ? '+' : t('common:storage.collections')}
      </button>
      {error && <span role="alert">{t('updateError')}</span>}
      {open && (
        <StorageDialog
          title={t('common:storage.collections')}
          onClose={() => setOpen(false)}
        >
          <CollectionMembership identity={identity} />
        </StorageDialog>
      )}
    </div>
  )
}

/** Every collection as a checkbox for one Pokémon, and a form to start one. */
export function CollectionMembership({
  identity,
}: {
  identity: PokemonIdentity
}) {
  const { t } = useTranslation(['collections', 'common'])
  const membership = useMembership(identity)
  const [name, setName] = useState('')
  if (!membership) return null
  const { draft, favorites, custom, busy, incomplete, error, run, toggle } =
    membership
  return (
    <div className="membership-list">
      {incomplete && <p>{t('rescan')}</p>}
      {[favorites, ...custom].map((d) => (
        <label key={d.id}>
          <input
            type="checkbox"
            disabled={
              busy || (incomplete && memberEntry(d, identity) === undefined)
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
        <button type="submit" disabled={busy || incomplete || !name.trim()}>
          {t('CollectionHome.newCollection')}
        </button>
      </form>
      {error && <p role="alert">{t('updateError')}</p>}
    </div>
  )
}
