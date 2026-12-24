import { formatNumber } from '../../../services/i18n/format'
import { collectionDisplay } from './collectionDisplay'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { collections } from '../../../services/collections'
import { useCollections } from '../../context/useCollections'
import { useNavigationGuard } from '../navigationGuard'
import { useCollectionEdits } from '../useCollectionEdits'
import { storageErrorMessage } from '../useStorage'
import { isBuiltInId } from './builtInCollections'
import { registeredCount, type CollectionDefinition } from './collectionTypes'
import { useLabData } from './useLabData'

/**
 * The Lab's collection data in active storage, as a table: uploaded
 * collections can be deleted; built-ins stay, but their saved history can be
 * cleared. A Delete waits in this table's draft until Save, like every other
 * collection edit. Clearing history and deleting everything apply at once,
 * behind their confirmations; deleting everything sits in its own danger row.
 */
export function LabCollectionData({ offline }: { offline: boolean }) {
  const { t } = useTranslation([
    'collections',
    'common',
    'camp',
    'lab',
  ] as const)

  // Rows list saved collections; pending deletes are marked, not hidden.
  const state = useCollections()
  const edits = useCollectionEdits()
  useNavigationGuard(
    edits.dirty,
    t('camp:CampPage.youHaveUnsavedChangesLeaveWithoutSavingThem')
  )
  const ready = state.definitions.length > 0
  const { errors, clearHistory, removeAll } = useLabData(state)
  const [message, setMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const locked = busy || offline || edits.saving

  const run = async (action: () => Promise<boolean>, done: string) => {
    setBusy(true)
    setMessage(null)
    try {
      if (await action()) setMessage(done)
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    setMessage(null)
    setSaveError(null)
    try {
      await edits.save()
      setMessage(t('camp:CampPage.saved'))
    } catch (cause) {
      setSaveError(
        t('lab:useLabData.notRemoved', { value1: storageErrorMessage(cause) })
      )
    }
  }
  const row = (definition: CollectionDefinition) => {
    const name = collectionDisplay(definition).name
    const uploaded = !isBuiltInId(definition.id)
    const removed = edits.edits.removed.has(definition.id)
    const result = state.results[definition.id]
    return (
      <tr key={definition.id} data-removed={removed || undefined}>
        <th scope="row">{name}</th>
        <td className="lab-data-type">
          {uploaded
            ? t('LabCollectionData.uploaded')
            : t('LabCollectionData.builtIn')}
        </td>
        <td className="lab-data-progress">
          {removed
            ? t('LabCollectionData.deletedOnSave')
            : t('common:format.progress', {
                completed: formatNumber(result ? registeredCount(result) : 0),
                total: formatNumber(
                  result?.total ?? Object.keys(definition.pokemon).length
                ),
              })}
        </td>
        <td className="lab-data-action">
          <button
            type="button"
            className="lab-data-action-btn"
            disabled={locked}
            onClick={() => {
              if (!uploaded)
                void run(
                  () => clearHistory(definition),
                  t('LabCollectionData.historyCleared', { name })
                )
              else if (removed) edits.restore(definition.id)
              else edits.remove(definition.id)
            }}
          >
            {!uploaded
              ? t('LabCollectionData.clearHistory')
              : removed
                ? t('common:actions.undo')
                : t('common:actions.delete')}
          </button>
        </td>
      </tr>
    )
  }

  return (
    <>
      <section
        className="lab-collections-module lab-settings-module"
        aria-labelledby="lab-collections-title"
      >
        <h3 id="lab-collections-title">
          {t('LabCollectionData.pokeDexCollections')}
        </h3>
        {ready ? (
          // Scrolls sideways only if long uploaded names outgrow the module.
          <div className="lab-data-scroll">
            <table className="lab-data-table">
              <thead>
                <tr>
                  <th scope="col">{t('LabCollectionData.collection')}</th>
                  <th scope="col" className="lab-data-type">
                    {t('common:pokemon.type')}
                  </th>
                  <th scope="col">{t('registered')}</th>
                  <th scope="col">
                    <span className="lab-visually-hidden">
                      {t('LabCollectionData.actions')}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>{state.definitions.map(row)}</tbody>
            </table>
          </div>
        ) : (
          !state.error && (
            <p className="lab-note" role="status">
              {t('LabCollectionData.loadingCollections')}
            </p>
          )
        )}
        {ready && edits.dirty && (
          <div className="lab-data-pending">
            <button
              type="button"
              className="camp-upload-btn"
              disabled={edits.saving}
              onClick={edits.discard}
            >
              {t('common:actions.discard')}
            </button>
            <button
              type="button"
              className="camp-upload-btn camp-upload-btn--primary"
              disabled={edits.saving || offline}
              onClick={() => void save()}
            >
              {edits.saving
                ? t('common:actions.saving')
                : t('common:actions.save')}
            </button>
          </div>
        )}
        {saveError && edits.dirty && (
          <p className="lab-warning" role="alert">
            {saveError}
          </p>
        )}
        {state.error && (
          <p className="lab-warning" role="alert">
            {state.error.message}{' '}
            <button type="button" onClick={() => void collections.retry()}>
              {t('common:actions.retry')}
            </button>
          </p>
        )}
        {errors.length > 0 && (
          <div className="lab-warning" role="alert">
            <ul>
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}
        {message && (
          <p className="lab-data-message" role="status">
            {message}
          </p>
        )}
      </section>
      <div className="lab-danger-zone">
        <p>{t('LabCollectionData.deleteAllHelp')}</p>
        <button
          type="button"
          className="lab-danger-btn"
          disabled={!ready || locked}
          onClick={() =>
            void run(async () => {
              // Nothing is left for a pending Delete to remove.
              const done = await removeAll()
              if (done) edits.discard()
              return done
            }, t('LabCollectionData.allCollectionDataDeleted'))
          }
        >
          {t('LabCollectionData.deleteAllCollections')}
        </button>
      </div>
    </>
  )
}
