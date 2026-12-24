import { describe, expect, it } from 'vitest'
import { pokemonIdentity } from './identity'

const mon = {
  pid: 0x12345678,
  originalTrainerId: 1,
  originalTrainerSecretId: 2,
  originGame: 'emerald',
  metLocation: 16,
  metLevel: 0,
  isEgg: false,
}

describe('pokemonIdentity', () => {
  it('gives an Egg no identity, so it cannot be favorited or collected', () => {
    expect(pokemonIdentity(mon)).not.toBeNull()
    expect(pokemonIdentity({ ...mon, isEgg: true })).toBeNull()
  })
})
