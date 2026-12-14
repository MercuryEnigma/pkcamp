import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import '../../../services/i18n'
import type { SpriteResolver } from '../../../services/sprites'
import { makeNode } from '../lab/testHelpers'
import { StorageSort } from './StorageSort'

describe('Camp box sort', () => {
  it('keeps selection and exit actions in the toolbar above the boxes', () => {
    const html = renderToStaticMarkup(
      <StorageSort
        boxes={[
          { name: 'Box 1', slots: [makeNode(), null] },
          { name: 'Box 2', slots: [null, null] },
        ]}
        currentBox={0}
        gameId="emerald"
        resolver={{} as SpriteResolver}
        onSort={vi.fn()}
        onCancel={vi.fn()}
      />
    )
    const toolbar = html.slice(
      html.indexOf('camp-storage-toolbar'),
      html.indexOf('storage-grid-body')
    )
    expect(
      [...toolbar.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)].map(
        ([, label]) => label
      )
    ).toEqual(['Select all', 'Cancel sort'])
    expect(html.slice(html.indexOf('camp-sort-controls'))).toMatch(
      /<button\b[^>]*camp-upload-btn--primary[^>]*>Sort<\/button>/
    )
  })
})
