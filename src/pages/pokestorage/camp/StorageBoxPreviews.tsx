import type { Ref } from 'react'
import { boxLabel } from '../../../services/i18n'
import { useTranslation } from 'react-i18next'
import type { BoxNode } from '../../../services/pkhex'

/** The same box overview serves both jumping and multi-box selection. */
export function StorageBoxPreviews({
  boxes,
  current,
  currentRef,
  selected,
  matchCounts,
  onSelect,
}: {
  boxes: readonly BoxNode[]
  current?: number
  currentRef?: Ref<HTMLButtonElement>
  selected?: ReadonlySet<number>
  matchCounts?: readonly number[]
  onSelect: (box: number) => void
}) {
  const { t } = useTranslation(['camp', 'common'] as const)
  return boxes.map(({ name: original, slots }, index) => {
    const name = boxLabel(original, index)
    const occupied = slots.filter(Boolean).length
    const full = occupied > 0 && occupied === slots.length
    const matches = matchCounts?.[index]
    const occupancy = t('StorageGrid.boxOccupancy', {
      name,
      occupied,
      total: slots.length,
    })
    const label =
      matches === undefined
        ? occupancy
        : `${occupancy} · ${t('StorageOrganize.matchCount', { count: matches })}`
    return (
      <button
        key={index}
        ref={
          current !== undefined && index === Math.min(current, boxes.length - 1)
            ? currentRef
            : undefined
        }
        type="button"
        className="storage-box-preview"
        data-occupancy={full ? 'full' : occupied ? 'partial' : 'empty'}
        aria-current={index === current || undefined}
        aria-pressed={selected?.has(index)}
        aria-label={label}
        title={name}
        onClick={() => onSelect(index)}
      >
        <span className="storage-box-name">{name}</span>
        <span className="storage-box-map" aria-hidden="true">
          {slots.map((slot, position) => (
            <span key={position} data-occupied={slot !== null} />
          ))}
        </span>
        <span className="storage-box-count" aria-hidden="true">
          {t('common:format.progress', {
            completed: occupied,
            total: slots.length,
          })}
        </span>
        {matches !== undefined && (
          <span className="storage-box-matches" aria-hidden="true">
            {t('StorageOrganize.matchBadge', { count: matches })}
          </span>
        )}
      </button>
    )
  })
}
