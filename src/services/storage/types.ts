import type { AdventureRef, AdventureSave } from './adventureStore'
import type { GameId, Generation } from '../saveLibrary'

/** Pokémon spaces in one Camp Site, matching a main-series box. */
export const CAMP_SITE_SIZE = 30
/** Camp Sites a generation starts with before the player changes it. */
export const DEFAULT_CAMP_SITE_COUNT = 10

/** One standalone `.pk*` file staying at a Camp Site. */
export interface CampPokemon {
  /** Stable file identity; a Pokémon's position is where it sits in `Camp`. */
  id: string
  fileName: string
  bytes: Uint8Array
  importedAt: string
}

/** Exactly `CAMP_SITE_SIZE` positions, with null for an empty space. */
export type CampSite = (CampPokemon | null)[]

export interface CampTransfer {
  ref: AdventureRef
  bytes: Uint8Array
  expected: string | null
}

/**
 * A generation's Camping Pokémon, addressed like main-series boxes: a
 * Pokémon lives at `sites[site][index]` and stays there until moved. The
 * number of sites is part of the stored data.
 */
export interface Camp {
  sites: CampSite[]
}

/** A Camp position, the Camp Site counterpart of a save's box slot. */
export interface CampPosition {
  site: number
  index: number
}

export interface StoredSave {
  bytes: Uint8Array
  updatedAt: Date
}

export interface StoredRom {
  bytes: Uint8Array
  /** File extension without the dot, e.g. `gba` or `nds`. */
  extension: string
}

/** Serialized ROM-derived Pokédex data kept beside a game's ROM. */
export interface StoredPokedex {
  bytes: Uint8Array
}

/** Player preferences that follow the player's selected storage. */
export interface StorageSettings {
  /** Sprite source id, or null for the app default. */
  spriteSourceId: string | null
  /** Color theme id, or null for the app default. */
  themeId: string | null
}

/**
 * Lab Zone preferences that follow the player's selected storage. Source ids
 * are the Lab's (Cabin game ids and Camp Sites); storage keeps them opaque.
 */
export interface LabSettings {
  /** Scanned sources, or null for every source that holds data. */
  sources: string[] | null
}

/** Where a collection entry was found, and a summary of that Pokémon. */
export type StoredCollectionMatch = (
  | {
      /** A Cabin's save. */
      gameId: GameId
      adventureId?: string
      location: 'party' | { box: number; slot: number }
      partySlot?: number
      boxName?: string
    }
  | {
      /** A Gen 3 Camp Site; `location` is its `CampPosition`. */
      camp: true
      location: CampPosition
    }
) & {
  species: number
  form: number
  nickname: string
  originalTrainerName: string
  originalTrainerId: number
  originalTrainerSecretId?: number
  pid?: number
  metLocation?: number
  metLevel?: number
  originGame?: string
  isEgg?: boolean
  level: number
  shiny: boolean
  /** Names, for filtering; absent in results stored before they were kept. */
  moves?: string[]
  ability?: string
  nature?: string
  heldItem?: string
  ribbons?: string[]
}

/** One collection's last scan result, stored at pokedex/{collectionId}.json. */
export interface StoredCollectionResult {
  /** File-format version. */
  version: 2 | 3
  collectionId: string
  collectionName: string
  /** Definition `metadata.version` at scan time. */
  collectionVersion: string
  /** ISO timestamp. */
  scannedAt: string
  /** Cabins scanned, with the save timestamp each scan read. */
  sources: { gameId: GameId; adventureId?: string; saveUpdatedAt: string }[]
  /**
   * Set when Camp Sites were scanned: a digest of which Camp Pokémon sat
   * where, so a Camp change marks the result stale. Camps have no timestamp.
   */
  campFingerprint?: string
  owned: number
  /** Seen but not currently owned. */
  seen: number
  total: number
  entries: Record<
    string,
    {
      status: 'owned' | 'seen' | 'unseen'
      /** ISO; set the first scan that matched. */
      firstOwnedAt?: string
      /** ISO; the latest scan that matched. */
      lastOwnedAt?: string
      /** Display data only, never a current location. */
      lastKnown?: Pick<
        StoredCollectionMatch,
        | 'species'
        | 'form'
        | 'nickname'
        | 'level'
        | 'shiny'
        | 'originalTrainerName'
        | 'isEgg'
      >
      matches: StoredCollectionMatch[]
    }
  >
}

