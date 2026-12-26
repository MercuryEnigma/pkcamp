import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import '../../../services/i18n'
import { makeNode } from '../lab/testHelpers'
import { StorageSort } from './StorageSort'

describe('Camp box sort', () => {
  it('keeps box selection above the rules and actions below the panel', () => {
    const html = renderToStaticMarkup(
      <StorageSort
        boxes={[
          { name: 'Box 1', slots: [makeNode(), null] },
          { name: 'Box 2', slots: [null, null] },
        ]}
        currentBox={0}
        onSort={vi.fn()}
        onCancel={vi.fn()}
      />
    )
    expect(html.indexOf('Select all')).toBeLessThan(
      html.indexOf('camp-sort-boxes')
    )
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-pressed="false"')
    expect(html.indexOf('camp-sort-controls')).toBeLessThan(
      html.indexOf('</section>')
    )
    expect(html.slice(html.indexOf('<footer'))).toMatch(
      /Cancel sort<\/button>.*>Sort<\/button>/
    )
  })
})
