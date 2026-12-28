import { AdventureSelection } from './adventureSelection'
import { i18n } from '../i18n'
import { readGen3TrainerName } from '../emulator/gen3SaveSlots'
import type { Gen3GameId } from '../saveLibrary'
import type { FileStore, StoredFile } from './fileStore'
import type { StoredRom, StoredSave } from './types'

export const ORIGINAL_ADVENTURE = 'original'
export const ADVENTURE_ID = /^[a-z0-9][a-z0-9-]{0,79}$/
const SHA256 = /^[a-f0-9]{64}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

export interface AdventureRef {
  gameId: Gen3GameId
  adventureId: string
}

export type AdventureSource =
  | { kind: 'stock'; romHash?: string }
  | {
      kind: 'hack'
      slug: string
      title?: string
      baseSha1?: string
      outputHash: string
      inspectable: boolean
    }

interface SaveCommit {
  id: string
  savedAt: string
  trainer: string | null
  order: number
}

interface SaveDay {
  current: SaveCommit
  previous?: SaveCommit
}

interface AdventureRecord {
  id: string
  name: string
  source: AdventureSource
  lastPlayedAt: string | null
  days: Record<string, SaveDay>
  legacyFingerprint?: string | null
}

interface AdventureIndex {
  campTransfer?: string
  version: 1
  activeId: string
  order: number
  records: Record<string, AdventureRecord>
}

export interface Adventure {
  id: string
  name: string
  source: AdventureSource
  lastPlayedAt: string | null
  save: SaveCommit | null
}

export function incompatibleHack(adventure: Adventure | null) {
  return adventure?.source.kind === 'hack' && !adventure.source.inspectable
}

export function latestAdventureSave(rows: readonly Adventure[]) {
  return rows.reduce<Adventure['save']>((latest, { save }) => {
    if (!save) return latest
    if (
      !latest ||
      save.savedAt > latest.savedAt ||
      (save.savedAt === latest.savedAt && save.order > latest.order)
    )
      return save
    return latest
  }, null)
}

export interface AdventureListing {
  activeId: string
  adventures: Adventure[]
  legacyRecovery: boolean
}

export interface AdventureSave extends StoredSave {
  commitId: string
}

export class AdventureConflict extends Error {
  constructor() {
    super(i18n.t('arcade:adventures.saveConflict'))
  }
}

interface LegacySave {
  day: string
  fingerprint: string
  file: StoredFile
  commit: SaveCommit
}

function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function indexPath(gameId: Gen3GameId): string {
  return `saves/${gameId}/adventures/index.json`
}

function snapshotPath(ref: AdventureRef, id: string): string {
  if (!ADVENTURE_ID.test(ref.adventureId) || !ADVENTURE_ID.test(id))
    throw new Error(i18n.t('arcade:adventures.invalidRun'))
  return `saves/${ref.gameId}/adventures/${ref.adventureId}/snapshots/${id}.sav`
}

function newestDay(record: AdventureRecord): string | undefined {
  return Object.keys(record.days).sort().at(-1)
}

function newestCommit(record: AdventureRecord): SaveCommit | null {
  const day = newestDay(record)
  return day ? record.days[day].current : null
}

function syntheticOriginal(): AdventureRecord {
  return {
    id: ORIGINAL_ADVENTURE,
    name: '',
    source: { kind: 'stock' },
    lastPlayedAt: null,
    days: {},
  }
}

function view(record: AdventureRecord, legacy: LegacySave | null): Adventure {
  const { id, name, source, lastPlayedAt, legacyFingerprint } = record
  return {
    id,
    name,
    source,
    lastPlayedAt,
    save:
      newestCommit(record) ??
      (legacyFingerprint === undefined ? (legacy?.commit ?? null) : null),
  }
}

