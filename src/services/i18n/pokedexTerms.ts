import catalog from './pokedex/en.json'
import details from './pokemon-details/en.json'
import i18n from './config'

const gen3Moves = new Map(
  Object.entries(catalog.terms.moves).map(([id, name]) => [Number(id), name])
)
const gen3Items = new Map(
  Object.entries(catalog.terms.items).map(([id, name]) => [Number(id), name])
)

// The ROM may use all caps or omit spaces. Never replace a hack-specific name.
const normalized = (name: string) => name.toLowerCase().replace(/[ .'-]/g, '')
const groups = { ...catalog.terms, natures: details.natures }
type Group = keyof typeof groups
const byName = new Map<Group, Map<string, string>>()
for (const group of Object.keys(groups) as Group[]) {
  byName.set(
    group,
    new Map(
      Object.entries(groups[group]).map(([id, name]) => [normalized(name), id])
    )
  )
}

const categories: Record<string, Group> = {
  location: 'locations',
  item: 'items',
  ability: 'abilities',
  nature: 'natures',
  moves: 'moves',
  all_moves: 'moves',
  move: 'moves',
  type: 'types',
  ribbon: 'ribbons',
  ribbons: 'ribbons',
  all_ribbons: 'ribbons',
}
export function displayTerm(field: string, name: string): string {
  if (field === 'gender') {
    switch (name.toLowerCase()) {
      case 'male':
        return i18n.t('common:pokemon.male')
      case 'female':
        return i18n.t('common:pokemon.female')
      case 'genderless':
        return i18n.t('common:pokemon.genderless')
    }
  }
  const group = categories[field]
  if (!group) return name
  const id = byName.get(group)?.get(normalized(name))
  if (!id || i18n.resolvedLanguage === 'en') return name
  return translate(
    group === 'natures'
      ? `pokemon-details:natures.${id}`
      : `pokedex:terms.${group}.${id}`,
    { defaultValue: name }
  )
}

/** Form input is localized, but exported constraints must match PKHeX names. */
export function canonicalTerm(field: string, value: string): string {
  const group = categories[field]
  if (!group || i18n.resolvedLanguage === 'en' || !value.trim()) return value
  const entries = Object.values(groups[group]) as string[]
  const name = value.trim().toLowerCase()
  return (
    entries.find((label) => displayTerm(field, label).toLowerCase() === name) ??
    value
  )
}

function translate(key: string, options: Record<string, unknown> = {}): string {
  return i18n.t(key as never, options as never) as unknown as string
}

export function locationName(location: number) {
  return translate(`pokedex:terms.locations.${location}`, {
    defaultValue: String(location),
  })
}

export function itemName(itemId: number, customName?: string): string {
  const standard = gen3Items.get(itemId)
  if (
    customName &&
    (!standard || normalized(customName) !== normalized(standard))
  )
    return customName
  return translate(`pokedex:terms.items.${itemId}`, {
    defaultValue: gen3Items.get(itemId) ?? String(itemId),
  })
}

/** Resolve an extracted move in the current language, preserving hack names. */
export function moveName(
  nationalMoveId: number | null,
  romName?: string | null
): string {
  if (nationalMoveId === null) return i18n.t('pokedex:unknownMove')
  const standard = gen3Moves.get(nationalMoveId)
  if (!standard) return romName || i18n.t('pokedex:unknownMove')
  if (romName && normalized(romName) !== normalized(standard)) return romName
  return translate(`pokedex:terms.moves.${nationalMoveId}`, {
    defaultValue: standard,
  })
}

/** Format the parser's stable evolution method and parameter at display time. */
export function evolutionDescription(
  method: string,
  parameter: number | string | null
): string {
  const key = `pokedex:evolutions.${method}`
  const fallback = method.replaceAll('-', ' ')
  const itemId =
    typeof parameter === 'number' && /item/.test(method) ? parameter : null
  const resolvedParameter = itemId === null ? parameter : itemName(itemId)
  return translate(key, {
    defaultValue:
      resolvedParameter === null
        ? fallback
        : `${fallback}: ${resolvedParameter}`,
    parameter: resolvedParameter === null ? '' : String(resolvedParameter),
  })
}

/** Only translate generated box names. Player names are part of the save. */
export function boxLabel(name: string, index: number) {
  const number = index + 1
  if (name && !['BOX ' + number, 'CAJA ' + number].includes(name.toUpperCase()))
    return name
  if (
    name &&
    i18n.resolvedLanguage === 'en' &&
    name.toUpperCase().startsWith('BOX ')
  )
    return name
  return i18n.t('collections:entryDisplay.box', { value1: number })
}
