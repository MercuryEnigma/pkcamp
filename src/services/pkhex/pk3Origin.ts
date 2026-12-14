import type { PokemonOriginGame } from './types.ts'

const GEN3_ORIGIN: Readonly<Partial<Record<number, PokemonOriginGame>>> = {
  1: 'sapphire',
  2: 'ruby',
  3: 'emerald',
  4: 'firered',
  5: 'leafgreen',
  15: 'gamecube',
}

/** Read the origin field from the canonical decrypted PK3 bytes returned by PKHeX. */
export function pk3OriginGame(
  bytes: Uint8Array
): PokemonOriginGame | undefined {
  const storedSize = 0x50
  const partySize = 0x64
  if (bytes.length !== storedSize && bytes.length !== partySize)
    return undefined

  // Verify the PK3 checksum before interpreting offsets in the projection.
  // https://github.com/kwsch/PKHeX/blob/master/PKHeX.Core/PKM/PK3.cs
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let checksum = 0
  for (let offset = 0x20; offset < storedSize; offset += 2)
    checksum += data.getUint16(offset, true)
  if ((checksum & 0xffff) !== data.getUint16(0x1c, true)) return undefined

  const originVersion = (data.getUint16(0x46, true) >> 7) & 0xf
  return GEN3_ORIGIN[originVersion]
}
