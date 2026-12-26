import { describe, expect, it } from 'vitest'
import { resolveRoute, routeHref } from './routing'

const base = '/pkcamp/'
const at = (pathname: string, search = '') =>
  resolveRoute({ pathname, search }, base)

describe('pkCamp routes', () => {
  it('parses the public pages and selected game', () => {
    expect(at('/pkcamp/')).toEqual({
      kind: 'route',
      route: { page: 'start', gameId: null },
    })
    expect(at('/pkcamp/hub/', '?game=emerald')).toEqual({
      kind: 'route',
      route: { page: 'hub', gameId: 'emerald' },
    })
    expect(at('/pkcamp/lab/', '?game=ruby&mode=settings&tab=storage')).toEqual({
      kind: 'route',
      route: {
        page: 'lab',
        gameId: 'ruby',
        mode: 'settings',
        tab: 'storage',
      },
    })
  })

  it.each(['summary', 'move', 'group', 'trade', 'campsite'] as const)(
    'preserves the selected adventure in Camp %s links',
    (mode) => {
      const options = { gameId: 'emerald', mode, run: 'original' } as const
      const href = routeHref('camp', options, base)
      expect(href).toBe(`/pkcamp/camp/?game=emerald&mode=${mode}&run=original`)
      const url = new URL(href, 'https://example.org')
      expect(resolveRoute(url, base)).toEqual({
        kind: 'route',
        route: { page: 'camp', ...options },
      })
    }
  )

  it.each([
    'backups',
    'appearance',
    'storage',
    'hardware',
    'adventures',
    'arcade-controls',
    'arcade-skin',
  ] as const)('restores the %s settings tab after reload', (tab) => {
    const options = { gameId: 'emerald', mode: 'settings', tab } as const
    const url = new URL(routeHref('lab', options, base), 'https://example.org')
    expect(resolveRoute(url, base)).toEqual({
      kind: 'route',
      route: { page: 'lab', ...options },
    })
  })

  it('canonicalizes Camp defaults and no-game Campsites', () => {
    expect(at('/pkcamp/camp/', '?game=leafgreen')).toEqual({
      kind: 'redirect',
      href: '/pkcamp/camp/?game=leafgreen&mode=summary',
    })
    expect(at('/pkcamp/camp/', '?mode=campsite')).toEqual({
      kind: 'redirect',
      href: '/pkcamp/camp/?mode=summary',
    })
  })

  it.each([
    'hub/?game=diamond',
    'hub/?mode=move',
    'hub/?game=ruby&game=emerald',
    'camp/?mode=unknown',
    'camp/?mode=summary&run=original',
    'camp/?mode=move&mode=trade',
    'lab/?mode=settings&tab=unknown',
    'lab/?mode=collection&tab=storage',
    'arcade/?game=ruby&mode=trade&mode=tv',
    'elsewhere/',
  ])('redirects invalid link %s to Start', (path) => {
    const url = new URL(base + path, 'https://example.org')
    expect(resolveRoute(url, base)).toEqual({ kind: 'redirect', href: base })
  })

  it('requires a game for Arcade', () => {
    expect(at('/pkcamp/arcade/')).toEqual({
      kind: 'redirect',
      href: '/pkcamp/hub/',
    })
    expect(at('/pkcamp/arcade/', '?game=firered')).toEqual({
      kind: 'route',
      route: { page: 'arcade', gameId: 'firered' },
    })
  })

  it.each([
    { gameId: 'ruby', mode: 'adventure' },
    { gameId: 'ruby', mode: 'tv', run: 'original' },
    { gameId: 'emerald', mode: 'trade' },
  ] as const)('round-trips Arcade $mode links', (options) => {
    const url = new URL(
      routeHref('arcade', options, base),
      'https://example.org'
    )
    expect(resolveRoute(url, base)).toEqual({
      kind: 'route',
      route: { page: 'arcade', ...options },
    })
  })

  it('ignores TV without a run and Trade with a run', () => {
    expect(at('/pkcamp/arcade/', '?game=ruby&mode=tv')).toEqual({
      kind: 'route',
      route: { page: 'arcade', gameId: 'ruby' },
    })
    // A trade writes the stored save, so it never shares a page with a run.
    expect(
      at('/pkcamp/arcade/', '?game=emerald&mode=trade&run=original')
    ).toEqual({
      kind: 'route',
      route: { page: 'arcade', gameId: 'emerald', run: 'original' },
    })
  })

  it('builds base-relative URLs in canonical parameter order', () => {
    expect(
      routeHref(
        'lab',
        { gameId: 'sapphire', mode: 'settings', tab: 'hardware' },
        base
      )
    ).toBe('/pkcamp/lab/?game=sapphire&mode=settings&tab=hardware')
  })
})
