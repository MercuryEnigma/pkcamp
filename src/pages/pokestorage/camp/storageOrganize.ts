import { i18n, displayTerm, itemName, moveName } from '../../../services/i18n'
import { locale } from '../../../services/i18n/format'
import { natureName } from '../../../services/i18n/pokemonTerms'
import type {
  BoxNode,
  PokemonMove,
  PokemonNode,
  SaveSlot,
  StatSpread,
} from '../../../services/pkhex'
import { GAME_LABEL, getGameLabel } from '../gameDisplay'
import type { CollectionDefinition } from '../lab/collectionTypes'
import { collectionDisplay } from '../lab/collectionDisplay'
import { satisfies } from '../lab/evaluateCollection'
import { speciesName } from '../lab/entryDisplay'
import { speciesTypes, TYPE_NAMES } from '../lab/gen3Data'

export type StorageScope = 'save' | 'camp'

export interface StorageOption {
  id: string
  label: string
}

const collators = new Map<string, Intl.Collator>()
/** Orders labels in the active language: numbers by value, ignoring case and accents. */
export function labelCollator(): Intl.Collator {
  const language = locale()
  let collator = collators.get(language)
  if (!collator) {
    collator = new Intl.Collator(language, {
      sensitivity: 'base',
      numeric: true,
    })
    collators.set(language, collator)
  }
  return collator
}

type ChoiceField = {
  id: string
  label: string
  kind: 'choice'
  options: (pokemon: readonly PokemonNode[]) => StorageOption[]
  values: (pokemon: PokemonNode) => string[]
  matchAll?: boolean
}
type TextField = {
  id: string
  label: string
  kind: 'text'
  value: (pokemon: PokemonNode) => string
}
type NumericField = {
  id: string
  label: string
  kind: 'range' | 'number'
  value: (pokemon: PokemonNode) => number
}
export type StorageField = ChoiceField | TextField | NumericField

/** The editor keeps blank rows while editing; applying drops them. */
export type StorageCriterion = {
  field: string
  values: string[]
  max?: string
}
export type StorageCriteria = readonly StorageCriterion[]

const t = (
  key: keyof typeof import('../../../services/i18n/camp/en.json').StorageOrganize
) => i18n.t(`camp:StorageOrganize.${key}`)

export function foldStorageText(text: string): string {
  return text
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase(locale())
}

function option(id: string | number, label: string): StorageOption {
  return { id: String(id), label }
}

function itemLabel(pokemon: PokemonNode): string {
  if (pokemon.heldItem === 0)
    return i18n.t('pokemon-details:PokemonDetails.noHeldItem')
  const label = itemName(pokemon.heldItem, pokemon.heldItemName)
  return label === String(pokemon.heldItem)
    ? pokemon.heldItemName || label
    : label
}

function natureLabel(pokemon: PokemonNode): string {
  return natureName(pokemon.nature) ?? ''
}

function genderLabel(gender: string): string {
  if (gender === 'Male') return t('male')
  if (gender === 'Female') return t('female')
  return t('genderless')
}

export function originGameLabel(game: PokemonNode['originGame']): string {
  if (game === 'gamecube') return t('gamecubeOrigin')
  return game ? getGameLabel(game) : t('unknownOrigin')
}

function formLabel(pokemon: PokemonNode): string {
  if (pokemon.species === 201)
    return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ!?'[pokemon.form] ?? String(pokemon.form)
  return pokemon.form === 0
    ? i18n.t('common:actions.default')
    : i18n.t('camp:StorageOrganize.formNumber', { number: pokemon.form })
}

/** Choices from the current storage use stable IDs and labels in the active language. */
function choices(
  id: string,
  label: string,
  read: (pokemon: PokemonNode) => StorageOption[],
  matchAll = false
): ChoiceField {
  return {
    id,
    label,
    kind: 'choice',
    matchAll,
    options: (pokemon) => {
      const { compare } = labelCollator()
      return Array.from(
        new Map(
          pokemon.flatMap(read).map((value) => [value.id, value])
        ).values()
      ).sort((a, b) => compare(a.label, b.label))
    },
    values: (pokemon) => read(pokemon).map((value) => value.id),
  }
}

