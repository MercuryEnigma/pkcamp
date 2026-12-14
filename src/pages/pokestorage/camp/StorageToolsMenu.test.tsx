import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import '../../../services/i18n'
import { StorageToolsMenu } from './StorageToolsMenu'

const items = (html: string) =>
  [...html.matchAll(/role="menuitem"[^>]*>([^<]*)</g)].map(([, label]) => label)

describe('Camp storage tools menu', () => {
  it('lists Search, Filter, and Sort for one storage area without headings', () => {
    const html = renderToStaticMarkup(
      <StorageToolsMenu
        targets={[
          {
            label: 'Emerald Boxes',
            onSearch: vi.fn(),
            onFilter: vi.fn(),
            onSort: vi.fn(),
          },
        ]}
      />
    )
    expect(html).toContain('aria-haspopup="menu"')
    expect(items(html)).toEqual(['Search', 'Filter', 'Sort boxes'])
    expect(html).not.toContain('camp-popover-menu-heading')
  })

  it('groups actions by storage area and offers Sort only for boxes', () => {
    const html = renderToStaticMarkup(
      <StorageToolsMenu
        targets={[
          {
            label: 'Emerald Boxes',
            onSearch: vi.fn(),
            onFilter: vi.fn(),
            onSort: vi.fn(),
          },
          { label: 'Camp Sites', onSearch: vi.fn(), onFilter: vi.fn() },
        ]}
      />
    )
    expect(
      [...html.matchAll(/camp-popover-menu-heading[^>]*>([^<]*)</g)].map(
        ([, label]) => label
      )
    ).toEqual(['Emerald Boxes', 'Camp Sites'])
    expect(items(html)).toEqual([
      'Search',
      'Filter',
      'Sort boxes',
      'Search',
      'Filter',
    ])
  })
})
