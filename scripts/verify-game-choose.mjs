import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  base,
  launch,
  openPlayer,
  checkMainScope,
  optionalBoot,
} from './arcade-browser.mjs'

const browser = await launch()
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  await checkMainScope(page)
  await page.locator('.game-cartridge').first().waitFor()
  assert.equal(await page.locator('.game-cartridge').count(), 5)
  for (const game of ['ruby', 'sapphire', 'emerald', 'firered', 'leafgreen']) {
    const card = page.locator(`.game-cartridge[data-version="${game}"]`)
    assert.equal(await card.locator('.game-cartridge-save').count(), 1)
    assert.equal(await card.locator('.game-cartridge-rom').count(), 1)
  }
  await page.getByRole('button', { name: /^Ruby: .*Add a ROM\./ }).click()
  await page.getByRole('heading', { name: 'Ruby ROM', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page
    .getByRole('button', { name: 'Continue without a save', exact: true })
    .click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: /^Camp / }).waitFor()
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport)
    const readFrame = async () => {
      const board = page.locator('main.site-page > .site-board')
      const header = board.locator(':scope > .site-page-header')
      await header.waitFor()
      return {
        board: await board.boundingBox(),
        header: await header.boundingBox(),
      }
    }
    await page.goto(new URL('hub/?game=ruby', base).href)
    const hub = await readFrame()
    for (const route of [
      'camp/?mode=move',
      'lab/?game=ruby&mode=settings&tab=adventures',
      'arcade/?game=ruby',
    ]) {
      await page.goto(new URL(route, base).href)
      assert.deepEqual(await readFrame(), hub, `${viewport.width}px: ${route}`)
    }
    await page.getByRole('button', { name: 'New adventure' }).click()
    const dialog = page.locator('dialog.hub-dialog[open]')
    await dialog.getByRole('heading', { name: 'New adventure' }).waitFor()
    await dialog.getByRole('button', { name: /^Play Ruby/ }).click()
    await dialog
      .getByRole('button', { name: 'Choose game file', exact: true })
      .waitFor()
    await dialog.getByRole('button', { name: 'Back', exact: true }).click()
    await dialog.getByRole('button', { name: /^Play a ROM Hack/ }).click()
    await dialog
      .getByRole('heading', { name: 'Play a ROM Hack', exact: true })
      .waitFor()
    await dialog.getByRole('link', { name: 'Open Hackdex' }).waitFor()
    assert.equal(await dialog.locator('input:not([type=file])').count(), 0)
    const size = await dialog.evaluate((element) => ({
      width: element.clientWidth,
      scrollWidth: element.scrollWidth,
      bottom: element.getBoundingClientRect().bottom,
    }))
    assert.ok(size.width + 1 >= size.scrollWidth)
    assert.ok(size.bottom <= viewport.height)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await openPlayer(page)
    assert.deepEqual(await readFrame(), hub, `${viewport.width}px: player`)
    await page
      .getByRole('button', { name: 'Language', exact: true })
      .click({ trial: true })
  }
  await page.goto(new URL('arcade/?game=emerald', base).href)
  await page.getByRole('button', { name: 'New adventure' }).click()
  const emeraldDialog = page.locator('dialog.hub-dialog[open]')
  await emeraldDialog.getByRole('button', { name: /^Play a ROM Hack/ }).click()
  assert.equal(
    await emeraldDialog
      .getByRole('link', { name: 'Open Hackdex' })
      .getAttribute('href'),
    'https://hackdex.app/'
  )
  await emeraldDialog
    .getByText('No ROM hacks uploaded for this game yet.')
    .waitFor()
  const fixture = Buffer.alloc(1024)
  fixture.writeUInt32LE(0xeafffffe, 0) // ARM branch to self.
  fixture.write('TEST', 0xac)
  fixture[0xb2] = 0x96
  const hackRom = process.env.ARCADE_HACK_ROM
    ? await readFile(process.env.ARCADE_HACK_ROM)
    : fixture
  const chooseHack = async (name, buffer) => {
    const chooser = page.waitForEvent('filechooser')
    await emeraldDialog.getByRole('button', { name: 'Load ROM hack' }).click()
    await (
      await chooser
    ).setFiles({ name, mimeType: 'application/octet-stream', buffer })
  }
  const reopenHacks = async () => {
    await page.goto(new URL('arcade/?game=emerald', base).href)
    await page.getByRole('button', { name: 'New adventure' }).click()
    await emeraldDialog
      .getByRole('button', { name: /^Play a ROM Hack/ })
      .click()
  }
  await chooseHack('Invalid.gba', Buffer.alloc(64))
  await emeraldDialog
    .getByRole('alert')
    .filter({ hasText: 'That ROM could not be loaded.' })
    .waitFor()
  assert.equal(await emeraldDialog.getByRole('listitem').count(), 0)
  const waitForBoot = () =>
    page.waitForEvent('console', {
      predicate: (message) => message.text().includes('[arcade] mGBA started'),
    })
  await Promise.all([waitForBoot(), chooseHack('Adventure Demo.gba', hackRom)])
  const uploadedRun = page.url()
  await reopenHacks()
  await emeraldDialog.getByText('Adventure Demo', { exact: true }).waitFor()
  await chooseHack('Renamed Copy.GBA', hackRom)
  await page.waitForURL(/run=/)
  assert.equal(page.url(), uploadedRun)
  await reopenHacks()
  assert.equal(await emeraldDialog.getByRole('listitem').count(), 1)
  await Promise.all([
    waitForBoot(),
    emeraldDialog.getByRole('button', { name: 'Play', exact: true }).click(),
  ])
  await page.waitForURL(uploadedRun)
  await page.goto(new URL('arcade/?game=ruby', base).href)
  await page.getByRole('heading', { name: 'Choose an adventure' }).waitFor()
  assert.equal(await page.evaluate(() => crossOriginIsolated), false)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: /^Camp / }).waitFor()
  await openPlayer(page)
  await optionalBoot(page)
  await page.getByRole('button', { name: 'Language', exact: true }).click()
  const spanishOption = page.getByRole('menuitemradio', {
    name: 'Español',
    exact: true,
  })
  if (await spanishOption.count()) {
    await page
      .getByRole('menuitemradio', { name: 'Español', exact: true })
      .click()
    await page.waitForFunction(
      () => document.querySelector('.site-page-game')?.textContent === 'Rubí'
    )
    await page.goto(base.href)
    for (const [id, name] of [
      ['ruby', 'Rubí'],
      ['sapphire', 'Zafiro'],
      ['emerald', 'Esmeralda'],
      ['firered', 'Rojo Fuego'],
      ['leafgreen', 'Verde Hoja'],
    ]) {
      const card = page.locator(`.game-cartridge[data-version="${id}"]`)
      await card
        .locator('.game-cartridge-name')
        .getByText(name, { exact: true })
        .waitFor()
      assert.equal(
        await card.locator('.game-cartridge-name').textContent(),
        name
      )
    }
    await page
      .locator('.game-cartridge[data-version="firered"] .game-cartridge-rom')
      .click()
    await page
      .getByRole('heading', { name: 'ROM de Rojo Fuego', exact: true })
      .waitFor()
    await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
    await page
      .locator('.game-cartridge[data-version="firered"] .game-cartridge-main')
      .click()
    await page
      .getByRole('heading', {
        name: 'Añadir una partida de Rojo Fuego',
        exact: true,
      })
      .waitFor()
    for (const route of ['hub', 'lab']) {
      await page.goto(new URL(`${route}/?game=firered`, base).href)
      await page.waitForFunction(
        () =>
          document.querySelector('.site-page-game')?.textContent ===
          'Rojo Fuego'
      )
    }
    await page.getByRole('button', { name: 'Idioma', exact: true }).click()
    await page
      .getByRole('menuitemradio', { name: 'English', exact: true })
      .click()
    await page.waitForFunction(
      () => document.querySelector('.site-page-game')?.textContent === 'FireRed'
    )
  } else {
    assert.deepEqual(await page.getByRole('menuitemradio').allTextContents(), [
      'English',
    ])
    await page.keyboard.press('Escape')
  }
  await context.close()

  const invalid = await browser.newPage()
  await invalid.goto(new URL('arcade/?game=pikachu', base).href)
  await invalid.locator('.game-cartridge').first().waitFor()
  console.log(
    'PASS: cartridge selectors, shared desktop/mobile frame, adventure dialog, direct Arcade entry, return navigation, language options, invalid game handling.'
  )
} finally {
  await browser.close()
}