function staticChoices(
  id: string,
  label: string,
  options: StorageOption[],
  values: ChoiceField['values']
): ChoiceField {
  return { id, label, kind: 'choice', options: () => options, values }
}

function statsFields(): NumericField[] {
  const stats: [keyof StatSpread, string][] = [
    ['hp', i18n.t('pokemon-details:PokemonDetails.hp')],
    ['attack', i18n.t('pokemon-details:PokemonDetails.attack')],
    ['defense', i18n.t('pokemon-details:PokemonDetails.defense')],
    ['specialAttack', i18n.t('pokemon-details:PokemonDetails.spAtk')],
    ['specialDefense', i18n.t('pokemon-details:PokemonDetails.spDef')],
    ['speed', i18n.t('pokemon-details:PokemonDetails.speed')],
  ]
  const groups = [
    ['stats', i18n.t('pokemon-details:PokemonDetails.stat')],
    ['ivs', i18n.t('pokemon-details:PokemonDetails.iv')],
    ['evs', i18n.t('pokemon-details:PokemonDetails.ev')],
  ] as const
  return [
    ...groups.flatMap(([group, label]) =>
      stats.map(([stat, statLabel]): NumericField => ({
        id: `${group}.${stat}`,
        label: i18n.t('camp:StorageOrganize.statLabel', {
          stat: statLabel,
          category: label,
        }),
        kind: 'range',
        value: (pokemon) => pokemon[group][stat],
      }))
    ),
    ...(['ivs', 'evs'] as const).map((group): NumericField => ({
      id: `${group}.total`,
      label: group === 'ivs' ? t('totalIvs') : t('totalEvs'),
      kind: 'range',
      value: (pokemon) =>
        Object.values(pokemon[group]).reduce((sum, value) => sum + value, 0),
    })),
  ]
}

