import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  browserSuite,
  button,
  confirmAction,
  startSite,
  startWithoutGame,
  demoRom,
} from './browser.mjs'
import {
  installEmulator,
  loadCartridge,
  phone,
  setButton,
  checkHeld,
} from './fixtures/emulator.mjs'

const journey = browserSuite('preview')
const game = process.env.ARCADE_GAME ?? 'ruby'
const playerUrl = 'arcade/?game=' + game + '&run=original'

async function openPlayer(page) {
  await page.goto(playerUrl)
  // Wait for the page's own reload, never mask first-visit bugs with reload().
  await page.waitForFunction(() => crossOriginIsolated)
  await page.locator('.arcade-stage').waitFor()
}

journey(
  'The root worker isolates the whole site including reloads and deep links',
  async (page) => {
    await openPlayer(page)
    assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller))
    assert.equal(
      await page.evaluate(() =>
        sessionStorage.getItem('pkcamp:isolation-reload')
      ),
      null
    )
    await page.reload()
    await page.waitForFunction(() => crossOriginIsolated)
    await startSite(page)
    assert.deepEqual(
      await page.evaluate(() => [
        crossOriginIsolated,
        !!navigator.serviceWorker.controller,
      ]),
      [true, true]
    )
  }
)

journey(
  'Start cartridges, shared frame and adventure chooser fit desktop and mobile',
  async (page) => {
    await startSite(page)
    await page.locator('.game-cartridge').first().waitFor()
    assert.equal(await page.locator('.game-cartridge').count(), 5)
    await page
      .getByRole('button', { name: /^Ruby: .*Add a game ROM\./ })
      .click()
    await page
      .getByRole('heading', { name: 'Game ROM for Ruby', exact: true })
      .waitFor()
    await button(page, 'Close').click()
    await button(page, 'Continue without a game').click()
    await button(page, 'Continue').click()
    await button(page, 'Camp').waitFor()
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
      await page.goto('hub/?game=ruby')
      const hub = await readFrame()
      for (const route of [
        'camp/?mode=move',
        'lab/?game=ruby&mode=settings&tab=adventures',
        'arcade/?game=ruby&mode=adventure',
      ]) {
        await page.goto(route)
        if (route.startsWith('camp/'))
          await page.locator('.camp-page').waitFor()
        assert.deepEqual(
          await readFrame(),
          hub,
          `${viewport.width}px: ${route}`
        )
      }
      await page.getByRole('button', { name: 'New adventure' }).click()
      const dialog = page.locator('.cab-screen dialog.hub-dialog[open]')
      await dialog.getByRole('heading', { name: 'New adventure' }).waitFor()
      assert.equal(await dialog.evaluate((el) => el.matches(':modal')), false)
      await dialog.getByRole('button', { name: /^Play Ruby/ }).click()
      await button(dialog, 'Choose game ROM').waitFor()
      await button(dialog, 'Back').click()
      await dialog.getByRole('button', { name: /^Play a ROM hack/ }).click()
      await dialog
        .getByRole('heading', { name: 'Play a ROM hack', exact: true })
        .waitFor()
      await dialog.getByRole('link', { name: 'Open Hackdex' }).waitFor()
      assert.equal(await dialog.locator('input:not([type=file])').count(), 0)
      await checkCabinetPage(page)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await openPlayer(page)
      assert.deepEqual(await readFrame(), hub, `${viewport.width}px: player`)
      await button(page, 'Language').click({ trial: true })
    }
  }
)

