import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import '../../services/i18n'
import { WorldMap } from '../hub/WorldMap'
import { LabMenu } from './lab/LabMenu'
import { AdventureList } from './AdventureList'

vi.mock('../hub/SitePage', () => ({
  SitePage: ({ children }: { children: ReactNode }) => children,
}))
const state = vi.hoisted(() => ({ status: 'ready' }))
vi.mock('../context/useActiveGame', () => ({
  useActiveGame: () => ({
    gameId: 'emerald',
    status: state.status,
    adventure: { source: { kind: 'hack', inspectable: false } },
  }),
}))

it.each(['loading', 'ready'])(
  'shows the correct Camp and PC status while %s',
  (status) => {
    state.status = status
    const click = vi.fn()
    const hub = renderToStaticMarkup(
      <WorldMap
        gameId="emerald"
        onCamp={click}
        onLab={click}
        onArcade={click}
        onBack={click}
      />
    )
    const lab = renderToStaticMarkup(
      <LabMenu active={null} unavailable onSelect={click} onOpen={click} />
    )
    if (status === 'loading') {
      expect(hub).toContain('Preparing…')
      expect(hub).not.toContain('This adventure is incompatible.')
    } else {
      expect(hub).toContain('This adventure is incompatible.')
      expect(hub).not.toContain('Preparing…')
    }
    expect(hub).toMatch(/hub-map-camp"[^>]*disabled/)
    expect(hub).not.toMatch(/hub-map-(arcade|lab)"[^>]*disabled/)
    expect(lab).toMatch(/aria-label="Collections"[^>]*disabled/)
    expect(lab).toContain('Transporter')
    expect(lab).not.toMatch(/aria-label="Settings"[^>]*disabled/)
  }
)

it('shows the active adventure first and labels the trainer and hack separately', () => {
  const html = renderToStaticMarkup(
    <AdventureList
      game="Emerald"
      activeId="hack"
      actions={() => null}
      rows={[
        {
          id: 'stock',
          name: 'MAY',
          source: { kind: 'stock' },
          save: null,
          lastPlayedAt: '2026-12-20T00:00:00Z',
        },
        {
          id: 'hack',
          name: 'Test hack',
          source: {
            kind: 'hack',
            title: 'Test hack',
            slug: 'test',
            outputHash: 'a'.repeat(64),
            inspectable: false,
          },
          lastPlayedAt: null,
          save: {
            id: 'one',
            trainer: 'RED',
            order: 1,
            savedAt: '2026-01-01T00:00:00Z',
          },
        },
      ]}
    />
  )
  expect(html).toContain('data-active="true"')
  expect(html).toMatch(/RED.*Active.*Test hack.*MAY.*Emerald/)
})
