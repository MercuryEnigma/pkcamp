import { useCollectionView } from '../useCollectionEdits'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PokemonNode } from '../../../services/pkhex'
import type { Gen3GameId } from '../../../services/saveLibrary'
import type { SpriteResolver } from '../../../services/sprites'
import { speciesName } from '../lab/entryDisplay'
import { getDetailsViewLabel } from '../pokemonDetailsPages'
import { GRID_SIZE } from './groupMove'
import { StorageGrid } from './StorageGrid'
import { StorageOptionPicker } from './StorageOptionPicker'
import {
  fieldOptions,
  filledCriteria,
  originGameLabel,
  storageFields,
  storageSelectionLabel,
  storageMatches,
  type StorageCriteria,
  type StorageCriterion,
  type StorageField,
  type StorageMatch,
  type StorageOption,
  type StorageScope,
} from './storageOrganize'

function CriteriaChoices({
  field,
  criterion,
  options,
  disabled,
  onChange,
}: {
  field: Extract<StorageField, { kind: 'choice' }>
  criterion: StorageCriterion
  options: readonly StorageOption[]
  disabled?: boolean
  onChange: (criterion: StorageCriterion) => void
}) {
  const { t } = useTranslation('camp')
  const any = t('StorageOrganize.any')
  const choices = useMemo(
    () => [{ id: '', label: any }, ...options],
    [any, options]
  )
  return (
    <StorageOptionPicker
      label={field.label}
      placeholder={disabled ? t('StorageOrganize.pickSpecies') : any}
      options={choices}
      value={storageSelectionLabel(field, criterion, options)}
      selected={criterion.values.length ? criterion.values : ['']}
      disabled={disabled}
      onSelect={(id) =>
        onChange({
          ...criterion,
          values: !id
            ? []
            : criterion.values.includes(id)
              ? criterion.values.filter((value) => value !== id)
              : [...criterion.values, id],
        })
      }
    />
  )
}

function CriteriaInput({
  field,
  criterion,
  pokemon,
  disabled,
  onChange,
}: {
  field: StorageField
  criterion: StorageCriterion
  pokemon: readonly PokemonNode[]
  disabled?: boolean
  onChange: (criterion: StorageCriterion) => void
}) {
  const { t } = useTranslation('camp')
  // Stat ranges are typed, so only Level among the ranges lists its values.
  const options = useMemo(
    () =>
      field.kind === 'range' && field.id !== 'level'
        ? []
        : fieldOptions(field, pokemon),
    [field, pokemon]
  )
  if (field.kind === 'choice') {
    return (
      <CriteriaChoices
        field={field}
        criterion={criterion}
        options={options}
        disabled={disabled}
        onChange={onChange}
      />
    )
  }
  const digits = (text: string) => text.replace(/\D/g, '')
  if (field.kind === 'range') {
    const min = t('StorageOrganize.minimum', { field: field.label })
    const max = t('StorageOrganize.maximum', { field: field.label })
    const setMin = (value: string) =>
      onChange({ ...criterion, values: [digits(value)] })
    const setMax = (value: string) =>
      onChange({ ...criterion, max: digits(value) })
    const minimum = criterion.values[0] ?? ''
    const maximum = criterion.max ?? ''
    const range = field.id === 'level' ? options : null
    return (
      <div className="camp-criteria-field">
        <span className="camp-range-label">{field.label}</span>
        <div className="camp-criteria-range">
          {range ? (
            <>
              <StorageOptionPicker
                label={min}
                placeholder={t('StorageOrganize.rangeFrom')}
                options={range}
                value={minimum}
                inputMode="numeric"
                onInput={setMin}
                onSelect={setMin}
              />
              <StorageOptionPicker
                label={max}
                placeholder={t('StorageOrganize.rangeTo')}
                options={range}
                value={maximum}
                inputMode="numeric"
                onInput={setMax}
                onSelect={setMax}
              />
            </>
          ) : (
            <>
              <input
                type="text"
                inputMode="numeric"
                aria-label={min}
                placeholder={t('StorageOrganize.rangeFrom')}
                value={minimum}
                onChange={(event) => setMin(event.target.value)}
              />
              <input
                type="text"
                inputMode="numeric"
                aria-label={max}
                placeholder={t('StorageOrganize.rangeTo')}
                value={maximum}
                onChange={(event) => setMax(event.target.value)}
              />
            </>
          )}
        </div>
      </div>
    )
  }
  const setText = (value: string) =>
    onChange({
      ...criterion,
      values: [field.kind === 'number' ? digits(value) : value],
    })
  return (
    <StorageOptionPicker
      label={field.label}
      placeholder={t('StorageOrganize.any')}
      options={options}
      value={criterion.values[0] ?? ''}
      inputMode={field.kind === 'number' ? 'numeric' : undefined}
      onInput={setText}
      onSelect={setText}
    />
  )
}

