import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { base, game, launch, openPlayer, playerUrl } from './arcade-browser.mjs'

function createTestCore({ canvas }) {
  const files = new Map()
  const held = new Set()
  const core = (window.testArcadeCore = {
    canvas,
    held,
    starts: 0,
    stops: 0,
    paused: false,
  })
  return {
    FS: {
      analyzePath: (path) => ({ exists: files.has(path) }),
      mkdir: (path) => files.set(path, null),
      unlink: (path) => files.delete(path),
      writeFile: (path, value) => files.set(path, value),
    },
    addCoreCallbacks({ saveDataUpdatedCallback }) {
      core.save = () => {
        core.saveBytes = new Uint8Array(0x20000)
        const view = new DataView(core.saveBytes.buffer)
        // A complete slot with zero-filled payloads and checksums.
        for (let id = 0; id < 14; id++) {
          const offset = id * 0x1000
          view.setUint16(offset + 0xff4, id, true)
          view.setUint32(offset + 0xff8, 0x08012025, true)
          view.setUint32(offset + 0xffc, 1, true)
        }
        saveDataUpdatedCallback()
      }
    },
    buttonPress: (button) => held.add(button),
    buttonUnpress: (button) => held.delete(button),
    loadGame() {
      core.starts++
      return true
    },
    pauseGame: () => {
      core.paused = true
    },
    resumeGame: () => {
      core.paused = false
    },
    quitGame: () => {
      core.stops++
    },
    getSave: () => core.saveBytes,
    setCoreSettings() {},
    setFastForwardMultiplier() {},
    setVolume() {},
    toggleInput() {},
  }
}

async function installGamepad(page) {
  await page.addInitScript(() => {
    const pad = {
      id: 'Test Gamepad',
      index: 0,
      mapping: 'standard',
      connected: false,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0],
    }
    window.testGamepad = pad
    window.gamepadReads = 0
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => {
        window.gamepadReads++
        return [pad.connected ? pad : null]
      },
    })
  })
}

async function setButton(page, index, pressed) {
  await page.evaluate(
    ([index, pressed]) => {
      window.testGamepad.buttons[index] = { pressed, value: Number(pressed) }
    },
    [index, pressed]
  )
}

async function checkHeld(page, buttons) {
  const expected = [...buttons].sort().join(',')
  // Allow the hook to process the latest controller state before asserting.
  const reads = await page.evaluate(() => window.gamepadReads)
  await page.waitForFunction((reads) => window.gamepadReads >= reads + 2, reads)
  assert.equal(
    await page.evaluate(() => [...window.testArcadeCore.held].sort().join(',')),
    expected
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

const browser = await launch()
try {
  for (const options of [
    { viewport: { width: 1440, height: 900 } },
    { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  ]) {
    const context = await browser.newContext(options)
    const page = await context.newPage()
    if (!options.hasTouch) await installGamepad(page)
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
    if (!options.hasTouch) {
      await page.keyboard.press('KeyX')
      const tv = page.getByRole('dialog', { name: 'TV Mode', exact: true })
      const menuTv = page
        .locator('dialog[data-view]')
        .getByRole('button', { name: 'TV Mode', exact: true })
      await menuTv.click()
      await tv
        .getByText('Press any controller button', { exact: true })
        .waitFor()
      assert.equal(
        await tv
          .getByRole('button', { name: 'Continue', exact: true })
          .isDisabled(),
        true
      )
      assert.equal(await page.locator('.arcade-display[data-mode]').count(), 0)
      await tv.getByRole('button', { name: 'Cancel', exact: true }).click()
      await menuTv.click()
      await page.evaluate(() => {
        window.testGamepad.connected = true
      })
      await tv.getByText('Test Gamepad · Connected', { exact: true }).waitFor()
      await tv.getByRole('button', { name: 'Continue', exact: true }).click()
      await page.waitForFunction(() => document.fullscreenElement !== null)
      await page.evaluate(() => document.exitFullscreen())
      await page.locator('.arcade-display[data-mode="tv"]').waitFor()
      await page
        .getByRole('button', { name: 'Exit TV Mode', exact: true })
        .click()
      await page
        .locator('.arcade-display[data-mode]')
        .waitFor({ state: 'detached' })
    }
    await context.close()
  }

  const phone = await browser.newContext({
    viewport: { width: 390, height: 650 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  // Keep real isolation headers so the player uses its normal startup path,
  // and allow Playwright to substitute the core loader.
  await phone.route(playerUrl, async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      headers: {
        ...response.headers(),
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    })
  })
  const page = await phone.newPage()
  await installGamepad(page)
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false })
    Object.defineProperty(document, 'webkitFullscreenEnabled', { value: false })
  })
  await page.route(
    (url) => url.pathname === new URL('arcade/mgba/mgba.js', base).pathname,
    (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `export default ${createTestCore.toString()}`,
      })
  )
  await openPlayer(page)
  await page.keyboard.press('KeyX')
  await page.getByRole('button', { name: 'Controls', exact: true }).click()
  await page.getByRole('button', { name: 'Controller', exact: true }).click()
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

  const rom = Buffer.alloc(192)
  const gameCodes = {
    ruby: 'AXVE',
    sapphire: 'AXPE',
    emerald: 'BPEE',
    firered: 'BPRE',
    leafgreen: 'BPGE',
  }
  Buffer.from(gameCodes[game]).copy(rom, 0xac)
  await page.locator('input[accept=".gba"]').setInputFiles({
    name: 'test.gba',
    mimeType: 'application/octet-stream',
    buffer: rom,
  })
  const play = page.locator('.arcade-power')
  const startTv = page.locator('.arcade-start-tv')
  const tv = page.getByRole('dialog', { name: 'TV Mode', exact: true })
  const playBox = await play.boundingBox()
  const tvBox = await startTv.boundingBox()
  assert.ok(
    tvBox.y >= playBox.y + playBox.height && tvBox.height < playBox.height
  )
  await startTv.click()
  await tv.getByText('Press any controller button', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.testArcadeCore), undefined)
  await page.evaluate(() => {
    window.testGamepad.connected = true
  })
  await tv.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.waitForFunction(() => window.testArcadeCore?.starts === 1)
  await page.getByRole('button', { name: 'Exit TV Mode', exact: true }).click()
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
  await page.getByRole('button', { name: 'TV Mode', exact: true }).click()
  await page
    .getByText('Open Control Center → Screen Mirroring → Choose your TV.', {
      exact: true,
    })
    .waitFor()
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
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

  await setButton(page, 2, false)
  await checkHeld(page, [])
  await setButton(page, 2, true)
  await checkHeld(page, ['a'])
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await checkHeld(page, [])
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await checkHeld(page, [])
  await setButton(page, 2, false)
  await checkHeld(page, [])
  await setButton(page, 2, true)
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

  await setButton(page, 2, false)
  await checkHeld(page, [])
  await setButton(page, 2, true)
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
  await page.getByRole('button', { name: 'Exit TV Mode', exact: true }).click()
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
  await page
    .getByRole('button', { name: 'Advanced options', exact: true })
    .click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download save', exact: true }).click()
  const actual = await readFile(await (await download).path())
  const expected = await page.evaluate(() =>
    Array.from(window.testArcadeCore.saveBytes)
  )
  assert.deepEqual(actual, Buffer.from(expected))
  console.log(
    'PASS: native fullscreen exit, phone viewport fallback, controller remapping, neutral input gating, and save continuity with a simulated core and controller.'
  )
} finally {
  await browser.close()
}
