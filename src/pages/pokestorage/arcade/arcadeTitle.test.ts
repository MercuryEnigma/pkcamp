import { describe, expect, it } from 'vitest'
import { marqueeTitle, romTitle } from './arcadeTitle'

const hack = (title?: string, name = '') => ({
  name,
  source: {
    kind: 'hack' as const,
    slug: 'emerald-legacy',
    title,
    outputHash: 'hash',
    inspectable: true,
  },
})

describe('marquee title', () => {
  it('names the original trainer, then the ROM', () => {
    expect(
      marqueeTitle(
        romTitle(hack('Pokémon Emerald Legacy (1.1.4)'), 'Pokémon Emerald'),
        'Cha1'
      )
    ).toBe('Cha1 · Pokémon Emerald Legacy (1.1.4)')
  })

  it('uses the stock game for stock adventures', () => {
    const stock = { name: '', source: { kind: 'stock' as const } }
    expect(marqueeTitle(romTitle(stock, 'Pokémon Emerald'), 'Cha1')).toBe(
      'Cha1 · Pokémon Emerald'
    )
  })

  it('falls back like the adventure list and drops a missing trainer', () => {
    expect(romTitle(hack(undefined, 'My hack'), 'Pokémon Emerald')).toBe(
      'My hack'
    )
    expect(romTitle(hack(), 'Pokémon Emerald')).toBe('emerald-legacy')
    expect(marqueeTitle('Pokémon Emerald', '  ')).toBe('Pokémon Emerald')
    expect(romTitle(null, 'Pokémon Emerald')).toBe('Pokémon Emerald')
  })
})
