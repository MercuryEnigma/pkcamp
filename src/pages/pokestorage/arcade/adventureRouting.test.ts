import { describe, expect, it } from 'vitest'
import { resolveRoute } from '../../routing'
import { mostRecentlyPlayed, resolveTrainer } from './adventureRouting'
import type { Adventure } from '../../../services/storage/adventureStore'

const base = '/pkcamp/'
const pathname = `${base}arcade/`

function adventure(
  id: string,
  trainer: string,
  day: number,
  lastPlayedAt: string | null = null
): Adventure {
  return {
    id,
    name: id,
    source: { kind: 'stock' },
    lastPlayedAt,
    save: { id, trainer, order: day, savedAt: `2026-07-0${day}T00:00:00.000Z` },
  }
}

describe('adventure URLs', () => {
  it('decodes the public query and preserves the internal run separately', () => {
    expect(
      resolveRoute(
        { pathname, search: '?game=emerald&adventure=R%C3%A9d&hack=soulgold' },
        base
      )
    ).toMatchObject({
      route: {
        page: 'arcade',
        gameId: 'emerald',
        trainer: 'Réd',
        hack: 'soulgold',
      },
    })
    expect(
      resolveRoute({ pathname, search: '?game=emerald&run=original' }, base)
    ).toMatchObject({
      route: { page: 'arcade', gameId: 'emerald', run: 'original' },
    })
    expect(
      resolveRoute(
        {
          pathname,
          search: '?game=emerald&adventure=RED&adventure=MAY&hack=soulgold',
        },
        base
      )
    ).toEqual({
      kind: 'redirect',
      href: '/pkcamp/arcade/?game=emerald&hack=soulgold',
    })
  })

  it('finds the newest committed OT rather than the most recently played run', () => {
    const older = adventure('older', 'RÉD', 1, '2026-07-09T00:00:00.000Z')
    const newer = adventure('newer', 'Re\u0301d', 2)
    const literal = adventure('literal', 'RED_MAY', 3)
    const spaced = adventure('spaced', 'Red May', 4)
    expect(resolveTrainer([older, newer], 'réD')?.id).toBe('newer')
    expect(mostRecentlyPlayed([newer, older])[0].id).toBe('older')
    expect(resolveTrainer([spaced, literal], 'red_may')?.id).toBe('literal')
    expect(resolveTrainer([spaced], 'red_may')?.id).toBe('spaced')
    expect(resolveTrainer([older], 'May')).toBeUndefined()
  })
})