export function storageFields(
  definitions: readonly CollectionDefinition[] = []
): StorageField[] {
  const rules = definitions.map((d) => ({
    id: d.id,
    entries: Object.values(d.pokemon),
  }))
  return [
    staticChoices(
      'collections',
      i18n.t('common:storage.collections'),
      definitions.map((d) => option(d.id, collectionDisplay(d).name)),
      (mon) =>
        rules
          .filter((rule) => rule.entries.some((entry) => satisfies(mon, entry)))
          .map((rule) => rule.id)
    ),
    choices('species', t('species'), (pokemon) => [
      option(
        pokemon.species,
        `#${String(pokemon.species).padStart(3, '0')} ${speciesName(pokemon.species)}`
      ),
    ]),
    choices('form', t('form'), (pokemon) => [
      option(`${pokemon.species}:${pokemon.form}`, formLabel(pokemon)),
    ]),
    {
      id: 'nickname',
      label: t('nickname'),
      kind: 'text',
      value: (pokemon) => pokemon.nickname,
    },
    staticChoices(
      'type',
      t('type'),
      TYPE_NAMES.map((type) => option(type, displayTerm('type', type))),
      (pokemon) => [...speciesTypes(pokemon.species)]
    ),
    staticChoices(
      'origin',
      t('origin'),
      [
        ...Object.keys(GAME_LABEL).map((game) =>
          option(game, originGameLabel(game as keyof typeof GAME_LABEL))
        ),
        option('gamecube', originGameLabel('gamecube')),
        option('unknown', originGameLabel(undefined)),
      ],
      (pokemon) => [pokemon.originGame ?? 'unknown']
    ),
    choices(
      'move',
      i18n.t('common:pokemon.moves'),
      (pokemon) =>
        pokemon.moves.flatMap((move) =>
          move ? [option(move.id, moveName(move.id, move.name))] : []
        ),
      true
    ),
    choices(
      'ribbon',
      i18n.t('common:pokemon.ribbons'),
      (pokemon) =>
        pokemon.ribbons.map((ribbon) =>
          option(ribbon.id, displayTerm('ribbon', ribbon.name))
        ),
      true
    ),
    {
      id: 'level',
      label: t('level'),
      kind: 'range',
      value: (pokemon) => pokemon.level,
    },
    staticChoices(
      'shiny',
      t('shiny'),
      [
        option('true', i18n.t('common:pokemon.shiny')),
        option('false', i18n.t('common:pokemon.notShiny')),
      ],
      (pokemon) => [String(pokemon.shiny)]
    ),
    staticChoices(
      'egg',
      t('egg'),
      [
        option('true', i18n.t('common:pokemon.egg')),
        option('false', t('pokemon')),
      ],
      (pokemon) => [String(pokemon.isEgg)]
    ),
    staticChoices(
      'gender',
      t('gender'),
      ['Male', 'Female', 'Genderless'].map((gender) =>
        option(gender, genderLabel(gender))
      ),
      (pokemon) => [pokemon.gender]
    ),
    choices('nature', i18n.t('common:pokemon.nature'), (pokemon) =>
      pokemon.nature ? [option(pokemon.nature.id, natureLabel(pokemon))] : []
    ),
    choices('ability', i18n.t('common:pokemon.ability'), (pokemon) =>
      pokemon.ability
        ? [
            option(
              pokemon.ability.id,
              displayTerm('ability', pokemon.ability.name)
            ),
          ]
        : []
    ),
    choices('item', i18n.t('common:pokemon.heldItem'), (pokemon) => [
      option(pokemon.heldItem, itemLabel(pokemon)),
    ]),
    {
      id: 'trainer',
      label: i18n.t('common:pokemon.originalTrainer'),
      kind: 'text',
      value: (pokemon) => pokemon.originalTrainerName,
    },
    {
      id: 'trainerId',
      label: i18n.t('common:pokemon.trainerId'),
      kind: 'number',
      value: (pokemon) => pokemon.originalTrainerId,
    },
    ...statsFields(),
  ]
}

export function filledCriteria(criteria: StorageCriteria): StorageCriteria {
  return criteria.filter(
    (criterion) =>
      criterion.values.some((value) => value.trim()) || criterion.max?.trim()
  )
}

export function storageMatches(
  criteria: StorageCriteria,
  definitions: readonly CollectionDefinition[] = []
) {
  const selected = criteria.find((row) => row.field === 'collections')?.values
  const fields = new Map(
    storageFields(definitions.filter((d) => selected?.includes(d.id))).map(
      (field) => [field.id, field]
    )
  )
  const checks = filledCriteria(criteria).map(({ field: id, values, max }) => {
    const field = fields.get(id)
    if (!field) return () => true
    if (field.kind === 'choice') {
      return (pokemon: PokemonNode) => {
        const actual = field.values(pokemon)
        return field.matchAll
          ? values.every((value) => actual.includes(value))
          : values.some((value) => actual.includes(value))
      }
    }
    if (field.kind === 'text') {
      const needle = foldStorageText(values[0] ?? '')
      return (pokemon: PokemonNode) =>
        foldStorageText(field.value(pokemon)).includes(needle)
    }
    const min = values[0] ? Number(values[0]) : -Infinity
    const upper = field.kind === 'number' ? min : max ? Number(max) : Infinity
    return (pokemon: PokemonNode) => {
      const value = field.value(pokemon)
      return value >= min && value <= upper
    }
  })
  return (pokemon: PokemonNode) => checks.every((check) => check(pokemon))
}

export interface StorageMatch {
  page: number
  slot: number
  pokemon: PokemonNode
}