journey(
  'Adventure settings stay in the cabinet and a valid file can launch after a rejected one',
  async (page) => {
    await page.goto('arcade/?game=emerald&mode=adventure')
    const pickerUrl = page.url()
    const deck = page.locator('.cab-deck')
    const cabinetPage = page.locator('.cab-screen dialog.arcade-menu[open]')
    await button(deck, 'Skins').click()
    await cabinetPage.getByRole('group', { name: 'Cover' }).waitFor()
    assert.equal(page.url(), pickerUrl, 'Skins must stay in the Arcade')
    await button(deck, 'Skins').click()
    await cabinetPage.waitFor({ state: 'hidden' })
    await button(deck, 'Controls').click()
    await cabinetPage.getByRole('heading', { name: 'Controls' }).waitFor()
    await button(cabinetPage, 'Close').click()
    await cabinetPage.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'New adventure' }).click()
    const emeraldDialog = page.locator('.cab-screen dialog.hub-dialog[open]')
    await emeraldDialog
      .getByRole('button', { name: /^Play a ROM hack/ })
      .click()
    assert.equal(
      await emeraldDialog
        .getByRole('link', { name: 'Open Hackdex' })
        .getAttribute('href'),
      'https://hackdex.app/'
    )
    await emeraldDialog.getByText('No saved ROM hacks for this game.').waitFor()
    const hackRom = process.env.ARCADE_HACK_ROM
      ? await readFile(process.env.ARCADE_HACK_ROM)
      : demoRom()
    const chooseHack = async (name, buffer) => {
      const chooser = page.waitForEvent('filechooser')
      await emeraldDialog.getByRole('button', { name: 'Load ROM hack' }).click()
      await (
        await chooser
      ).setFiles({ name, mimeType: 'application/octet-stream', buffer })
    }
    await chooseHack('Invalid.gba', Buffer.alloc(64))
    await emeraldDialog
      .getByRole('alert')
      .filter({ hasText: 'That game ROM could not be loaded.' })
      .waitFor()
    assert.equal(await emeraldDialog.getByRole('listitem').count(), 0)
    const boot = page.waitForEvent('console', {
      predicate: (message) => message.text().includes('[arcade] mGBA started'),
    })
    await Promise.all([boot, chooseHack('Adventure Demo.gba', hackRom)])
  }
)

journey(
  'Hub → automatic Play → Trade → Adventure → Play → Hub',
  async (page) => {
    await startWithoutGame(page)
    await page.goto('hub/?game=ruby')
    await page.evaluate(() => {
      window.originalDocument = document
    })
    await button(page, 'Arcade').click()
    await page.locator('.arcade-stage').waitFor()
    assert.equal(new URL(page.url()).searchParams.get('run'), 'original')
    const canvas = await page.locator('.arcade-screen').elementHandle()
    const modes = page.locator('.arcade-modes')
    await button(modes, 'Trade').click()
    await page.waitForURL('arcade/?game=ruby&mode=trade')
    await page.locator('.arcade-trade').waitFor()
    assert.equal(await page.locator('.arcade-stage').count(), 0)
    await button(modes, 'Adventure').click()
    await page.getByRole('heading', { name: 'Choose an adventure' }).waitFor()
    assert.equal(await page.evaluate(() => crossOriginIsolated), true)
    await button(modes, 'Play').click()
    await page.locator('.arcade-stage').waitFor()
    assert.ok(
      await page
        .locator('.arcade-screen')
        .evaluate((node, first) => node === first, canvas)
    )
    assert.equal(new URL(page.url()).searchParams.get('run'), 'original')
    await button(page, 'Back').click()
    await button(page, 'Camp').waitFor()
    assert.ok(await page.evaluate(() => window.originalDocument === document))
  }
)

journey(
  'Back can be cancelled in a running game and re-entry shares the core',
  async (page) => {
    const hub = 'hub/?game=ruby'
    // Start has no worker or isolation headers. The Hub gets isolation
    // headers and a simulated core whose start and stop calls we can count.
    await installEmulator(page, hub)
    await startWithoutGame(page)
    await page.goto(hub)
    await button(page, 'Arcade').click()
    await loadCartridge(page, 'ruby')
    await page.locator('.arcade-power').click()
    await page.waitForFunction(() => window.testArcadeCore?.starts === 1)
    const player = page.url()
    await confirmAction(page, () => page.goBack())
    await page.waitForURL(player)
    assert.equal(await page.evaluate(() => window.testArcadeCore.stops), 0)
    await confirmAction(page, () => page.goBack(), true)
    await button(page, 'Camp').waitFor()
    assert.equal(await page.evaluate(() => window.testArcadeCore.stops), 1)
    await button(page, 'Arcade').click()
    await page.waitForFunction(() => window.testArcadeCore?.starts === 2)
    assert.equal(
      await page.evaluate(
        () =>
          window.testArcadeCore.canvas ===
          document.querySelector('.arcade-screen')
      ),
      true
    )
  },
  { serviceWorkers: 'block' }
)

journey('Invalid Arcade links return to Start', async (page) => {
  await page.goto('arcade/?game=pikachu')
  await page.waitForURL('./')
  await page.locator('.game-cartridge').first().waitFor()
})

journey(
  'Language selection persists across the player and Lab',
  async (page) => {
    await startWithoutGame(page)
    await openPlayer(page)
    await button(page, 'Language').click()
    const spanishOption = page.getByRole('menuitemradio', {
      name: 'Español',
      exact: true,
    })
    await spanishOption.click()
    await page.waitForFunction(
      () => document.querySelector('.site-page-game')?.textContent === 'Rubí'
    )
    await page.goto('lab/?game=firered')
    await page.getByText('Rojo Fuego', { exact: true }).first().waitFor()
    await button(page, 'Idioma').click()
    await page
      .getByRole('menuitemradio', { name: 'English', exact: true })
      .click()
    await page.waitForFunction(
      () => document.querySelector('.site-page-game')?.textContent === 'FireRed'
    )
  }
)

