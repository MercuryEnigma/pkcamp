import assert from 'node:assert/strict'
import {
  browserSuite,
  button,
  startWithoutGame,
  confirmAction,
  demoRom,
} from './browser.mjs'

const journey = browserSuite('dev')

// Swap only the WASM parser. The real React app imports, stores and scans a
// tiny Emerald save from the same fixture backend used by the adapter tests.
async function importEmerald(page) {
  await page.route('**/src/services/pkhex/pkhexWasmBackend.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export { createMockPokemonSaveBackend as createPkhexWasmBackend } from './mockBackend.ts'
             export const defaultWasmBaseUrl = () => ''`,
    })
  )
  await page.goto('./')
  await page.locator('[data-version="emerald"] .game-cartridge-main').click()
  await button(page, 'Continue').click()
  const upload = button(page, 'Upload save')
  const chooser = page.waitForEvent('filechooser')
  await upload.click()
  await (
    await chooser
  ).setFiles({
    name: 'emerald.sav',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('fixture:emerald'),
  })
  await page.waitForURL('hub/?game=emerald')
}

async function visitFromLab(page) {
  await importEmerald(page)
  await button(page, 'Lab').click()
  await button(page.locator('.lab-menu'), 'Pokédex').click()
  await page
    .locator('.pc-collection-grid button:has(.pc-cell-visiting)')
    .first()
    .click()
  const match = page.locator('.pc-found-card')
  const original = await match.innerText()
  await match.locator('button').click()
  await page.locator('.camp-page').waitFor()
  return original
}

journey(
  'Lab entry → Camp → Back restores the entry, Open Map leaves for the Hub',
  async (page) => {
    const original = await visitFromLab(page)
    const match = page.locator('.pc-found-card')
    await button(page, 'Back').click()
    await match.waitFor()
    assert.equal(await match.innerText(), original)
    await match.locator('button').click()
    await button(page, 'Camp — Open map').click()
    await page.waitForURL('hub/?game=emerald')
    await button(page, 'Camp').click()
    await button(page, 'Back').click()
    await page.waitForURL('hub/?game=emerald')
  }
)

journey(
  'Changing cartridges during a Lab visit drops the old destination',
  async (page) => {
    await visitFromLab(page)
    await page.getByRole('button', { name: /^Change .* \(Emerald\)$/ }).click()
    await button(page, 'Continue without a game').click()
    await button(page, 'Camp').click()
    await button(page, 'Back').click()
    await page.waitForURL('hub/')
    assert.equal(await page.locator('.lab-body').count(), 0)
  }
)

journey(
  'A failed adventure selection leaves a visible, usable picker',
  async (page) => {
    await page.goto('arcade/?game=emerald&mode=adventure')
    await button(page, 'New adventure').click()
    await page.evaluate(async () => {
      const { AdventureSelection } =
        await import('/pkcamp/src/services/storage/adventureSelection.ts')
      AdventureSelection.prototype.select = async () => {
        throw Error('Selection failed')
      }
    })
    await page.getByRole('button', { name: /^Play a ROM hack/ }).click()
    const chooser = page.waitForEvent('filechooser')
    await button(page, 'Load ROM hack').click()
    await page.clock.install()
    await (
      await chooser
    ).setFiles({
      name: 'Test.gba',
      mimeType: 'application/octet-stream',
      buffer: demoRom(),
    })
    const error = page.getByRole('alert')
    await error.waitFor()
    await page.clock.fastForward(1500)
    assert.equal(await page.locator('.cab').getAttribute('data-load'), null)
    assert.equal(await error.innerText(), 'Selection failed')
    await button(page.locator('.cab-deck'), 'Skins').click()
    await page.getByRole('group', { name: 'Cover' }).waitFor()
  }
)

journey('Hub → Camp modes → browser history and Back → Hub', async (page) => {
  await startWithoutGame(page)
  assert.ok(await button(page, 'Arcade').isDisabled())
  await button(page, 'Camp').focus()
  await page.keyboard.press('Enter')
  await page.waitForURL('camp/?mode=summary')
  const tools = page.locator('.tool-selector')
  for (const name of ['Move', 'Group']) {
    await button(tools, name).click()
    await page.waitForURL('camp/?mode=' + name.toLowerCase())
    await page.goBack()
    await page.waitForURL('camp/?mode=summary')
    await page.goForward()
    assert.equal(
      await page.locator('.site-mode-button').getAttribute('title'),
      name
    )
    await button(page, 'Back').click()
    await page.waitForURL('camp/?mode=summary')
  }
  await button(page, 'Back').click()
  await page.waitForURL('hub/')
  await page.goto('camp/?mode=trade')
  await page.locator('.trade-panel').waitFor()
  await button(page, 'Back').click()
  await page.waitForURL('camp/?mode=summary')
})

journey('Lab filters and hardware tools return to Collections', async (app) => {
  await startWithoutGame(app)
  await button(app, 'Lab').click()
  await button(app.locator('.lab-menu'), 'Filter').click()
  await button(app, 'Back').click()
  await app.locator('.pc-collection-home').waitFor()
  const labFrame = app.locator('.lab-body > .pc > .pc-screen')
  const collectionBounds = await labFrame.boundingBox()
  // Transporter GB has its own bubble; the other tools open from Research Tools.
  for (const [label, mode] of [
    ['Transporter GB', 'transporter'],
    ['Mystery Gifts', 'gifts'],
    ['Cartridge Saves', 'saves'],
    ['Game ROM and BIOS dumps', 'dumps'],
  ]) {
    if (mode === 'transporter') {
      await app
        .locator('.lab-menu')
        .getByRole('button', { name: label, exact: true })
        .click()
    } else {
      await button(app, 'Research Tools').click()
      await app.waitForURL('**/lab/?mode=tools')
      await labFrame
        .getByRole('button', { name: new RegExp(`^${label}`) })
        .click()
    }
    await app.waitForURL('**/lab/?mode=' + mode)
    assert.equal(
      await button(labFrame, '‹ Research Tools').count(),
      mode === 'transporter' ? 0 : 1,
      label
    )
    await labFrame.locator('.pc-screen-body').waitFor()
    assert.deepEqual(await labFrame.boundingBox(), collectionBounds, label)
    const tabs = labFrame.locator('.tool-page .pc-tabs > [role="tab"]')
    const widths = await tabs.evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().width)
    )
    assert.equal(widths.length, 2, label)
    assert.ok(Math.abs(widths[0] - widths[1]) < 1, label)
    if (mode === 'transporter') {
      assert.equal(await tabs.first().textContent(), 'Back up (optional)')
      assert.equal(await tabs.first().getAttribute('aria-selected'), 'true')
      await labFrame.getByRole('button', { name: 'GBA destination' }).click()
      await labFrame
        .getByRole('heading', { name: 'Back up GBA destination' })
        .waitFor()
      await tabs.last().click()
      await labFrame.getByRole('heading', { name: 'On the consoles' }).waitFor()
    }
    await app
      .locator('.lab-menu')
      .getByRole('button', { name: 'Collections', exact: true })
      .click()
    await app.locator('.pc-collection-home').waitFor()
  }
})
journey(
  'Settings keep edits after Back is dismissed and persist after Save',
  async (app) => {
    await startWithoutGame(app)
    await button(app, 'Lab').click()
    await button(app.locator('.lab-menu'), 'Settings').click()
    await app.getByRole('tab', { name: 'Appearance', exact: true }).click()

    await app.getByLabel('Sprite resource').selectOption('shuffle')
    const appearance = app.url()
    // A cancelled browser Back needs to restore the history index too.
    for (const leave of [
      () => app.goBack(),
      () => button(app, 'Back').click(),
    ]) {
      assert.match(await confirmAction(app, leave), /unsaved settings/)
      await app.waitForURL(appearance)
      assert.equal(
        await app.getByLabel('Sprite resource').inputValue(),
        'shuffle'
      )
    }
    await button(app, 'Save settings').click()
    await app.getByText('Settings saved.', { exact: true }).waitFor()
    await button(app, 'Back').click()
    await app
      .getByRole('heading', { name: 'Pokédex research system', exact: true })
      .waitFor()
    await button(app.locator('.lab-menu'), 'Settings').click()
    await app.getByRole('tab', { name: 'Appearance' }).click()
    await app.reload()
    await app.locator('select:has(option[value=shuffle]:checked)').waitFor()
    assert.equal(
      await app.getByLabel('Sprite resource').inputValue(),
      'shuffle'
    )
    await button(app, 'Back').click()
  }
)
journey(
  'Patch Notes returns to Collections and the builder opens',
  async (app) => {
    await startWithoutGame(app)
    await button(app, 'Lab').click()
    await button(app, 'Patch Notes').click()
    await app.locator('.patch-note').first().waitFor()
    await button(app, 'Back').click()
    await button(app, '+ New collection').click()
    await app.getByLabel('Name *', { exact: true }).waitFor()
  }
)

journey(
  'Language menu restores focus on narrow screens and translates hardware instructions',
  async (app) => {
    await startWithoutGame(app)
    await app.goto('./')
    for (const width of [1280, 320]) {
      await app.setViewportSize({ width, height: 800 })
      const trigger = button(app, 'Language')
      await trigger.click()
      const menu = app.getByRole('menu', { name: 'Language' })
      assert.deepEqual(
        await menu.getByRole('menuitemradio').allTextContents(),
        ['English', 'Español']
      )
      await app.keyboard.press('Escape')
      await menu.waitFor({ state: 'hidden' })
      assert.ok(await trigger.evaluate((el) => document.activeElement === el))
    }
    await app.goto('lab/?mode=transporter')
    await button(app, 'Language').click()
    await app.getByRole('menuitemradio', { name: 'Español' }).click()
    await app
      .getByRole('heading', { name: 'Transportador GB', exact: true })
      .waitFor()
    const spanishWarning =
      'Los Pokémon transferidos se eliminan del juego de origen para siempre. Se modificarán ambos juegos.'
    await app.getByRole('tab', { name: /Enviar a la GBA/ }).click()
    await app.getByText(spanishWarning, { exact: true }).waitFor()
    await app
      .getByText('Inserta el juego de GBA que recibirá tus Pokémon.', {
        exact: true,
      })
      .waitFor()
    await app.getByRole('heading', { name: 'En las consolas' }).waitFor()
    await app.getByText('Deja esa GBA encendida.', { exact: true }).waitFor()
  }
)

journey(
  'Storage guards ignore the hidden Lab and share sprite settings',
  async (page) => {
    await page.goto('tests/browser/navigation.html')
    const badge = page
      .getByRole('button', { name: /Open storage settings/ })
      .first()
    const opened = page.getByTestId('opened')
    for (const [mode, message] of [
      ['Dirty editor', 'Unsaved edits'],
      ['Active trade', 'Active trade'],
    ]) {
      await button(page, mode).click()
      assert.equal(await confirmAction(page, () => badge.click()), message)
      assert.equal(await opened.textContent(), '0')
    }
    await confirmAction(page, () => badge.click(), true)
    await button(page, 'Hidden Lab').click()
    await badge.click()
    assert.equal(await opened.textContent(), '2')
    await button(page, 'Change shared sprites').click()
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="sprite-a"]').textContent ===
        'shuffle'
    )
    assert.equal(
      await page.getByTestId('sprite-a').textContent(),
      await page.getByTestId('sprite-b').textContent()
    )
  }
)

async function openDraft(page) {
  await page.goto('tests/browser/navigation.html')
  await button(page, 'Camp draft').click()
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'emerald.sav',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('fixture:emerald'),
    })
  await button(page, 'Save').waitFor()
  const camp = page.getByTestId('draft-camp')
  return camp
}

async function saveDraft(page) {
  await button(page, 'Save').click()
  await button(page, 'Save').waitFor({ state: 'hidden' })
}

journey(
  'Unsaved Camp edits guard Back and storage settings until saved',
  async (page) => {
    const camp = await openDraft(page)
    const badge = page
      .getByRole('button', { name: /Open storage settings/ })
      .first()
    for (const target of [button(camp, 'Back'), badge]) {
      assert.match(
        await confirmAction(page, () => target.click()),
        /unsaved changes/
      )
    }
    await saveDraft(page)
    await button(camp, 'Back').click()
    await camp.waitFor({ state: 'detached' })
  }
)

async function openSavedCamp(page) {
  const camp = await openDraft(page)
  await saveDraft(page)
  const left = camp.locator('.camp-left')
  const right = camp.locator('.camp-right')
  const campBack = camp.locator('.site-page-back')
  const openOrganizer = async (name, index = 0) => {
    await camp.locator('.tool-selector > [aria-haspopup]').click()
    await camp.getByRole('menuitem', { name, exact: true }).nth(index).click()
    await left.locator('.storage-grid').waitFor()
  }
  return { camp, left, right, campBack, openOrganizer }
}

journey(
  'Search finds the moved Pokémon in its saved box and resets',
  async (page) => {
    const { left, right, openOrganizer } = await openSavedCamp(page)
    await openOrganizer('Search')
    const species = right.getByRole('combobox', { name: 'Pokémon Species' })
    await species.fill('Eevee')
    await page.getByRole('option', { name: /Eevee/ }).click()
    const tabs = right.locator('.camp-search-pages .camp-mode-pill')
    assert.equal(await tabs.first().innerText(), 'Overview (1)')
    await right.locator('[type=submit]').click()
    await right.locator('.camp-slot--pokemon').click()
    assert.equal(await left.locator('.storage-grid-pill').innerText(), 'BOX 2')
    await left.locator('.camp-slot--selected-red:nth-child(6)').waitFor()
    await right.locator('.camp-filter-location').waitFor()
    const boxGrid = await left.locator('.storage-slots').boundingBox()
    const resultsGrid = await right.locator('.storage-slots').boundingBox()
    for (const key of ['y', 'width', 'height']) {
      assert.ok(Math.abs(boxGrid[key] - resultsGrid[key]) < 1, key)
    }
    await right.getByRole('button', { name: 'Edit search' }).click()
    assert.equal(await tabs.first().innerText(), 'Overview (1)')
    assert.equal(
      await left.locator('.storage-slots').evaluate((el) => el.clientHeight),
      Math.round(boxGrid.height)
    )
    await right.getByRole('button', { name: 'Reset' }).click()
    assert.equal(await tabs.first().innerText(), 'Overview')
  }
)

journey(
  'Filter opens the matching Camp Site and sorting previews each box',
  async (page) => {
    const { left, right, campBack, openOrganizer } = await openSavedCamp(page)
    await openOrganizer('Filter', 1)
    await right.locator('[type=submit]').click()
    await right.locator('.camp-slot--pokemon').click()
    assert.equal(
      await left.locator('.storage-grid-pill').innerText(),
      'Camp Site 2'
    )
    await left.locator('.camp-slot--selected-red:nth-child(8)').waitFor()
    await campBack.click()
    await openOrganizer('Sort boxes')
    await right.locator('.storage-box-preview').first().click()
    assert.equal(await left.locator('.storage-grid-pill').innerText(), 'BOX 1')
    await right.locator('.storage-box-preview').last().click()
    assert.equal(await left.locator('.storage-grid-pill').innerText(), 'BOX 2')
  }
)

journey(
  'Trade requires distinct sources and a selection on both sides',
  async (page) => {
    const { camp, left, right, campBack } = await openSavedCamp(page)
    await camp.locator('.tool-selector [aria-label=Trade]').click()
    const source = right.locator('.camp-trade-source-select')
    assert.equal(await left.locator('select').count(), 0)
    assert.ok(
      await source.locator('option[value="save-backup:emerald"]').isDisabled()
    )
    await left.locator('.camp-slot--pokemon').click()
    await source.selectOption('camp-site')
    await right.locator('.storage-grid-nav > button').last().click()
    await right.locator('.camp-slot--pokemon').click()
    assert.ok(await right.locator('.trade-actions button').isEnabled())
    await campBack.click()
  }
)
