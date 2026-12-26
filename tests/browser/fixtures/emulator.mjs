import assert from 'node:assert/strict'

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

export async function setButton(page, index, pressed) {
  await page.evaluate(
    ([index, pressed]) => {
      window.testGamepad.buttons[index] = { pressed, value: Number(pressed) }
    },
    [index, pressed]
  )
}

export async function checkHeld(page, buttons) {
  const expected = [...buttons].sort().join(',')
  // Allow the hook to process the latest controller state before asserting.
  const reads = await page.evaluate(() => window.gamepadReads)
  await page.waitForFunction((reads) => window.gamepadReads >= reads + 2, reads)
  assert.equal(
    await page.evaluate(() => [...window.testArcadeCore.held].sort().join(',')),
    expected
  )
}

export const phone = {
  viewport: { width: 390, height: 650 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
}

export async function installEmulator(page, playerUrl) {
  // Keep real isolation headers so the player uses its normal startup path,
  // and allow Playwright to substitute the core loader.
  await page.route(playerUrl, async (route) => {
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
  await installGamepad(page)
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false })
    Object.defineProperty(document, 'webkitFullscreenEnabled', {
      value: false,
    })
  })
  await page.route('**/arcade/mgba/mgba.js*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export default ${createTestCore.toString()}`,
    })
  )
}
export async function loadCartridge(page, game) {
  const rom = Buffer.alloc(192)
  const gameCodes = {
    ruby: 'AXVE',
    sapphire: 'AXPE',
    emerald: 'BPEE',
    firered: 'BPRE',
    leafgreen: 'BPGE',
  }
  Buffer.from(gameCodes[game]).copy(rom, 0xac)
  // The ROM goes to the loaded adventure: choose it once the player offers it,
  // as a player can, or the adventure's load can land after it.
  await page
    .locator('.arcade-message')
    .getByRole('button', { name: 'Choose game ROM', exact: true })
    .waitFor()
  await page.locator('input[accept=".gba"]').setInputFiles({
    name: 'test.gba',
    mimeType: 'application/octet-stream',
    buffer: rom,
  })

  return rom
}
