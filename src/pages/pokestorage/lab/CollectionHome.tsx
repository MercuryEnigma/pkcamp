import { formatNumber } from '../../../services/i18n/format'
import { collectionDisplay } from './collectionDisplay'
import { useTranslation } from 'react-i18next'
import type { SpriteResolver } from '../../../services/sprites'
import type { StoredCollectionResult } from '../../../services/storage'
import { resolveSpriteDisplay, spriteDisplayImageSrc } from '../spriteDisplay'
import type { CollectionDefinition } from './collectionTypes'
import { registeredCount } from './collectionTypes'
import { displayTraits, entrySpriteRequest } from './entryDisplay'
import { PcScreenHeader } from './PcScreenHeader'

/** A progress bar for registered / total. */
export function PcMeter({
  value,
  total,
  label,
}: {
  value: number
  total: number
  label: string
}) {
  return (
    <div
      className="pc-meter"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={value}
    >
      <span style={{ width: `${total ? (value / total) * 100 : 0}%` }} />
    </div>
  )
}

/** Screen 1: the research summary and one tile per added collection. */
export function CollectionHome({
  definitions,
  results,
  registered,
  total,
  scanning,
  firstEntryIds,
  resolver,
  available,
  onOpen,
  onAdd,
  onNew,
}: {
  /** The added collections, in display order. */
  definitions: readonly CollectionDefinition[]
  results: Readonly<Record<string, StoredCollectionResult | null>>
  registered: number
  total: number
  scanning: boolean
  /** Each collection's first entry id, for its tile's sprite. */
  firstEntryIds: Readonly<Record<string, string | undefined>>
  resolver: SpriteResolver
  /** Collections that exist but are not added to the Pokédex yet. */
  available: readonly CollectionDefinition[]
  onOpen: (id: string) => void
  onAdd: (id: string) => void
  onNew: () => void
}) {
  const { t } = useTranslation(['collections', 'common'] as const)

  return (
    <div className="pc-screen-body pc-collection-home">
      <PcScreenHeader
        title={t('researchSystem')}
        caption={t('CollectionHome.researchProgress')}
        readout={
          <p className="pc-count" aria-live="polite">
            <strong>
              {t('common:format.progress', {
                completed: formatNumber(registered),
                total: formatNumber(total),
              })}
            </strong>
            <span className="pc-label">{t('registered')}</span>
          </p>
        }
      >
        <PcMeter value={registered} total={total} label={t('registered')} />
      </PcScreenHeader>
      <div className="pc-collection-list">
        {scanning && (
          <p className="pc-empty" role="status">
            {t('CollectionGrid.scanning')}
          </p>
        )}
        <h3 className="pc-label">{t('common:storage.collections')}</h3>
        <ul className="pc-tiles">
          {definitions.map((definition) => {
            const result = results[definition.id]
            const registered = result ? registeredCount(result) : 0
            const total =
              result?.total ?? Object.keys(definition.pokemon).length
            const first = firstEntryIds[definition.id]
            const constraints = first ? definition.pokemon[first] : undefined
            return (
              <li key={definition.id}>
                <button
                  type="button"
                  className="pc-tile"
                  onClick={() => onOpen(definition.id)}
                >
                  {first && constraints && (
                    <img
                      src={spriteDisplayImageSrc(
                        resolveSpriteDisplay(
                          resolver,
                          entrySpriteRequest(
                            first,
                            displayTraits(
                              constraints,
                              result?.entries[first]?.lastKnown
                            )
                          )
                        )
                      )}
                      alt=""
                      loading="lazy"
                    />
                  )}
                  <span className="pc-tile-text">
                    <strong>{collectionDisplay(definition).name}</strong>
                    <span>
                      {result
                        ? t('CollectionHome.registrationProgress', {
                            registered: registered,
                            total: total,
                          })
                        : '—'}
                    </span>
                    <PcMeter
                      value={registered}
                      total={total}
                      label={t('CollectionHome.registered2', {
                        name: collectionDisplay(definition).name,
                      })}
                    />
                  </span>
                </button>
              </li>
            )
          })}
          <li>
            <button
              type="button"
              className="pc-tile pc-tile--new"
              onClick={onNew}
            >
              {t('CollectionHome.newCollection')}
            </button>
          </li>
        </ul>
        {available.length > 0 && (
          <>
            <h3 className="pc-label">{t('CollectionHome.availableToAdd')}</h3>
            <ul className="pc-tiles">
              {available.map((definition) => (
                <li key={definition.id}>
                  <button
                    type="button"
                    className="pc-tile pc-tile--available"
                    onClick={() => onAdd(definition.id)}
                  >
                    <strong>{collectionDisplay(definition).name}</strong>
                    <span className="pc-label">{t('CollectionHome.add')}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
