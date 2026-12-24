import { i18n } from '../i18n'
import {
  FAVORITES_ID,
  isBuiltInId,
} from '../../pages/pokestorage/lab/builtInCollections'
import type { CollectionDefinition } from '../../pages/pokestorage/lab/collectionTypes'
import { withMember, type PokemonIdentity } from './identity'

/**
 * One page's unsaved collection edits. Pages keep these in React state; the
 * service previews them (`collections.preview`) and writes them on Save
 * (`collections.saveEdits`). Every function here returns a new value.
 */
export interface CollectionEdits {
  /** New or changed definitions, by ID. */
  readonly changed: ReadonlyMap<string, CollectionDefinition>
  /** Saved collections that Save deletes. */
  readonly removed: ReadonlySet<string>
}

export const NO_EDITS: CollectionEdits = Object.freeze({
  changed: new Map<string, CollectionDefinition>(),
  removed: new Set<string>(),
})

export function hasEdits({ changed, removed }: CollectionEdits): boolean {
  return changed.size > 0 || removed.size > 0
}

function samePokemon(a: CollectionDefinition, b: CollectionDefinition) {
  const keys = Object.keys(a.pokemon)
  return (
    keys.length === Object.keys(b.pokemon).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b.pokemon, key) &&
        JSON.stringify(a.pokemon[key]) === JSON.stringify(b.pokemon[key])
    )
  )
}

function stage(
  committed: readonly CollectionDefinition[],
  edits: CollectionEdits,
  next: CollectionDefinition
): CollectionEdits {
  const original = committed.find((d) => d.id === next.id)
  const changed = new Map(edits.changed)
  // Undoing every change restores the saved definition, groups included.
  if (original && samePokemon(original, next)) changed.delete(next.id)
  else changed.set(next.id, next)
  return { ...edits, changed }
}

export function editMember(
  committed: readonly CollectionDefinition[],
  edits: CollectionEdits,
  collectionId: string,
  identity: PokemonIdentity,
  include: boolean
): CollectionEdits {
  const current =
    edits.changed.get(collectionId) ??
    committed.find((d) => d.id === collectionId)
  if (
    !current ||
    edits.removed.has(collectionId) ||
    (isBuiltInId(collectionId) && collectionId !== FAVORITES_ID)
  )
    throw new Error(i18n.t('collections:updateError'))
  const next = withMember(current, identity, include)
  return next === current ? edits : stage(committed, edits, next)
}

export function editCreate(
  committed: readonly CollectionDefinition[],
  edits: CollectionEdits,
  name: string,
  identity: PokemonIdentity
): CollectionEdits {
  const trimmed = name.trim()
  if (!trimmed) return edits
  const empty: CollectionDefinition = {
    schemaVersion: '1',
    id: crypto.randomUUID(),
    name: trimmed,
    metadata: { version: '1.0.0' },
    groups: [],
    pokemon: {},
  }
  return stage(committed, edits, withMember(empty, identity, true))
}

/** Built-ins stay. An unsaved collection simply leaves the batch. */
export function editRemove(
  committed: readonly CollectionDefinition[],
  edits: CollectionEdits,
  collectionId: string
): CollectionEdits {
  if (isBuiltInId(collectionId)) return edits
  const changed = new Map(edits.changed)
  changed.delete(collectionId)
  const removed = new Set(edits.removed)
  if (committed.some((d) => d.id === collectionId)) removed.add(collectionId)
  return { changed, removed }
}

export function editRestore(
  edits: CollectionEdits,
  collectionId: string
): CollectionEdits {
  if (!edits.removed.has(collectionId)) return edits
  const removed = new Set(edits.removed)
  removed.delete(collectionId)
  return { ...edits, removed }
}

/** Drops what Save wrote, so a retry sends only the rest. */
export function withoutSaved(
  edits: CollectionEdits,
  saved: readonly string[]
): CollectionEdits {
  if (!saved.length) return edits
  const changed = new Map(edits.changed)
  const removed = new Set(edits.removed)
  for (const id of saved) {
    changed.delete(id)
    removed.delete(id)
  }
  return { changed, removed }
}
