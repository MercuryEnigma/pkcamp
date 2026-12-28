import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import '../../services/i18n'
import { SitePage } from './SitePage'

vi.mock('../context/appNavigation', () => ({
  useAppNavigation: () => ({ navigate: vi.fn() }),
}))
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
  expect(html).toMatch(
    /site-page-trainer.*site-page-right.*site-page-title.*site-page-actions.*site-page-back.*site-cartridge-button/
  )
})

it('omits the cartridge button without a selected game', () => {
  const html = renderToStaticMarkup(
    <SitePage page="Camp" gameId={null} onBack={vi.fn()}>
      {null}
    </SitePage>
  )
  expect(html).not.toContain('site-cartridge-button')
})

it.each(['camp', 'arcade', 'lab'] as const)(
  'shows the %s zone independently of the page title',
  (zone) => {
    const html = renderToStaticMarkup(
      <SitePage page="Subpage" zone={zone} gameId="ruby" onBack={vi.fn()}>
        {null}
      </SitePage>
    )
    expect(html).toContain(`data-zone="${zone}"`)
    expect(html).toMatch(/site-zone-button.*site-cartridge-button/)
  }
)
