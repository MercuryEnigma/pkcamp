import { gbaGameCode } from '../emulator/gbaRom'
import { i18n } from '../i18n'
import { localFileStore } from '../storage'
import { hashBytes, type AdventureSource } from '../storage/adventureStore'

type HackSource = Extract<AdventureSource, { kind: 'hack' }>
const MAX_ROM_BYTES = 32 * 1024 * 1024

function patchedPath(hash: string): string {
  if (!/^[a-f0-9]{64}$/.test(hash))
    throw new Error(i18n.t('arcade:adventures.wrongRom'))
  return `patched-roms/${hash}.gba`
}

export async function getPatchedRom(
  source: Pick<HackSource, 'outputHash'>
): Promise<Uint8Array | null> {
  const cached = await localFileStore.read(patchedPath(source.outputHash))
  if (!cached || (await hashBytes(cached.bytes)) !== source.outputHash)
    return null
  return cached.bytes
}

/** Caches a patched ROM on this device only. It is never synced. */
export async function cachePatchedRom(
  source: Pick<HackSource, 'outputHash'>,
  bytes: Uint8Array
): Promise<void> {
  if (bytes.length > MAX_ROM_BYTES)
    throw new Error(i18n.t('arcade:adventures.wrongRom'))
  if ((await hashBytes(bytes)) !== source.outputHash)
    throw new Error(i18n.t('arcade:adventures.wrongRom'))
  void navigator.storage?.persist?.().catch(() => {})
  await localFileStore.write(patchedPath(source.outputHash), bytes)
}

export async function importHackRom(
  file: File
): Promise<HackSource & { title: string }> {
  const title = file.name.replace(/\.gba$/i, '').trim()
  if (!title || !/\.gba$/i.test(file.name) || file.size > MAX_ROM_BYTES)
    throw new Error(i18n.t('arcade:adventures.invalidRom'))
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!gbaGameCode(bytes))
    throw new Error(i18n.t('arcade:adventures.invalidRom'))
  const outputHash = await hashBytes(bytes)
  await localFileStore.write(patchedPath(outputHash), bytes)
  void navigator.storage?.persist?.().catch(() => {})
  return {
    kind: 'hack',
    title,
    slug: outputHash,
    outputHash,
    inspectable: false,
  }
}