if (process.env.ARCADE_ROM)
  journey('Local game boots and pauses', async (page) => {
    await openPlayer(page)
    await page
      .locator('input[type=file][accept=".gba"]')
      .setInputFiles(process.env.ARCADE_ROM)
    await button(page, 'Choose game ROM').waitFor({ state: 'hidden' })
    if (process.env.ARCADE_SAVE) {
      const imported = page.waitForEvent('console', {
        predicate: (message) =>
          /\[arcade\] (SAV selected|Blank SAV)/.test(message.text()),
      })
      await page
        .locator('input[type=file][accept=".sav"]')
        .setInputFiles(process.env.ARCADE_SAVE)
      await imported
    }
    const started = page.waitForEvent('console', {
      predicate: (message) => message.text().includes('[arcade] mGBA started'),
      timeout: 30_000,
    })
    await page.locator('.arcade-power').click()
    await started
    await page.keyboard.press('KeyX')
    await page.locator('.arcade-menu[open]').waitFor()
    await page.keyboard.press('Escape')
  })

async function checkCabinetPage(page) {
  const panel = page.locator('.cab-screen dialog[open]:visible')
  const size = await panel.evaluate((dialog) => {
    const glass = dialog.closest('.cab-screen').getBoundingClientRect()
    const rect = dialog.getBoundingClientRect()
    return {
      modal: dialog.matches(':modal'),
      overflow: dialog.scrollWidth - dialog.clientWidth,
      edges: [
        glass.left - rect.left,
        glass.top - rect.top,
        rect.right - glass.right,
        rect.bottom - glass.bottom,
      ],
    }
  })
  assert.equal(size.modal, false)
  assert.ok(
    size.overflow <= 1 && size.edges.every((edge) => edge <= 1),
    JSON.stringify(size)
  )
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1440, 900],
  [667, 375],
]) {
  journey(
    `Player and cabinet dialogs fit ${width} × ${height}`,
    async (page) => {
      await openPlayer(page)
      await checkRatio(page)
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1
        )
      )
      const power = await page.locator('.arcade-power').boundingBox()
      const screen = await page.locator('.arcade-screen').boundingBox()
      assert.ok(power.y + power.height <= screen.y + screen.height + 1)
      const deck = page.locator('.cab-deck')
      for (const name of ['Skins', 'Controls', 'Menu']) {
        await button(deck, name).click()
        await checkCabinetPage(page)
      }
      await button(page, 'Advanced options').click()
      await checkCabinetPage(page)
      assert.ok(await button(page, 'Download game ROM').isDisabled())
      await button(page, '‹ Menu').click()
      await button(page, 'Pokédex guide').click()
      await page.locator('.pokedex-guide[open]').waitFor()
      await checkCabinetPage(page)
      await page.keyboard.press('Escape')
      await page.locator('.pokedex-guide[open]').waitFor({ state: 'hidden' })
    },
    { viewport: { width, height }, hasTouch: width < 900 }
  )
}

async function checkRatio(page) {
  await page.waitForFunction(() => {
    const { width, height } = document
      .querySelector('.arcade-screen')
      .getBoundingClientRect()
    return height > 0 && Math.abs(width / height - 1.5) < 0.01
  })
}

