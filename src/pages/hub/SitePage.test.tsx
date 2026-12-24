import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import '../../services/i18n'
import { SitePage } from './SitePage'

vi.mock('./DropboxMenu', () => ({ DropboxMenu: () => null }))

it('shows the trainer as plain text beside the game title', () => {
  const html = renderToStaticMarkup(
    <SitePage
      page="Arcade"
      gameId="emerald"
      trainerName="CHASE"
      onBack={vi.fn()}
    >
      {null}
    </SitePage>
  )
  expect(html).toContain('Emerald<span class="site-page-trainer">CHASE</span>')
  expect(html).toContain('site-page-back')
})