export function matchingSlots(
  pages: readonly (readonly SaveSlot[])[],
  matches: (pokemon: PokemonNode) => boolean
): StorageMatch[] {
  return pages.flatMap((slots, page) =>
    slots.flatMap((pokemon, slot) =>
      pokemon && matches(pokemon) ? [{ page, slot, pokemon }] : []
    )
  )
}

type SortValue = string | number
interface SortKey {
  id: string
  label: string
  group: string
  values: (pokemon: PokemonNode) => readonly SortValue[]
}
export interface SortRule {
  key: string
  direction: 'asc' | 'desc'
}

export function storageSortKeys(): SortKey[] {
  const identity = t('identity')
  const traits = t('traits')
  const stats = i18n.t('common:pokemon.stats')
  const trainer = i18n.t('common:pokemon.originalTrainer')
  return [
    {
      id: 'dex',
      label: t('nationalDex'),
      group: identity,
      values: (pokemon) => [pokemon.species, pokemon.form],
    },
    {
      id: 'species',
      label: t('speciesName'),
      group: identity,
      values: (pokemon) => [speciesName(pokemon.species)],
    },
    {
      id: 'nickname',
      label: t('nickname'),
      group: identity,
      values: (pokemon) => (pokemon.nickname ? [pokemon.nickname] : []),
    },
    {
      id: 'level',
      label: t('level'),
      group: stats,
      values: (pokemon) => [pokemon.level],
    },
    {
      id: 'origin',
      label: t('origin'),
      group: identity,
      values: (pokemon) =>
        pokemon.originGame ? [originGameLabel(pokemon.originGame)] : [],
    },
    {
      id: 'type',
      label: t('type'),
      group: traits,
      values: (pokemon) => {
        const [primary, secondary = ''] = speciesTypes(pokemon.species)
        return primary ? [primary, secondary] : []
      },
    },
    {
      id: 'gender',
      label: t('gender'),
      group: traits,
      values: (pokemon) => [genderLabel(pokemon.gender)],
    },
    {
      id: 'shiny',
      label: t('shiny'),
      group: traits,
      values: (pokemon) => [Number(pokemon.shiny)],
    },
    {
      id: 'egg',
      label: t('egg'),
      group: traits,
      values: (pokemon) => [Number(pokemon.isEgg)],
    },
    {
      id: 'nature',
      label: i18n.t('common:pokemon.nature'),
      group: traits,
      values: (pokemon) => (pokemon.nature ? [natureLabel(pokemon)] : []),
    },
    {
      id: 'ability',
      label: i18n.t('common:pokemon.ability'),
      group: traits,
      values: (pokemon) =>
        pokemon.ability ? [displayTerm('ability', pokemon.ability.name)] : [],
    },
    {
      id: 'item',
      label: i18n.t('common:pokemon.heldItem'),
      group: traits,
      values: (pokemon) => [itemLabel(pokemon)],
    },
    {
      id: 'trainer',
      label: trainer,
      group: trainer,
      values: (pokemon) =>
        pokemon.originalTrainerName ? [pokemon.originalTrainerName] : [],
    },
    {
      id: 'trainerId',
      label: i18n.t('common:pokemon.trainerId'),
      group: trainer,
      values: (pokemon) => [pokemon.originalTrainerId],
    },
    {
      id: 'ribbonCount',
      label: t('ribbonCount'),
      group: traits,
      values: (pokemon) => [pokemon.ribbons.length],
    },
    ...statsFields().map((field): SortKey => ({
      id: field.id,
      label: field.label,
      group: stats,
      values: (pokemon) => [field.value(pokemon)],
    })),
  ]
}

function compareValues(
  a: readonly SortValue[],
  b: readonly SortValue[],
  rule: SortRule,
  collator: Intl.Collator
) {
  if (!a.length || !b.length) return Number(!a.length) - Number(!b.length)
  for (let index = 0; index < a.length; index++) {
    const first = a[index]
    const second = b[index]
    const result =
      typeof first === 'number' && typeof second === 'number'
        ? first - second
        : collator.compare(String(first), String(second))
    if (result) return rule.direction === 'asc' ? result : -result
  }
  return 0
}

