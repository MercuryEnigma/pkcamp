import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import {
  collections,
  type CollectionsSnapshot,
} from '../../../services/collections'
import {
  NO_EDITS,
  type CollectionEdits,
} from '../../../services/collections/edits'
import { storageErrorMessage } from '../useStorage'
import { isBuiltInId } from './builtInCollections'
import { collectionDisplay } from './collectionDisplay'
import type { CollectionDefinition } from './collectionTypes'
import { validateCollection } from './validateCollection'

/**
 * File validation, confirmation prompts, and feedback for collection actions.
 * `edits` are the calling page's unsaved collection edits.
 */
export function useLabData(
  { provider, definitions }: CollectionsSnapshot,
  edits: CollectionEdits = NO_EDITS
) {
  const { t } = useTranslation(['lab', 'common', 'collections'] as const)
  const [errors, setErrors] = useState<string[]>([])

  /** Validates and stores a file; resolves to the new id, or null if rejected. */
  async function upload(file: File): Promise<string | null> {
    setErrors([])
    if (!provider) return null
    let json: unknown
    try {
      json = JSON.parse(await file.text())
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause)
      setErrors([
        t('useLabData.isNotValidJson', { name: file.name, reason: reason }),
      ])
      return null
    }
    const result = validateCollection(json)
    if (!result.ok) {
      setErrors(result.errors)
      return null
    }
    const { definition } = result
    if (isBuiltInId(definition.id)) {
      setErrors([
        t('useLabData.idIsABuiltInCollectionAndCannotBeReplaced', {
          id: definition.id,
        }),
      ])
      return null
    }
    if (edits.changed.has(definition.id) || edits.removed.has(definition.id)) {
      setErrors([t('collections:saveFirst')])
      return null
    }
    const exists = definitions.some((c) => c.id === definition.id)
    if (
      exists &&
      !window.confirm(
        t('useLabData.replaceTheUploadedCollection', { id: definition.id })
      )
    ) {
      return null
    }
    try {
      await collections.saveDefinition(provider, definition)
    } catch (cause) {
      setErrors([
        t('useLabData.wasNotSaved', {
          name: file.name,
          value2: storageErrorMessage(cause),
        }),
      ])
      return null
    }
    return definition.id
  }

  async function clearHistory(
    definition: CollectionDefinition
  ): Promise<boolean> {
    if (
      !provider ||
      !window.confirm(
        t('useLabData.clearTheSavedHistoryOfEntriesNoLongerInA', {
          name: collectionDisplay(definition).name,
        })
      )
    )
      return false

    setErrors([])
    try {
      await collections.resetHistory(provider, definition.id)
      return true
    } catch (cause) {
      setErrors([
        t('useLabData.notCleared', { value1: storageErrorMessage(cause) }),
      ])
      return false
    }
  }

  async function removeAll(): Promise<boolean> {
    if (
      !provider ||
      !window.confirm(
        t('useLabData.deleteAllUploadedCollectionsAndClearTheSavedHistoryOf')
      )
    )
      return false

    setErrors([])
    try {
      const failures = await collections.removeAll(provider)
      setErrors(
        failures.map(({ id, error }) => {
          const definition = definitions.find((item) => item.id === id)
          const name = definition ? collectionDisplay(definition).name : id
          const failure = t('useLabData.collectionFailure', {
            name,
            value2: error,
          })
          return t('useLabData.notDeleted', { f: failure })
        })
      )
      return failures.length === 0
    } catch (cause) {
      setErrors([t('useLabData.notDeleted', { f: storageErrorMessage(cause) })])
      return false
    }
  }

  return { errors, upload, clearHistory, removeAll }
}
