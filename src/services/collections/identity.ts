import { i18n } from '../i18n'
import type {
  CollectionDefinition,
  EntryConstraints,
} from '../../pages/pokestorage/lab/collectionTypes'
import type { StoredCollectionMatch } from '../storage'

type Candidate = Pick<
  StoredCollectionMatch,
  | 'metLocation'
  | 'metLevel'
  | 'pid'
  | 'originalTrainerId'
  | 'originalTrainerSecretId'
  | 'originGame'
  | 'isEgg'
>

export function pokemonIdentity(mon: Candidate) {
  const {
    pid,
    metLocation,
    metLevel,
    originalTrainerId: id,
    originalTrainerSecretId: sid,
    originGame: origin,
    isEgg,
  } = mon
  // Hatching rewrites the met location (and the trainer of a traded Egg), so
  // an Egg has no lasting identity and cannot join a collection.
  if (isEgg || pid == null || sid == null || !origin) return null
  // Old stored matches lack encounter data. They can still be removed,
  // but should never create a new broad rule from an incomplete scan.
  return { pid, id, sid, origin, metLocation, metLevel }
}
export type PokemonIdentity = NonNullable<ReturnType<typeof pokemonIdentity>>

export function identityForEntry(
  entry: EntryConstraints
): PokemonIdentity | null {
  const { pid, id, sid, origin, metLocation, metLevel } = entry
  const legacy =
    Object.keys(entry).length === 4 &&
    metLocation === undefined &&
    metLevel === undefined
  if (
    !legacy &&
    (Object.keys(entry).length !== 6 ||
      typeof metLocation !== 'number' ||
      typeof metLevel !== 'number')
  )
    return null
  return typeof pid === 'number' &&
    typeof id === 'number' &&
    typeof sid === 'number' &&
    typeof origin === 'string'
    ? { pid, id, sid, origin: origin.toLowerCase(), metLocation, metLevel }
    : null
}

export function identityKey({
  pid,
  id,
  sid,
  origin,
  metLocation,
  metLevel,
}: PokemonIdentity) {
  const base = `pk-${pid}-${id}-${sid}-${origin}`
  return metLocation === undefined ? base : `${base}-${metLocation}-${metLevel}`
}

export function memberEntry(
  definition: CollectionDefinition,
  identity: PokemonIdentity
) {
  return Object.keys(definition.pokemon).find((key) => {
    const other = identityForEntry(definition.pokemon[key])
    return (
      other &&
      other.pid === identity.pid &&
      other.id === identity.id &&
      other.sid === identity.sid &&
      other.origin === identity.origin &&
      (other.metLocation === undefined ||
        (other.metLocation === identity.metLocation &&
          other.metLevel === identity.metLevel))
    )
  })
}

export function withMember(
  definition: CollectionDefinition,
  identity: PokemonIdentity,
  include: boolean
): CollectionDefinition {
  const existing = memberEntry(definition, identity)
  if ((existing !== undefined) === include) return definition
  const pokemon = { ...definition.pokemon }
  if (existing !== undefined) {
    delete pokemon[existing]
    return {
      ...definition,
      pokemon,
      groups: definition.groups.map((group) => ({
        ...group,
        pokemon: group.pokemon.filter((key) => key !== existing),
      })),
    }
  }
  if (identity.metLocation === undefined || identity.metLevel === undefined)
    throw new Error(i18n.t('collections:rescan'))
  const base = identityKey(identity)
  let key = base
  for (let n = 2; Object.hasOwn(pokemon, key); n++) key = base + '-' + n
  pokemon[key] = { ...identity }
  return { ...definition, pokemon }
}
