import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../../services/i18n'
import { useAdventureSelection } from '../../context/useAdventureSelection'
import { useTradeSession } from '../useTradeSession'
import { ArcadeModes } from './ArcadeModes'
import { ArcadeTrade } from './ArcadeTrade'

const { passThrough } = vi.hoisted(() => ({
  passThrough: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('../../hub/SitePage', () => ({ SitePage: passThrough }))
vi.mock('./ArcadeCabinet', () => ({ ArcadeCabinet: passThrough }))
vi.mock('../../context/appNavigation', () => ({
  useAppNavigation: () => ({ navigate: vi.fn() }),
}))
vi.mock('../../context/useAdventureSelection', () => ({
  useAdventureSelection: vi.fn(),
}))
vi.mock('../useStorage', () => ({
  storageErrorMessage: String,
  useSavedTheme: () => {},
  useSpriteResolver: () => ({}),
  useStorageProvider: () => ({
    ready: true,
    provider: { adventures: { selection: () => ({}) } },
  }),
}))
vi.mock('../useTradeSession', () => ({ useTradeSession: vi.fn() }))
vi.mock('../TradeSidePanel', () => ({ TradeSidePanel: () => null }))
vi.mock('../TradeSelectionPanels', () => ({ SaveSelectionPanel: () => null }))
vi.mock('../tradeSources', () => ({
  tradeSources: () => [
    {
      label: 'Ruby backup',
      side: { device: 'save-backup', gameId: 'ruby' },
      available: true,
    },
    {
      label: 'Emerald backup',
      side: { device: 'save-backup', gameId: 'emerald' },
      available: false,
    },
    { label: 'Camp Sites', side: { device: 'camp-site' }, available: true },
  ],
}))

const stock = {
  id: 'original',
  source: { kind: 'stock' },
  save: { trainer: 'MAY' },
}

function render(left: object, adventure: object = stock) {
  vi.mocked(useAdventureSelection).mockReturnValue({
    listing: { activeId: 'original', adventures: [adventure] },
    active: adventure,
    refreshing: false,
    error: null,
  } as unknown as ReturnType<typeof useAdventureSelection>)
  vi.mocked(useTradeSession).mockReturnValue({
    busy: false,
    lastTrade: null,
    ready: false,
    sideProps: (name: string) =>
      name === 'left'
        ? { reload: 0, disabled: false, onSelection: vi.fn(), ...left }
        : { value: null, onSource: vi.fn(), onSelection: vi.fn() },
  } as unknown as ReturnType<typeof useTradeSession>)
  return renderToStaticMarkup(
    <ArcadeTrade route={{ page: 'arcade', gameId: 'emerald', mode: 'trade' }} />
  )
}

/** Each step's markup, in order: Offer, Partner, Trade. */
const steps = (html: string) => html.split('class="arcade-trade-step"').slice(1)

beforeEach(() => vi.clearAllMocks())

describe('Arcade Trade', () => {
  it('opens on the offer step with Next waiting for a pick', () => {
    const [offer, partner, trade] = steps(
      render({ value: { device: 'save-backup', gameId: 'emerald' } })
    )
    expect(offer).not.toMatch(/^[^>]*hidden/)
    expect(offer).toContain('Choose a Pokémon to offer')
    expect(offer).toMatch(/<button[^>]*disabled=""[^>]*>Next<\/button>/)
    expect(partner).toMatch(/^[^>]*hidden/)
    expect(trade).toMatch(/^[^>]*hidden/)
  })

  it('enables Next once a Pokémon is offered', () => {
    const [offer] = steps(
      render({
        value: {
          device: 'save-backup',
          gameId: 'emerald',
          slot: { box: 0, index: 0, pk3: new Uint8Array() },
        },
      })
    )
    expect(offer).toMatch(/<button(?![^>]*disabled)[^>]*>Next<\/button>/)
  })

  it('lists partners as menu items and disables those that cannot trade', () => {
    const [, partner] = steps(
      render({ value: { device: 'save-backup', gameId: 'emerald' } })
    )
    const items = [
      ...partner.matchAll(/<button[^>]*arcade-menu-item[^>]*>([^<]*)</g),
    ].map(([tag, label]) => ({ label, disabled: tag.includes('disabled') }))
    expect(items).toEqual([
      { label: 'Ruby backup', disabled: false },
      { label: 'Emerald backup', disabled: true },
      { label: 'Camp Sites', disabled: false },
    ])
  })

  it('does not trade from a ROM hack', () => {
    const html = render(
      {},
      { id: 'hack', source: { kind: 'hack', slug: 'x' }, save: {} }
    )
    expect(html).not.toContain('arcade-trade-step')
    expect(html).toContain('can’t trade')
  })
})

describe('Arcade modes', () => {
  const modes = (tradeBlocked: string | null) =>
    renderToStaticMarkup(
      <ArcadeModes
        current="play"
        busy={false}
        tradeBlocked={tradeBlocked}
        onAdventure={vi.fn()}
        onPlay={vi.fn()}
        onTv={vi.fn()}
        onTrade={vi.fn()}
      />
    )

  it('puts Trade below TV Mode', () => {
    expect(
      [...modes(null).matchAll(/aria-label="([^"]*)"/g)].map(([, l]) => l)
    ).toEqual(['Arcade', 'Adventure', 'Play', 'TV Mode', 'Trade'])
  })

  it('keeps Trade available without a playable ROM', () => {
    expect(
      renderToStaticMarkup(
        <ArcadeModes
          current="play"
          busy
          onAdventure={vi.fn()}
          onPlay={vi.fn()}
          onTv={vi.fn()}
          onTrade={vi.fn()}
        />
      )
    ).toMatch(/<button(?![^>]*disabled)[^>]*aria-label="Trade"/)
  })

  it('disables Trade with its reason', () => {
    expect(modes('No trades')).toMatch(
      /<button[^>]*aria-label="Trade"[^>]*disabled=""[^>]*title="No trades"/
    )
  })
})