// Fields sit on the summary page that shows them; collections join Overview.
const SEARCH_GROUPS = {
  overview: [
    'species',
    'form',
    'type',
    'origin',
    'level',
    'shiny',
    'egg',
    'gender',
    'nickname',
    'trainer',
    'trainerId',
    'ribbon',
    'collections',
  ],
  movesTraits: ['move', 'ability', 'nature', 'item'],
} as const
type SearchGroup = keyof typeof SEARCH_GROUPS | 'stats'

export function StorageCriteriaEditor({
  mode,
  scopeLabel,
  pokemon,
  initial,
  onApply,
}: {
  mode: 'search' | 'filter'
  scopeLabel: string
  pokemon: readonly PokemonNode[]
  initial: StorageCriteria
  onApply: (criteria: StorageCriteria) => void
}) {
  const { t, i18n } = useTranslation([
    'camp',
    'pokemon-details',
    'common',
    'collections',
  ] as const)
  const { definitions } = useCollectionView()
  const [draft, setDraft] = useState(initial)
  const [group, setGroup] = useState<SearchGroup>('overview')
  // Field labels follow the language; keeping the fields lets each picker keep its options.
  const language = i18n.resolvedLanguage
  const { fields, byId } = useMemo(() => {
    void language
    const fields = storageFields(definitions)
    return { fields, byId: new Map(fields.map((field) => [field.id, field])) }
  }, [language, definitions])
  const criteria = new Map(
    draft.map((criterion) => [criterion.field, criterion])
  )
  const species = criteria.get('species')?.values ?? []
  const formSpecies = species.length === 1 ? species[0] : undefined
  const formPokemon = useMemo(
    () =>
      formSpecies
        ? pokemon.filter((mon) => String(mon.species) === formSpecies)
        : [],
    [pokemon, formSpecies]
  )
  const applied = filledCriteria(draft)
  const invalid = applied.some(
    ({ values, max }) => values[0] && max && Number(values[0]) > Number(max)
  )
  const count = pokemon.filter(storageMatches(applied, definitions)).length
  // The same page names as the summary, so each filter page mirrors one.
  const pageLabels = getDetailsViewLabel()
  const categories: [SearchGroup, string][] = [
    ['overview', pageLabels.overview],
    ['movesTraits', pageLabels.movesTraits],
    ['stats', pageLabels.statsTraining],
  ]
  const stats = fields.filter(({ id }) => id.includes('.'))
  const activeFields = new Set(applied.map(({ field }) => field))
  const counts = {
    overview: SEARCH_GROUPS.overview.filter((id) => activeFields.has(id))
      .length,
    movesTraits: SEARCH_GROUPS.movesTraits.filter((id) => activeFields.has(id))
      .length,
    stats: stats.filter(({ id }) => activeFields.has(id)).length,
  }
  const visible =
    group === 'stats'
      ? stats.map(({ id }) => id).filter((id) => criteria.has(id))
      : SEARCH_GROUPS[group]
  const statOptions = stats.filter(({ id }) => !criteria.has(id))
  // Categories turn like the summary pages, wrapping at either end.
  const groupIndex = categories.findIndex(([id]) => id === group)
  const groupLabel = categories[groupIndex][1]
  const stepGroup = (delta: number) =>
    setGroup(
      categories[
        (groupIndex + delta + categories.length) % categories.length
      ][0]
    )
  const addStat = t('StorageOrganize.addStat')

  const update = (criterion: StorageCriterion) => {
    setDraft((current) => {
      const previousSpecies = current.find(({ field }) => field === 'species')
        ?.values[0]
      const changedSpecies =
        criterion.field === 'species' &&
        (criterion.values.length !== 1 ||
          criterion.values[0] !== previousSpecies)
      return [
        ...current.filter(
          ({ field }) =>
            field !== criterion.field && !(changedSpecies && field === 'form')
        ),
        criterion,
      ]
    })
  }

  return (
    <form
      className="camp-criteria-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!invalid) onApply(applied)
      }}
    >
      <p className="camp-storage-scope">{scopeLabel}</p>
      <div className="camp-search-body" key={group}>
        {group === 'stats' && (
          <StorageOptionPicker
            label={addStat}
            placeholder={addStat}
            disabled={!statOptions.length}
            options={statOptions.map(({ id, label }) => ({ id, label }))}
            onSelect={(field) =>
              setDraft((current) =>
                current.some((row) => row.field === field)
                  ? current
                  : [...current, { field, values: [] }]
              )
            }
          />
        )}
        <div
          className="camp-search-fields"
          data-stats={group === 'stats' || undefined}
        >
          {visible.map((id) => {
            const field = byId.get(id)
            if (!field) return null
            const input = (
              <CriteriaInput
                field={field}
                criterion={criteria.get(id) ?? { field: id, values: [] }}
                pokemon={id === 'form' ? formPokemon : pokemon}
                disabled={id === 'form' && species.length !== 1}
                onChange={update}
              />
            )
            return group === 'stats' ? (
              <div className="camp-stat-filter" key={id}>
                {input}
                <button
                  type="button"
                  aria-label={t('StorageOrganize.removeStat', {
                    stat: field.label,
                  })}
                  onClick={() =>
                    setDraft((current) =>
                      current.filter((criterion) => criterion.field !== id)
                    )
                  }
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            ) : (
              <div key={id}>{input}</div>
            )
          })}
        </div>
      </div>
      <div
        className="camp-mode-nav camp-view-nav camp-search-pages"
        role="group"
        aria-label={t('StorageOrganize.searchSettings')}
      >
        <button
          type="button"
          aria-label={t('StorageOrganize.previousSearchPage')}
          onClick={() => stepGroup(-1)}
        >
          <span aria-hidden="true">◀</span>
        </button>
        <p className="camp-mode-pill" aria-live="polite">
          {groupLabel}
          {counts[group] > 0 &&
            t('collections:CollectionView.filterCount', {
              length: counts[group],
            })}
        </p>
        <button
          type="button"
          aria-label={t('StorageOrganize.nextSearchPage')}
          onClick={() => stepGroup(1)}
        >
          <span aria-hidden="true">▶</span>
        </button>
      </div>
      <div className="camp-storage-dialog-actions">
        {invalid && <p role="alert">{t('StorageOrganize.invalidRange')}</p>}
        <output>{t('StorageOrganize.foundCount', { count })}</output>
        <button
          type="button"
          disabled={!draft.length}
          onClick={() => setDraft([])}
        >
          {t('StorageOrganize.resetSearch')}
        </button>
        <button type="submit" data-primary disabled={invalid}>
          {mode === 'search'
            ? t('StorageOrganize.search')
            : t('StorageOrganize.showResults')}
        </button>
      </div>
    </form>
  )
}