for (const options of [
  { viewport: { width: 1440, height: 900 } },
  { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
]) {
  journey(
    `Native fullscreen returns to the cabinet on ${options.hasTouch ? 'touch' : 'desktop'}`,
    async (page) => {
      await openPlayer(page)
      await page.keyboard.press('KeyX')
      await page.getByRole('button', { name: /Full screen/i }).click()
      await page.waitForFunction(() =>
        document.fullscreenElement?.matches('.arcade-display')
      )
      await checkRatio(page)
      const exit = page.getByRole('button', { name: /Leave full screen/i })
      if (options.hasTouch) await exit.tap()
      else await exit.press('Enter')
      await page.waitForFunction(() => !document.fullscreenElement)
      await page
        .locator('.arcade-display[data-mode]')
        .waitFor({ state: 'detached' })
      assert.ok(
        await button(page.locator('.arcade-modes'), 'TV Mode').isDisabled()
      )
    },
    options
  )
}

journey(
  'Controller remapping survives reload and TV pairing',
  async (page) => {
    await installEmulator(page, playerUrl)
    await openPlayer(page)
    await page.keyboard.press('KeyX')
    await button(page, 'Controls').click()
    await button(page, 'Controller').click()
    const controllerSettings = page.getByRole('dialog', {
      name: 'Controller',
      exact: true,
    })
    await controllerSettings
      .getByText('Press any controller button', { exact: true })
      .waitFor()
    await page.evaluate(() => {
      window.testGamepad.connected = true
    })
    await controllerSettings
      .getByText('Test Gamepad · Connected', { exact: true })
      .waitFor()
    await page.getByRole('button', { name: /^A Button 1$/ }).click()
    await setButton(page, 2, true)
    await page.getByRole('button', { name: /^A Button 3$/ }).waitFor()
    await controllerSettings
      .getByText('Live input preview: A', { exact: true })
      .waitFor()
    await setButton(page, 2, false)
    await page.reload()
    await page.waitForURL(playerUrl)
    await page.locator('.arcade-stage').waitFor()

    await loadCartridge(page, game)
    // TV Mode waits on the screen for a controller, then plays full screen.
    const tvMode = page
      .locator('.arcade-modes')
      .getByRole('button', { name: 'TV Mode', exact: true })
    const pairing = page.getByRole('group', { name: 'TV Mode', exact: true })
    await tvMode.click()
    await pairing
      .getByText('Press any controller button', { exact: true })
      .waitFor()
    assert.equal(await page.locator('.arcade-power').count(), 0)
    assert.equal(await page.locator('.arcade-display[data-mode]').count(), 0)
    await button(pairing, 'Cancel').click()
    await page.locator('.arcade-power').waitFor()
    await tvMode.click()
    assert.equal(await page.evaluate(() => window.testArcadeCore.starts), 0)
    await page.evaluate(() => {
      window.testGamepad.connected = true
    })
    await page.locator('.arcade-display[data-mode="tv"]').waitFor()
    await page.waitForFunction(() => window.testArcadeCore?.starts === 1)
    // Fullscreen is unavailable here, so the bar offers none.
    assert.equal(
      await page.getByRole('button', { name: /Full screen/ }).count(),
      0
    )
    await button(page, 'Exit TV Mode').click()
    await checkHeld(page, [])
    await setButton(page, 2, true)
    await checkHeld(page, ['a'])

    await page.keyboard.down('KeyA')
    await setButton(page, 2, false)
    await checkHeld(page, ['a'])
    await page.keyboard.up('KeyA')
    await checkHeld(page, [])
    await page.evaluate(() => {
      window.testGamepad.axes[0] = -0.8
    })
    await checkHeld(page, ['left'])
    await page.evaluate(() => {
      window.testGamepad.axes[0] = 0
    })
    await checkHeld(page, [])
    await setButton(page, 12, true)
    await checkHeld(page, ['up'])
    await setButton(page, 12, false)

    await setButton(page, 2, true)
    await checkHeld(page, ['a'])
    await page.keyboard.press('KeyX')
    await checkHeld(page, [])
    assert.equal(
      await page
        .locator('dialog[data-view]')
        .getByRole('button', { name: 'TV Mode', exact: true })
        .count(),
      0
    )
    await page.keyboard.press('KeyX')
  },
  phone
)

async function startSimulatedGame(page) {
  await installEmulator(page, playerUrl)
  await openPlayer(page)
  const rom = await loadCartridge(page, game)
  await page.locator('.arcade-power').click()
  await page.waitForFunction(() => window.testArcadeCore?.starts === 1)
  return rom
}

journey(
  'TV Mode releases held inputs on blur, disconnect and reconnect',
  async (page) => {
    await startSimulatedGame(page)
    await page.evaluate(() => {
      window.testGamepad.connected = true
    })
    await checkHeld(page, [])
    await setButton(page, 0, true)
    await checkHeld(page, ['a'])
    const tvMode = button(page.locator('.arcade-modes'), 'TV Mode')
    // A connected controller goes straight to TV Mode.
    await tvMode.click()
    await page
      .getByText('Open Control Center → Screen Mirroring → Choose your TV.', {
        exact: true,
      })
      .waitFor()
    await button(page, 'Dismiss').click()
    await page
      .getByText('Open Control Center → Screen Mirroring → Choose your TV.', {
        exact: true,
      })
      .waitFor({ state: 'hidden' })
    await page.waitForFunction(() => !window.testArcadeCore.paused)
    await checkHeld(page, [])
    await checkRatio(page)
    assert.equal(await page.evaluate(() => document.fullscreenElement), null)
    assert.equal(await page.locator('.delta-skin').count(), 0)
    await page.setViewportSize({ width: 650, height: 390 })
    await checkRatio(page)
    const viewport = await page.locator('.arcade-display').boundingBox()
    assert.deepEqual(viewport, { x: 0, y: 0, width: 650, height: 390 })

    await setButton(page, 0, false)
    await checkHeld(page, [])
    await setButton(page, 0, true)
    await checkHeld(page, ['a'])
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await checkHeld(page, [])
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await checkHeld(page, [])
    await setButton(page, 0, false)
    await checkHeld(page, [])
    await setButton(page, 0, true)
    await checkHeld(page, ['a'])

    await page.evaluate(() => {
      window.testGamepad.connected = false
    })
    await page.locator('.delta-skin').waitFor()
    await checkHeld(page, [])
    await checkRatio(page)
    await page.evaluate(() => {
      window.testGamepad.connected = true
    })
    await page.locator('.delta-skin').waitFor({ state: 'detached' })
    await checkHeld(page, [])

    await setButton(page, 0, false)
    await checkHeld(page, [])
    await setButton(page, 0, true)
    await checkHeld(page, ['a'])
  },
  phone
)

journey(
  'An in-game save survives backgrounding and downloads byte for byte',
  async (page) => {
    await startSimulatedGame(page)
    await page.evaluate(() => {
      window.testGamepad.connected = true
    })
    await checkHeld(page, [])
    await button(page.locator('.arcade-modes'), 'TV Mode').click()
    await button(page, 'Dismiss').click()
    await page.waitForFunction(() => !window.testArcadeCore.paused)
    await checkHeld(page, [])
    await setButton(page, 0, true)
    await checkHeld(page, ['a'])
    await page.evaluate(() => {
      window.testArcadeCore.save()
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        value: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.getByRole('button', { name: /Resume$/ }).waitFor()
    await checkHeld(page, [])
    await page.evaluate(() => {
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.getByRole('button', { name: /Resume$/ }).click()
    await checkHeld(page, [])
    await button(page, 'Exit TV Mode').click()
    await page
      .locator('.arcade-display[data-mode]')
      .waitFor({ state: 'detached' })
    await page
      .locator('.arcade-save-chip')
      .getByText('Saved!', { exact: true })
      .waitFor()
    assert.equal(
      await page.evaluate(() => {
        const core = window.testArcadeCore
        return (
          core.starts === 1 &&
          core.stops === 0 &&
          core.canvas === document.querySelector('.arcade-screen')
        )
      }),
      true
    )
    await page.keyboard.press('KeyX')
    await button(page, 'Advanced options').click()
    const download = page.waitForEvent('download')
    await button(page, 'Download save').click()
    const actual = await readFile(await (await download).path())
    const expected = await page.evaluate(() =>
      Array.from(window.testArcadeCore.saveBytes)
    )
    assert.deepEqual(actual, Buffer.from(expected))
  },
  phone
)

journey(
  'Exit blocks background Play and cancelling a replacement keeps the current game',
  async (page) => {
    const rom = await startSimulatedGame(page)
    await page.keyboard.press('KeyX')
    await button(page, 'Exit Arcade').click()
    const exit = page.locator('.cab-screen .arcade-exit[open]')
    await exit.waitFor()
    // No background control may resume the core under the exit confirmation.
    assert.equal(await page.evaluate(() => window.testArcadeCore.paused), true)
    // Playwright role queries can still find inert controls. Try actual pointer
    // and keyboard focus on the background Play button.
    const play = page.locator('.arcade-modes [aria-label="Play"]')
    const bounds = await play.boundingBox()
    await page.mouse.click(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2
    )
    assert.equal(
      await play.evaluate((el) => {
        el.focus()
        return document.activeElement === el
      }),
      false
    )
    assert.ok(
      await page
        .locator('.arcade-power')
        .evaluate((el) => !!el.closest('[inert]'))
    )
    await page.keyboard.press('KeyX')
    assert.ok(await exit.isVisible())
    assert.equal(await page.evaluate(() => window.testArcadeCore.paused), true)
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !window.testArcadeCore.paused)
    await page.keyboard.press('KeyX')
    await button(page, 'Advanced options').click()
    await page.locator('input[accept=".gba"]').setInputFiles({
      name: 'replacement.gba',
      mimeType: 'application/octet-stream',
      buffer: rom,
    })
    const replacement = page.locator('.cab-screen .arcade-replace[open]')
    await replacement.waitFor()
    await page.keyboard.press('Escape')
    await replacement.waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => window.testArcadeCore.stops), 0)
  },
  phone
)
