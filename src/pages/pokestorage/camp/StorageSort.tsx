import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BoxNode, PokemonMove } from '../../../services/pkhex'
import type { Gen3GameId } from '../../../services/saveLibrary'
import type { SpriteResolver } from '../../../services/sprites'
import { StorageGrid } from './StorageGrid'
import { planBoxSort, storageSortKeys, type SortRule } from './storageOrganize'

/** Keys listed first, before the grouped advanced keys. */
const BASIC_KEYS: readonly string[] = ['dex', 'species', 'nickname', 'level']

function SortKeyPicker({
  label,
  rule,
  excluded,
  optional = false,
  onChange,
}: {
  label: string
  rule: SortRule
  excluded: string
  optional?: boolean
  onChange: (rule: SortRule) => void
}) {
  const { t } = useTranslation(['camp', 'common'] as const)
  const keys = storageSortKeys().filter(({ id }) => id !== excluded)
  const basic = keys.filter(({ id }) => BASIC_KEYS.includes(id))
  const advanced = keys.filter((key) => !basic.includes(key))
  const groups = new Set(advanced.map((key) => key.group))
  return (
    <fieldset className="camp-sort-rule">
      <legend>{label}</legend>
      <select
        aria-label={label}
        value={rule.key}
        onChange={(event) => onChange({ ...rule, key: event.target.value })}
      >
        {optional && <option value="">{t('common:actions.none')}</option>}
        {basic.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
        {[...groups].map((group) => (
          <optgroup key={group} label={group}>
            {advanced
              .filter((key) => key.group === group)
              .map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <select
        aria-label={t('StorageOrganize.direction', { field: label })}
        value={rule.direction}
        disabled={!rule.key}
        onChange={(event) =>
          onChange({
            ...rule,
            direction: event.target.value === 'desc' ? 'desc' : 'asc',
          })
        }
      >
        <option value="asc">{t('StorageOrganize.ascending')}</option>
        <option value="desc">{t('StorageOrganize.descending')}</option>
      </select>
    </fieldset>
  )
}

export function StorageSort({
  boxes,
  currentBox,
  gameId,
  resolver,
  onSort,
  onCancel,
}: {
  boxes: readonly BoxNode[]
  currentBox: number
  gameId: Gen3GameId | null
  resolver: SpriteResolver
  /** Applies the moves to the Camp draft; throws to keep the sort view open. */
  onSort: (moves: readonly PokemonMove[]) => void
  onCancel: () => void
}) {
  const { t } = useTranslation(['camp', 'common'] as const)
  const [selected, setSelected] = useState<ReadonlySet<number>>(
    () => new Set(currentBox < boxes.length ? [currentBox] : [])
  )
  const [primary, setPrimary] = useState<SortRule>({
    key: 'dex',
    direction: 'asc',
  })
  const [secondary, setSecondary] = useState<SortRule>({
    key: '',
    direction: 'asc',
  })
  const [error, setError] = useState<string | null>(null)
  const toggle = (index: number) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  const sort = () => {
    setError(null)
    const rules = secondary.key ? [primary, secondary] : [primary]
    try {
      onSort(planBoxSort(boxes, selected, rules).moves)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t('CampPage.unknownError')
      )
    }
  }

  return (
    <div
      className="camp-stage camp-sort-view"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) onCancel()
      }}
    >
      <StorageGrid
        label={t('StorageOrganize.selectBoxes')}
        title={t('StorageOrganize.selectedBoxes', { count: selected.size })}
        source="save"
        gameId={gameId}
        resolver={resolver}
        boxSelection={{ boxes, selected, onSelect: toggle }}
        toolbar={
          <div className="camp-storage-toolbar">
            <div className="camp-storage-actions">
              <button
                type="button"
                disabled={selected.size === boxes.length}
                onClick={() =>
                  setSelected(new Set(boxes.map((_, index) => index)))
                }
              >
                {t('StorageOrganize.selectAllBoxes')}
              </button>
              <button type="button" onClick={onCancel}>
                {t('StorageOrganize.cancelSort')}
              </button>
            </div>
          </div>
        }
      />
      <div className="camp-sort-controls">
        <SortKeyPicker
          label={t('StorageOrganize.sortBy')}
          rule={primary}
          excluded=""
          onChange={(rule) => {
            setPrimary(rule)
            if (rule.key === secondary.key)
              setSecondary({ ...secondary, key: '' })
          }}
        />
        <SortKeyPicker
          label={t('StorageOrganize.thenBy')}
          rule={secondary}
          excluded={primary.key}
          optional
          onChange={setSecondary}
        />
        {error && <p role="alert">{error}</p>}
        <div className="camp-storage-actions camp-sort-actions">
          <button
            type="button"
            className="camp-upload-btn--primary"
            disabled={!selected.size}
            onClick={sort}
          >
            {t('StorageOrganize.applySort')}
          </button>
        </div>
      </div>
    </div>
  )
}