/** Only selected boxes contribute Pokémon or destination slots. */
export function planBoxSort(
  boxes: readonly BoxNode[],
  selected: ReadonlySet<number>,
  rules: readonly SortRule[]
) {
  const collator = labelCollator()
  const types = new Map(storageSortKeys().map((key) => [key.id, key]))
  const readers = rules.flatMap((rule) => {
    const key = types.get(rule.key)
    return key ? [{ read: key.values, rule }] : []
  })
  const locations = boxes.flatMap((box, index) =>
    selected.has(index)
      ? box.slots.map((_, slot) => ({ box: index, slot }))
      : []
  )
  const occupied = locations.flatMap((loc) => {
    const pokemon = boxes[loc.box].slots[loc.slot]
    return pokemon
      ? [{ loc, pokemon, values: readers.map(({ read }) => read(pokemon)) }]
      : []
  })
  // Array#sort is stable, so equal keys preserve physical box/slot order.
  occupied.sort((a, b) => {
    for (const [index, values] of a.values.entries()) {
      const result = compareValues(
        values,
        b.values[index],
        readers[index].rule,
        collator
      )
      if (result) return result
    }
    return 0
  })

  const preview = boxes.flatMap((box, index) =>
    selected.has(index)
      ? [{ index, name: box.name, slots: box.slots.map((): SaveSlot => null) }]
      : []
  )
  const byIndex = new Map(preview.map((box) => [box.index, box.slots]))
  const moves: PokemonMove[] = []
  occupied.forEach(({ loc: from, pokemon }, index) => {
    const to = locations[index]
    byIndex.get(to.box)![to.slot] = pokemon
    if (from.box !== to.box || from.slot !== to.slot) moves.push({ from, to })
  })

  return { boxes: preview, moves }
}

/** The picker's options: choices from storage, or the distinct values it holds. */
export function fieldOptions(
  field: StorageField,
  pokemon: readonly PokemonNode[]
): StorageOption[] {
  if (field.kind === 'choice') return field.options(pokemon)
  const values = pokemon.map((node) => String(field.value(node)))
  return [...new Set(values.filter(Boolean))]
    .sort(labelCollator().compare)
    .map((value) => ({ id: value, label: value }))
}

/** `options` names choice values; other fields show their values as typed. */
export function storageSelectionLabel(
  field: StorageField,
  { values, max }: StorageCriterion,
  options: readonly StorageOption[]
): string {
  if (field.kind === 'choice') {
    const labels = new Map(options.map((option) => [option.id, option.label]))
    return values
      .map((value) => labels.get(value) ?? value)
      .join(field.matchAll ? ' + ' : ', ')
  }
  if (field.kind === 'range') {
    if (values[0] && max) return values[0] === max ? max : `${values[0]}–${max}`
    return values[0] ? `≥${values[0]}` : max ? `≤${max}` : ''
  }
  return values[0] ?? ''
}

export function storageCriteriaSummary(
  criteria: StorageCriteria,
  pokemon: readonly PokemonNode[],
  definitions: readonly CollectionDefinition[] = []
): string {
  const fields = new Map(
    storageFields(definitions).map((field) => [field.id, field])
  )
  const species = criteria.find((criterion) => criterion.field === 'species')
    ?.values[0]
  return criteria
    .flatMap((criterion) => {
      const field = fields.get(criterion.field)
      if (!field) return []
      const holders =
        field.id === 'form'
          ? pokemon.filter((node) => String(node.species) === species)
          : pokemon
      const value = storageSelectionLabel(
        field,
        criterion,
        field.kind === 'choice' ? field.options(holders) : []
      )
      return [
        i18n.t('camp:StorageOrganize.fieldValue', {
          field: field.label,
          value,
        }),
      ]
    })
    .join(' · ')
}
