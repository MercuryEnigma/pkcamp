import { formatNumber } from '../../../services/i18n/format'
import { collectionDisplay } from './collectionDisplay'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { collections } from '../../../services/collections'
import { useCollections } from '../../context/useCollections'
import { isBuiltInId } from './builtInCollections'
import { registeredCount, type CollectionDefinition } from './collectionTypes'
import { useLabData } from './useLabData'

/**
 * The Lab's collection data in active storage, as a table: uploaded
 * collections can be deleted; built-ins stay, but their saved history can be
 * cleared. Deleting everything sits apart, in its own danger row.
 */
export function LabCollectionData({ offline }: { offline: boolean }) {
  const { t } = useTranslation(['collections', 'common'] as const)

  const state = useCollections()
  const ready = state.definitions.length > 0
  const { errors, remove, clearHistory, removeAll } = useLabData(state)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<boolean>, done: string) => {
    setBusy(true)
    setMessage(null)
    try {
      if (await action()) setMessage(done)
    } finally {
      setBusy(false)
    }
  }
  const row = (definition: CollectionDefinition) => {
    const name = collectionDisplay(definition).name
    const uploaded = !isBuiltInId(definition.id)
    const result = state.results[definition.id]
    return (
      <tr key={definition.id}>
        <th scope="row">{name}</th>
        <td className="lab-data-type">
          {uploaded
            ? t('LabCollectionData.uploaded')
            : t('LabCollectionData.builtIn')}
        </td>
        <td className="lab-data-progress">
          {t('common:format.progress', {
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
            disabled={busy || offline}
            onClick={() =>
              void (uploaded
                ? run(
                    () => remove(definition),
                    t('LabCollectionData.deleted', { name })
                  )
                : run(
                    () => clearHistory(definition),
                    t('LabCollectionData.historyCleared', { name })
                  ))
            }
          >
            {uploaded
              ? t('common:actions.delete')
              : t('LabCollectionData.clearHistory')}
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
                    {t('LabCollectionData.type')}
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
          disabled={!ready || busy || offline}
          onClick={() =>
            void run(removeAll, t('LabCollectionData.allCollectionDataDeleted'))
          }
        >
          {t('LabCollectionData.deleteAllCollections')}
        </button>
      </div>
    </>
  )
}