export async function hashBytes(
  bytes: Uint8Array,
  algorithm: 'SHA-1' | 'SHA-256' = 'SHA-256'
): Promise<string> {
  const digest = await crypto.subtle.digest(algorithm, bytes.slice())
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

function romPath(hash: string, extension: string): string {
  if (!SHA256.test(hash) || !/^[a-z0-9]+$/.test(extension))
    throw new Error(i18n.t('arcade:adventures.invalidRom'))
  return `roms/${hash}.${extension}`
}

function storedSave(file: StoredFile, commit: SaveCommit): AdventureSave {
  return {
    bytes: file.bytes,
    updatedAt: new Date(commit.savedAt),
    commitId: commit.id,
  }
}

function decodeIndex(bytes: Uint8Array): AdventureIndex {
  const index = JSON.parse(new TextDecoder().decode(bytes)) as AdventureIndex
  if (
    index?.version !== 1 ||
    !index.records ||
    !index.records.original ||
    !index.records[index.activeId] ||
    !Number.isSafeInteger(index.order) ||
    Object.entries(index.records).some(
      ([id, record]) =>
        !ADVENTURE_ID.test(id) ||
        record.id !== id ||
        !record.days ||
        !record.source ||
        !['stock', 'hack'].includes(record.source.kind)
    )
  )
    throw new Error(i18n.t('arcade:adventures.invalidIndex'))
  return index
}

export class AdventureStore {
  private readonly selections = new Map<Gen3GameId, AdventureSelection>()

  selection(gameId: Gen3GameId) {
    let selection = this.selections.get(gameId)
    if (!selection) {
      selection = new AdventureSelection(this, gameId)
      this.selections.set(gameId, selection)
    }
    return selection
  }

  private readonly store: FileStore
  private readonly now: () => Date

  private readonly draftKey: string
  constructor(store: FileStore, now = () => new Date(), scope = 'local') {
    this.draftKey = 'pkcamp:arcade:draft:' + scope
    this.store = store
    this.now = now
  }

  private async readIndex(gameId: Gen3GameId) {
    const file = await this.store.readVersioned(indexPath(gameId))
    const index: AdventureIndex = file
      ? decodeIndex(file.bytes)
      : {
          version: 1,
          activeId: ORIGINAL_ADVENTURE,
          order: 0,
          records: { original: syntheticOriginal() },
        }
    return { index, version: file?.version ?? null }
  }

  private async readLegacy(gameId: Gen3GameId): Promise<LegacySave | null> {
    const folder = `saves/${gameId}`
    const entries = await (this.store.listFresh?.(folder) ??
      this.store.list(folder))
    const days = entries
      .filter((entry) => entry.kind === 'folder' && DAY.test(entry.name))
      .map((entry) => entry.name)
      .sort()
      .reverse()
    for (const day of days) {
      const file = await this.store.readVersioned(
        `${folder}/${day}/current.sav`
      )
      if (!file) continue
      const hash = await hashBytes(file.bytes)
      return {
        day,
        file,
        fingerprint: `${day}/${hash}`,
        commit: {
          id: `legacy-${hash}`,
          savedAt: file.modified.toISOString(),
          trainer: readGen3TrainerName(file.bytes),
          order: 0,
        },
      }
    }
    return null
  }

  /** A subsequent Camp writer must fence any unfinished index write before
   * replacing its prepared manifest. A reader just checks the commit marker. */
  async campCommitted(gameId: Gen3GameId, id: string, fence: boolean) {
    if (!fence) return (await this.readIndex(gameId)).index.campTransfer === id
    return this.update(gameId, (index) => {
      if (index.campTransfer === id) return { value: true, changed: false }
      index.campTransfer = 'cancelled-' + id
      return { value: false, changed: true }
    })
  }

  async list(gameId: Gen3GameId): Promise<AdventureListing> {
    const [{ index }, legacy] = await Promise.all([
      this.readIndex(gameId),
      this.readLegacy(gameId),
    ])
    const fingerprint = index.records.original.legacyFingerprint
    const adventures = Object.values(index.records).map((record) =>
      view(record, record.id === ORIGINAL_ADVENTURE ? legacy : null)
    )
    // Older versions could select an empty run even with a usable save.
    const selected = adventures.find((row) => row.id === index.activeId)
    const latest = selected?.save ?? latestAdventureSave(adventures)
    return {
      activeId: latest
        ? adventures.find((row) => row.save === latest)!.id
        : ORIGINAL_ADVENTURE,
      adventures,
      legacyRecovery: Boolean(
        legacy &&
        fingerprint !== undefined &&
        fingerprint !== legacy.fingerprint
      ),
    }
  }

  async active(gameId: Gen3GameId): Promise<Adventure> {
    const { activeId, adventures } = await this.list(gameId)
    return adventures.find((row) => row.id === activeId)!
  }

  async get(ref: AdventureRef): Promise<Adventure | null> {
    const { index } = await this.readIndex(ref.gameId)
    if (
      !ADVENTURE_ID.test(ref.adventureId) ||
      !Object.hasOwn(index.records, ref.adventureId)
    )
      return this.pending(ref)
    const record = index.records[ref.adventureId]
    if (!record) return null
    const legacy =
      record.id === ORIGINAL_ADVENTURE && record.legacyFingerprint === undefined
        ? await this.readLegacy(ref.gameId)
        : null
    return view(record, legacy)
  }

  // One immutable snapshot per cartridge. The current index is always
  // checked again on entry, so a different run or newer commit wins.
  private readonly warmSaves = new Map<
    Gen3GameId,
    {
      path: string
      file: Promise<StoredFile | null>
    }
  >()

  preloadSave(gameId: Gen3GameId, adventure: Adventure): void {
    const commit = adventure.save
    // Legacy files live at mutable daily paths and were read by list().
    if (
      !commit ||
      !ADVENTURE_ID.test(commit.id) ||
      commit.id.startsWith('legacy-')
    )
      return
    const path = snapshotPath({ gameId, adventureId: adventure.id }, commit.id)
    if (this.warmSaves.get(gameId)?.path === path) return
    const file = this.store.readVersioned(path).catch(() => null)
    this.warmSaves.set(gameId, { path, file })
    void file.then((result) => {
      if (!result && this.warmSaves.get(gameId)?.file === file)
        this.warmSaves.delete(gameId)
    })
  }

  async getSave(ref: AdventureRef): Promise<AdventureSave | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const { index } = await this.readIndex(ref.gameId)
      const record = Object.hasOwn(index.records, ref.adventureId)
        ? index.records[ref.adventureId]
        : undefined
      if (!record) return null
      if (
        record.id === ORIGINAL_ADVENTURE &&
        record.legacyFingerprint === undefined
      ) {
        const legacy = await this.readLegacy(ref.gameId)
        return legacy ? storedSave(legacy.file, legacy.commit) : null
      }
      const commit = newestCommit(record)
      if (!commit) return null
      // Snapshot IDs are immutable. A just-superseded snapshot can disappear
      // between reading the index and reading the file.
      const path = snapshotPath(ref, commit.id)
      const warm = this.warmSaves.get(ref.gameId)
      if (warm?.path === path) {
        const file = await warm.file
        if (file)
          return storedSave({ ...file, bytes: file.bytes.slice() }, commit)
      }
      const file = await this.store.readVersioned(path)
      if (file) return storedSave(file, commit)
    }
    throw new Error(i18n.t('arcade:adventures.missingSnapshot'))
  }

  async previous(ref: AdventureRef): Promise<Uint8Array | null> {
    const { index } = await this.readIndex(ref.gameId)
    const record = index.records[ref.adventureId]
    if (!record) return null
    const day = newestDay(record)
    if (!day) {
      const legacy =
        record.id === ORIGINAL_ADVENTURE &&
        record.legacyFingerprint === undefined
          ? await this.readLegacy(ref.gameId)
          : null
      return legacy
        ? ((
            await this.store.readVersioned(
              `saves/${ref.gameId}/${legacy.day}/previous.sav`
            )
          )?.bytes ?? null)
        : null
    }
    const previous = record.days[day].previous
    return previous
      ? ((await this.store.readVersioned(snapshotPath(ref, previous.id)))
          ?.bytes ?? null)
      : null
  }

  private async update<T>(
    gameId: Gen3GameId,
    edit: (
      index: AdventureIndex
    ) =>
      Promise<{ value: T; changed: boolean }> | { value: T; changed: boolean }
  ): Promise<T> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { index, version } = await this.readIndex(gameId)
      const result = await edit(index)
      if (!result.changed) return result.value
      if (
        await this.store.writeIfVersion(
          indexPath(gameId),
          new TextEncoder().encode(JSON.stringify(index)),
          version
        )
      ) {
        this.selection(gameId).committed()
        return result.value
      }
    }
    throw new AdventureConflict()
  }

  /** A new run survives the picker → player document change in this tab.
   * Its first real save creates and selects the adventure in one index write. */
  begin(gameId: Gen3GameId, name: string, source: AdventureSource) {
    const id = crypto.randomUUID()
    const row: Adventure = { id, name, source, lastPlayedAt: null, save: null }
    sessionStorage.setItem(this.draftKey, JSON.stringify({ gameId, row }))
    return id
  }

  pending({ gameId, adventureId }: AdventureRef): Adventure | null {
    try {
      const raw = sessionStorage.getItem(this.draftKey)
      if (!raw) return null
      const draft = JSON.parse(raw)
      return draft.gameId === gameId &&
        draft.row.id === adventureId &&
        ADVENTURE_ID.test(adventureId)
        ? draft.row
        : null
    } catch {
      return null
    }
  }

  dropPending(ref: AdventureRef) {
    if (this.pending(ref)) sessionStorage.removeItem(this.draftKey)
  }

  async create(
    gameId: Gen3GameId,
    name: string,
    source: AdventureSource,
    reuseHack = false
  ): Promise<string> {
    const id = crypto.randomUUID()
    return this.update(gameId, (index) => {
      if (reuseHack && source.kind === 'hack') {
        const existing = Object.values(index.records)
          .filter(
            (record) =>
              record.source.kind === 'hack' &&
              record.source.outputHash === source.outputHash
          )
          .sort((a, b) =>
            (b.lastPlayedAt ?? newestCommit(b)?.savedAt ?? '').localeCompare(
              a.lastPlayedAt ?? newestCommit(a)?.savedAt ?? ''
            )
          )[0]
        if (existing) return { value: existing.id, changed: false }
      }
      index.records[id] = {
        id,
        name: name.trim(),
        source,
        lastPlayedAt: null,
        days: {},
      }
      return { value: id, changed: true }
    })
  }

  /** The picker and Lab both persist selection before leaving their screen. */
  async setActive(ref: AdventureRef): Promise<void> {
    if (this.pending(ref)) return
    await this.update(ref.gameId, (index) => {
      if (
        !ADVENTURE_ID.test(ref.adventureId) ||
        !Object.hasOwn(index.records, ref.adventureId)
      )
        throw new Error(i18n.t('arcade:adventures.invalidRun'))
      const changed = index.activeId !== ref.adventureId
      index.activeId = ref.adventureId
      return { value: undefined, changed }
    })
  }

  /** A slow boot in another tab must never change the selected adventure. */
  async markPlayed(ref: AdventureRef, romHash?: string): Promise<void> {
    if (this.pending(ref)) return
    await this.update(ref.gameId, (index) => {
      const record = Object.hasOwn(index.records, ref.adventureId)
        ? index.records[ref.adventureId]
        : null
      if (!record) throw new Error(i18n.t('arcade:adventures.invalidRun'))
      record.lastPlayedAt = this.now().toISOString()
      if (romHash && record.source.kind === 'stock' && !record.source.romHash)
        record.source.romHash = romHash
      return { value: undefined, changed: true }
    })
  }

  async linkStockRom(ref: AdventureRef, rom: StoredRom): Promise<void> {
    const romHash = await this.putRom(rom)
    await this.update(ref.gameId, (index) => {
      const record = index.records[ref.adventureId]
      if (
        record?.source.kind !== 'stock' ||
        (record.source.romHash && record.source.romHash !== romHash)
      )
        throw new Error(i18n.t('arcade:adventures.wrongRom'))
      record.source.romHash = romHash
      return { value: undefined, changed: true }
    })
  }

  private async stage(
    ref: AdventureRef,
    bytes: Uint8Array,
    id: string,
    date: Date
  ): Promise<void> {
    const path = snapshotPath(ref, id)
    if (await this.store.writeIfVersion(path, bytes, null, date)) return
    const existing = await this.store.readVersioned(path)
    if (
      !existing ||
      (await hashBytes(existing.bytes)) !== (await hashBytes(bytes))
    )
      throw new AdventureConflict()
  }

  async commit(
    ref: AdventureRef,
    bytes: Uint8Array,
    expected: string | null,
    operationId?: string,
    trainer = readGen3TrainerName(bytes),
    retainCurrent = false,
    prepareCamp?: () => Promise<void>
  ): Promise<AdventureSave> {
    const date = this.now()
    const id =
      operationId ??
      `save-${(
        await hashBytes(
          new TextEncoder().encode(
            `${expected ?? ''}/${await hashBytes(bytes)}`
          )
        )
      ).slice(0, 56)}`
    await this.stage(ref, bytes, id, date)
    let prepared = false
    const result = await this.update<{
      commit: SaveCommit
      superseded?: string
    }>(ref.gameId, async (index) => {
      const draft = this.pending(ref)
      if (draft && !Object.hasOwn(index.records, ref.adventureId)) {
        index.records[ref.adventureId] = {
          id: ref.adventureId,
          name: draft.name,
          source: draft.source,
          lastPlayedAt: date.toISOString(),
          days: {},
        }
        index.activeId = ref.adventureId
      }
      const record = Object.hasOwn(index.records, ref.adventureId)
        ? index.records[ref.adventureId]
        : null
      if (!record) throw new Error(i18n.t('arcade:adventures.invalidRun'))
      const current = newestCommit(record)
      if (current?.id === id)
        return { value: { commit: current }, changed: false }
      const legacy =
        record.id === ORIGINAL_ADVENTURE &&
        record.legacyFingerprint === undefined
          ? await this.readLegacy(ref.gameId)
          : null
      if ((current?.id ?? legacy?.commit.id ?? null) !== expected)
        throw new AdventureConflict()
      if (
        record.id === ORIGINAL_ADVENTURE &&
        record.legacyFingerprint === undefined
      ) {
        record.legacyFingerprint = legacy?.fingerprint ?? null
        if (legacy) await this.adoptLegacy(ref, record, legacy, `${id}-legacy`)
      }
      if (prepareCamp) {
        // Never replay a prepared transfer against another index version.
        if (prepared) throw new AdventureConflict()
        await prepareCamp()
        prepared = true
        index.campTransfer = id
      }
      const previousDay = newestDay(record)
      const day = [previousDay ?? '', localDay(date)].sort()[1]
      const commit: SaveCommit = {
        id,
        savedAt: date.toISOString(),
        trainer,
        order: ++index.order,
      }
      const superseded = record.days[day]?.current.id
      const previous =
        previousDay === day && !retainCurrent
          ? record.days[day]?.previous
          : (newestCommit(record) ?? undefined)
      record.days[day] = { current: commit, previous }
      const retained = Object.values(record.days).some(
        (item) =>
          item.current.id === superseded || item.previous?.id === superseded
      )
      return {
        value: { commit, superseded: retained ? undefined : superseded },
        changed: true,
      }
    })
    this.dropPending(ref)
    if (result.superseded)
      await this.store
        .delete(snapshotPath(ref, result.superseded))
        .catch(() => {})
    return {
      bytes: bytes.slice(),
      commitId: id,
      updatedAt: new Date(result.commit.savedAt),
    }
  }

  async restorePrevious(
    ref: AdventureRef,
    expected: string
  ): Promise<AdventureSave | null> {
    const bytes = await this.previous(ref)
    return bytes
      ? this.commit(ref, bytes, expected, undefined, undefined, true)
      : null
  }

  private async adoptLegacy(
    ref: AdventureRef,
    record: AdventureRecord,
    legacy: LegacySave,
    prefix: string
  ) {
    const previousFile = await this.store.readVersioned(
      `saves/${ref.gameId}/${legacy.day}/previous.sav`
    )
    const previous = previousFile
      ? {
          id: `${prefix}-previous`,
          savedAt: previousFile.modified.toISOString(),
          trainer: readGen3TrainerName(previousFile.bytes),
          order: 0,
        }
      : undefined
    if (previousFile && previous)
      await this.stage(
        ref,
        previousFile.bytes,
        previous.id,
        previousFile.modified
      )
    const current = { ...legacy.commit, id: prefix }
    await this.stage(ref, legacy.file.bytes, current.id, legacy.file.modified)
    record.days[legacy.day] = { current, previous }
  }

  async discard(ref: AdventureRef, expected: string | null): Promise<void> {
    await this.update(ref.gameId, async (index) => {
      const record = index.records[ref.adventureId]
      if (!record) return { value: undefined, changed: false }
      const legacy =
        record.id === ORIGINAL_ADVENTURE &&
        record.legacyFingerprint === undefined
          ? await this.readLegacy(ref.gameId)
          : null
      if ((newestCommit(record)?.id ?? legacy?.commit.id ?? null) !== expected)
        throw new AdventureConflict()
      record.days = {}
      if (
        ref.adventureId === ORIGINAL_ADVENTURE &&
        record.legacyFingerprint === undefined
      )
        record.legacyFingerprint = legacy?.fingerprint ?? null
      return { value: undefined, changed: true }
    })
  }

  async recoverLegacy(
    gameId: Gen3GameId,
    name: string
  ): Promise<string | null> {
    const legacy = await this.readLegacy(gameId)
    if (!legacy) return null
    const id = crypto.randomUUID()
    return this.update(gameId, async (index) => {
      const original = index.records.original
      if (
        original.legacyFingerprint === undefined ||
        original.legacyFingerprint === legacy.fingerprint
      )
        return { value: null, changed: false }
      const record = {
        ...syntheticOriginal(),
        id,
        name,
        source: structuredClone(original.source),
      }
      await this.adoptLegacy(
        { gameId, adventureId: id },
        record,
        legacy,
        crypto.randomUUID()
      )
      index.records[id] = record
      original.legacyFingerprint = legacy.fingerprint
      return { value: id, changed: true }
    })
  }

  async putRom(rom: StoredRom): Promise<string> {
    const hash = await hashBytes(rom.bytes)
    await this.store.writeIfVersion(
      romPath(hash, rom.extension),
      rom.bytes,
      null
    )
    return hash
  }

  async getRom(hash: string, extension = 'gba'): Promise<StoredRom | null> {
    const path = romPath(hash, extension)
    const file =
      (await this.store.read(path)) ?? (await this.store.readVersioned(path))
    return file ? { bytes: file.bytes, extension } : null
  }

  async putBaseRom(rom: StoredRom, sha1: string): Promise<void> {
    if (
      !/^[a-f0-9]{40}$/.test(sha1) ||
      (await hashBytes(rom.bytes, 'SHA-1')) !== sha1
    )
      throw new Error(i18n.t('arcade:adventures.wrongRom'))
    const hash = await this.putRom(rom)
    await this.store.writeIfVersion(
      `roms/bases/${sha1}.json`,
      new TextEncoder().encode(hash),
      null
    )
  }

  async getBaseRom(sha1: string): Promise<StoredRom | null> {
    if (!/^[a-f0-9]{40}$/.test(sha1)) return null
    const link = await this.store.readVersioned(`roms/bases/${sha1}.json`)
    const hash = link && new TextDecoder().decode(link.bytes)
    return hash && SHA256.test(hash) ? this.getRom(hash) : null
  }

  /** Returns true when the local calendar-day files belong in their own branch. */
  async copyDivergentLegacy(
    gameId: Gen3GameId,
    target: AdventureStore
  ): Promise<boolean> {
    const [{ index: local }, { index: remote }, localHead, remoteHead] =
      await Promise.all([
        this.readIndex(gameId),
        target.readIndex(gameId),
        this.readLegacy(gameId),
        target.readLegacy(gameId),
      ])
    if (!localHead) return false
    if (
      local.records.original.legacyFingerprint === localHead.fingerprint &&
      remote.records.original.legacyFingerprint !== undefined
    )
      return Boolean(
        remoteHead && remoteHead.fingerprint !== localHead.fingerprint
      )
    if (
      remote.records.original.legacyFingerprint === undefined &&
      (!remoteHead || remoteHead.fingerprint === localHead.fingerprint)
    )
      return false

    const root = `saves/${gameId}`
    const entries = await this.store.list(root)
    const days: {
      day: string
      current: StoredFile
      previous: StoredFile | null
      currentHash: string
      previousHash: string | null
    }[] = []
    for (const entry of entries) {
      if (entry.kind !== 'folder' || !DAY.test(entry.name)) continue
      const [current, previous] = await Promise.all([
        this.store.read(`${root}/${entry.name}/current.sav`),
        this.store.read(`${root}/${entry.name}/previous.sav`),
      ])
      if (!current) continue
      const currentHash = await hashBytes(current.bytes)
      const previousHash = previous ? await hashBytes(previous.bytes) : null
      days.push({
        day: entry.name,
        current,
        previous,
        currentHash,
        previousHash,
      })
    }
    days.sort((a, b) => a.day.localeCompare(b.day))
    const digest = await hashBytes(
      new TextEncoder().encode(
        JSON.stringify(
          days.map((day) => [day.day, day.currentHash, day.previousHash])
        )
      )
    )
    const id = `local-${digest}`
    const ref = { gameId, adventureId: id }
    const legacyRom = await this.store.read(`${root}/${gameId}.gba`)
    const romHash = legacyRom
      ? await target.putRom({ extension: 'gba', bytes: legacyRom.bytes })
      : undefined
    await target.update(gameId, async (index) => {
      if (index.records[id]) return { value: undefined, changed: false }
      const record: AdventureRecord = {
        id,
        name: i18n.t('arcade:adventures.localCopy', {
          name: i18n.t('arcade:adventures.original'),
        }),
        source: { kind: 'stock', romHash },
        lastPlayedAt: null,
        days: {},
      }
      for (const day of days) {
        const copy = async (
          file: StoredFile,
          suffix: 'current' | 'previous'
        ): Promise<SaveCommit> => {
          const commitId = `import-${day.day}-${suffix}`
          await target.stage(ref, file.bytes, commitId, file.modified)
          return {
            id: commitId,
            savedAt: file.modified.toISOString(),
            trainer: readGen3TrainerName(file.bytes),
            order: ++index.order,
          }
        }
        record.days[day.day] = {
          current: await copy(day.current, 'current'),
          previous: day.previous
            ? await copy(day.previous, 'previous')
            : undefined,
        }
      }
      index.records[id] = record
      return { value: undefined, changed: true }
    })
    return true
  }

  /** Copies only committed references, staging each branch before publishing it. */
  async copyTo(gameId: Gen3GameId, target: AdventureStore): Promise<void> {
    const { index, version } = await this.readIndex(gameId)
    if (!version) return
    const targetLegacy = await target.readLegacy(gameId)
    for (const record of Object.values(index.records)) {
      if (record.source.kind === 'hack' && record.source.baseSha1) {
        const rom = await this.getBaseRom(record.source.baseSha1)
        if (rom) await target.putBaseRom(rom, record.source.baseSha1)
      }
      if (record.source.kind === 'stock' && record.source.romHash) {
        const rom = await this.getRom(record.source.romHash)
        if (rom) await target.putRom(rom)
      }
      if (
        record.id === ORIGINAL_ADVENTURE &&
        record.legacyFingerprint === undefined &&
        !record.lastPlayedAt &&
        !Object.keys(record.days).length
      )
        continue
      const sourceRef = { gameId, adventureId: record.id }
      const signature = await hashBytes(
        new TextEncoder().encode(
          JSON.stringify([record.id, record.source, record.days])
        )
      )
      await target.update(gameId, async (destination) => {
        const existing = destination.records[record.id]
        const collision =
          existing &&
          (Object.keys(existing.days).length > 0 ||
            (record.id === ORIGINAL_ADVENTURE && Boolean(targetLegacy)))
        if (
          collision &&
          JSON.stringify([existing.source, existing.days]) ===
            JSON.stringify([record.source, record.days])
        )
          return { value: undefined, changed: false }
        const id = collision ? `local-${signature}` : record.id
        if (collision && destination.records[id])
          return { value: undefined, changed: false }
        const copy = structuredClone(record)
        copy.id = id
        if (id !== record.id)
          copy.name = i18n.t('arcade:adventures.localCopy', {
            name: copy.name || i18n.t('arcade:adventures.original'),
          })
        for (const day of Object.values(copy.days)) {
          for (const commit of [day.current, day.previous]) {
            if (!commit) continue
            const file = await this.store.readVersioned(
              snapshotPath(sourceRef, commit.id)
            )
            if (!file)
              throw new Error(i18n.t('arcade:adventures.missingSnapshot'))
            await target.stage(
              { gameId, adventureId: id },
              file.bytes,
              commit.id,
              file.modified
            )
            destination.order = Math.max(destination.order, commit.order)
          }
        }
        const wasEmpty =
          !targetLegacy &&
          Object.values(destination.records).every(
            (item) =>
              item.id === ORIGINAL_ADVENTURE &&
              !item.lastPlayedAt &&
              !newestCommit(item)
          )
        destination.records[id] = copy
        if (
          index.activeId === record.id &&
          (wasEmpty ||
            (destination.activeId === ORIGINAL_ADVENTURE &&
              !targetLegacy &&
              !destination.records.original.lastPlayedAt &&
              !newestCommit(destination.records.original)))
        )
          destination.activeId = id
        return { value: undefined, changed: true }
      })
    }
  }
}
