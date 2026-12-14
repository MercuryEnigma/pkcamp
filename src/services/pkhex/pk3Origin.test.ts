import { describe, expect, it } from 'vitest'
import { pk3OriginGame } from './pk3Origin'

describe('PK3 origin', () => {
  it.each([
    [1, 'sapphire'],
    [2, 'ruby'],
    [3, 'emerald'],
    [4, 'firered'],
    [5, 'leafgreen'],
    [15, 'gamecube'],
    [0, undefined],
  ] as const)(
    'reads recorded version %i from a checksummed PK3',
    (version, origin) => {
      const bytes = new Uint8Array(100)
      const data = new DataView(bytes.buffer)
      const origins = (version << 7) | (4 << 11) | 5
      data.setUint16(0x46, origins, true)
      data.setUint16(0x1c, origins, true)
      expect(pk3OriginGame(bytes)).toBe(origin)
      expect(pk3OriginGame(bytes.subarray(0, 80))).toBe(origin)
      expect(pk3OriginGame(bytes.subarray(0, 64))).toBeUndefined()
      bytes[0x20] = 1
      expect(pk3OriginGame(bytes)).toBeUndefined()
    }
  )
})