/**
 * One place a player's data can live: browser-local IndexedDB, Dropbox, or a
 * future cloud store. Every provider stores the same data with the same
 * meaning, so the rest of the app never knows which one is active.
 *
 * Saves are kept per calendar day. The first `putSave` of a day starts that
 * day's entry and keeps the latest earlier day's save as its previous save;
 * later saves that day replace only the current save. Days without a change
 * have no entry.
 */
export interface StorageProvider {
  readonly id: 'local' | 'dropbox'
  readonly label: string
  readonly adventures?: AdventureStore

  /** The newest save for a game, or null if none is stored. */
  getSave(gameId: GameId): Promise<StoredSave | null>
  /** Checks the save slot without downloading its bytes. */
  hasSave(gameId: GameId): Promise<boolean>
  /** The save that the newest day's first update replaced, if any. */
  getPreviousSave(gameId: GameId): Promise<Uint8Array | null>
  putSave(gameId: GameId, bytes: Uint8Array): Promise<void>
  /**
   * Removes every stored current and previous save for a game. Its ROM and
   * hardware backups are kept.
   */
  discardSave(gameId: GameId): Promise<void>
  /** Days with a stored save file, as `YYYY-MM-DD`, oldest first. */
  listSaveDays(gameId: GameId): Promise<string[]>

  /**
   * Keeps the save read from a game cartridge just before PkCamp overwrites
   * it, as `hardware.sav` in today's folder. It is neither the current nor
   * the previous save, and a second backup on the same day replaces it.
   */
  putHardwareSave(gameId: GameId, bytes: Uint8Array): Promise<void>
  /** The newest hardware backup for a game, or null if none is stored. */
  getHardwareSave(gameId: GameId): Promise<StoredSave | null>

  getRom(gameId: GameId): Promise<StoredRom | null>
  /** Checks the ROM slot without downloading its bytes. */
  hasRom(gameId: GameId): Promise<boolean>
  putRom(gameId: GameId, rom: StoredRom): Promise<void>
  discardRom(gameId: GameId): Promise<void>

  getPokedex(gameId: GameId): Promise<StoredPokedex | null>
  putPokedex(gameId: GameId, pokedex: StoredPokedex): Promise<void>
  discardPokedex(gameId: GameId): Promise<void>

  /** A generation's Camp; a new generation has the default site count. */
  getCamp(generation: Generation): Promise<Camp>
  /** Replaces a generation's whole Camp. */
  saveCamp(
    generation: Generation,
    camp: Camp,
    transfer?: CampTransfer
  ): Promise<void | AdventureSave>

  /** A collection's last stored result, or null if it has never been scanned. */
  getCollectionResult(
    collectionId: string
  ): Promise<StoredCollectionResult | null>
  /** Replaces a collection's stored result. */
  putCollectionResult(result: StoredCollectionResult): Promise<void>
  /** Removes a collection's stored result. Missing is fine. */
  discardCollectionResult(collectionId: string): Promise<void>

  getSettings(): Promise<StorageSettings>
  saveSettings(settings: StorageSettings): Promise<void>

  getLabSettings(): Promise<LabSettings>
  saveLabSettings(settings: LabSettings): Promise<void>
  /**
   * Uploaded collection definitions as parsed JSON, one file each; files
   * that are not JSON are skipped. The Lab validates them on load.
   */
  listLabCollections(): Promise<unknown[]>
  putLabCollection(collectionId: string, definition: unknown): Promise<void>
  /** Missing is fine. */
  discardLabCollection(collectionId: string): Promise<void>

  /**
   * Loads what the Camp Zone shows first (newest saves, Camps, settings)
   * ahead of use. Does nothing where reads are already fast.
   */
  prefetch(): Promise<void>
}

/**
 * The active provider cannot be reached (offline, expired session, API
 * error). Callers show `message` and keep the player's unsaved changes;
 * nothing falls back to another provider.
 */
export class StorageUnavailableError extends Error {
  readonly providerId: StorageProvider['id']

  constructor(providerId: StorageProvider['id'], message: string) {
    super(message)
    this.name = 'StorageUnavailableError'
    this.providerId = providerId
  }
}
import type { AdventureStore } from './adventureStore'