export function StorageFilterResults({
  mode,
  matches,
  scope,
  gameId,
  resolver,
  pageName,
  onJump,
  onEdit,
  onClear,
}: {
  mode: 'search' | 'filter'
  matches: readonly StorageMatch[]
  scope: StorageScope
  gameId: Gen3GameId | null
  resolver: SpriteResolver
  pageName: (page: number) => string
  onJump: (match: StorageMatch) => void
  onEdit: () => void
  onClear: () => void
}) {
  const { t } = useTranslation('camp')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<StorageMatch | null>(null)
  const pageCount = Math.max(1, Math.ceil(matches.length / GRID_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const current = matches.slice(
    currentPage * GRID_SIZE,
    (currentPage + 1) * GRID_SIZE
  )
  const matchIndex = current.findIndex(
    (item) =>
      item.page === selected?.page &&
      item.slot === selected.slot &&
      item.pokemon === selected.pokemon
  )
  const match = current[matchIndex]
  const changePage = (next: number) => {
    setPage(next)
    setSelected(null)
  }

  return (
    <>
      <StorageGrid
        label={
          mode === 'search'
            ? t('StorageOrganize.searchResults')
            : t('StorageOrganize.filterResults')
        }
        source={scope}
        gameId={gameId}
        title={t(
          mode === 'search'
            ? 'StorageOrganize.searchPage'
            : 'StorageOrganize.filterPage',
          {
            current: currentPage + 1,
            total: pageCount,
          }
        )}
        slots={current.map(({ pokemon }) => pokemon)}
        resolver={resolver}
        selection={(slot) => slot === matchIndex}
        onSlot={(slot) => {
          setSelected(current[slot])
          onJump(current[slot])
        }}
        onPrevious={
          currentPage > 0 ? () => changePage(currentPage - 1) : undefined
        }
        onNext={
          currentPage + 1 < pageCount
            ? () => changePage(currentPage + 1)
            : undefined
        }
      />
      <footer className="camp-side-footer camp-storage-actions">
        <div className="camp-filter-location">
          <p role="status">
            {match ? (
              <>
                <strong>
                  {match.pokemon.nickname || speciesName(match.pokemon.species)}
                </strong>
                {' · '}
                {t('StorageOrganize.location', {
                  box: pageName(match.page),
                  slot: match.slot + 1,
                })}
                {' · '}
                {t('StorageOrganize.originValue', {
                  game: originGameLabel(match.pokemon.originGame),
                })}
              </>
            ) : matches.length ? (
              t('StorageOrganize.matchCount', { count: matches.length })
            ) : (
              t('StorageOrganize.noMatches')
            )}
          </p>
        </div>
        <button type="button" onClick={onEdit}>
          {mode === 'search'
            ? t('StorageOrganize.editSearch')
            : t('StorageOrganize.editFilter')}
        </button>
        <button type="button" data-primary onClick={onClear}>
          {mode === 'search'
            ? t('StorageOrganize.clearSearch')
            : t('StorageOrganize.clearFilter')}
        </button>
      </footer>
    </>
  )
}
