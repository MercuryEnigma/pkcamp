import { collectionDisplay } from './collectionDisplay'
import { useTranslation } from 'react-i18next'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SpriteResolver } from '../../../services/sprites'
import type {
  StoredCollectionMatch,
  StoredCollectionResult,
} from '../../../services/storage'
import { OptionGroup } from '../../hub/OptionGroup'
import { DexTile } from '../guide/DexTile'
import { resolveSpriteDisplay } from '../spriteDisplay'
import type { CollectionDefinition } from './collectionTypes'
import { PcMeter } from './CollectionHome'
import type { EntryFilterField } from './entryFilter'
import {
  getStatusFilters,
  collectionEntryLabel,
  entryDexNumber,
  displayTraits,
  entrySpriteRequest,
  type StatusFilter,
} from './entryDisplay'
import { PcScreenHeader } from './PcScreenHeader'

/** Screen 2: one collection's entries as a searchable grid of tiles. */
export function CollectionGrid({
  definition,
  rows,
  entries,
  canOpen,
  registered,
  total,
  selectedId,
  query,
  filter,
  scanning,
  resolver,
  initialScroll,
  restoreKey,
  onScrollChange,
  onQuery,
  onFilter,
  onSelect,
  filters,
  onClearFilter,
  onBack,
}: {
  definition: CollectionDefinition
  /** Entry ids after search and filter. */
  rows: readonly string[]
  entries?: StoredCollectionResult['entries']
  /** Whether a match can be opened in Camp: the entry is Visiting. */
  canOpen: (match: StoredCollectionMatch) => boolean
  registered: number
  total: number
  selectedId: string | null
  query: string
  filter: StatusFilter
  scanning: boolean
  resolver: SpriteResolver
  initialScroll: number
  /** Changes when the scroll position must be restored again. */
  restoreKey: number
  /** Remembers the scroll position when the grid goes away. */
  onScrollChange: (scrollTop: number) => void
  onQuery: (query: string) => void
  onFilter: (filter: StatusFilter) => void
  onSelect: (id: string) => void
  /** The filters from the Filters screen in effect. */
  filters: readonly { field: EntryFilterField; label: string }[]
  onClearFilter: (field: EntryFilterField) => void
  onBack: () => void
}) {
  const { t } = useTranslation(['collections', 'common'] as const)
  const [searchFocused, setSearchFocused] = useState(false)
  const statusOptions = getStatusFilters()

  const list = useRef<HTMLUListElement>(null)
  const scroll = useRef(initialScroll)
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = scroll.current
  }, [restoreKey])
  useEffect(() => () => onScrollChange(scroll.current), [onScrollChange])

  return (
    <div className="pc-screen-body pc-collection-grid">
      <PcScreenHeader
        back={{ label: t('CollectionGrid.collections'), onClick: onBack }}
        title={collectionDisplay(definition).name}
        readout={
          <p className="pc-count" aria-live="polite">
            <strong>
              {registered} / {total}
            </strong>
            <span className="pc-label">{t('registered')}</span>
          </p>
        }
      >
        <PcMeter value={registered} total={total} label={t('registered')} />
      </PcScreenHeader>
      <div
        className="pc-filters"
        data-search-focused={searchFocused}
        onBlur={(event) => {
          const next = event.relatedTarget
          if (
            !(next instanceof HTMLElement) ||
            !event.currentTarget.contains(next) ||
            !next.matches('input, .option-group button')
          ) {
            setSearchFocused(false)
          }
        }}
        onMouseDown={(event) => {
          if (
            event.target instanceof HTMLElement &&
            event.target.closest('.option-group button') &&
            window.matchMedia('(max-width: 42rem)').matches
          ) {
            // Keep the search focused so the option stays visible until click.
            event.preventDefault()
          }
        }}
      >
        <input
          type="search"
          placeholder={t('common:searchPokemon')}
          aria-label={t('common:searchPokemon')}
          value={query}
          onFocus={() => setSearchFocused(true)}
          onChange={(event) => onQuery(event.target.value)}
        />
        <OptionGroup
          label={t('CollectionGrid.statusFilter')}
          options={statusOptions.map((o) => [o.value, o.label] as const)}
          value={filter}
          onChange={onFilter}
        />
        <select
          className="pc-compact-status"
          aria-label={t('CollectionGrid.statusFilter')}
          value={filter}
          onChange={(event) => onFilter(event.target.value as StatusFilter)}
        >
          {statusOptions.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {filters.length > 0 && (
          <div className="pc-active-filters">
            {filters.map(({ field, label }) => (
              <button
                key={field}
                type="button"
                className="pc-chip"
                onClick={() => onClearFilter(field)}
              >
                {label} ✕
              </button>
            ))}
          </div>
        )}
      </div>
      <ul
        ref={list}
        className="pc-grid"
        aria-label={t('CollectionGrid.entries')}
        onScroll={(event) => {
          scroll.current = event.currentTarget.scrollTop
        }}
      >
        {rows.map((id) => {
          const status = entries?.[id]?.status ?? 'unseen'
          const visiting = entries?.[id]?.matches?.some(canOpen) ?? false
          const last = entries?.[id]?.lastKnown
          const display = displayTraits(definition.pokemon[id], last)
          const dex = entryDexNumber(display)
          return (
            <DexTile
              key={id}
              dex={dex}
              name={collectionEntryLabel(definition, id, last)}
              display={resolveSpriteDisplay(
                resolver,
                entrySpriteRequest(id, display)
              )}
              status={status}
              selected={id === selectedId}
              onSelect={() => onSelect(id)}
            >
              {status !== 'unseen' && (
                <span className="pc-cell-marks">
                  {visiting && (
                    <span
                      className="pc-cell-visiting"
                      role="img"
                      aria-label={t('entryDisplay.visiting')}
                      title={t('entryDisplay.visiting')}
                    >
                      {/* The Camp zone's tent: this one can be opened there. */}
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M9 3l12 17H3L15 3M8 20l4-7 4 7" />
                      </svg>
                    </span>
                  )}
                  <span
                    className="pc-cell-badge"
                    role="img"
                    aria-label={
                      status === 'owned'
                        ? t('common:storage.owned')
                        : t('previouslyOwned')
                    }
                    title={
                      status === 'owned'
                        ? t('common:storage.owned')
                        : t('previouslyOwned')
                    }
                  />
                </span>
              )}
            </DexTile>
          )
        })}
        {rows.length === 0 && (
          <li className="pc-empty">
            {scanning
              ? t('CollectionGrid.scanning')
              : total === 0
                ? t('addHint')
                : t('CollectionGrid.noEntriesMatch')}
          </li>
        )}
      </ul>
    </div>
  )
}
