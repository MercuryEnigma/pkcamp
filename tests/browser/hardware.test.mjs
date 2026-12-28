import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import {
  browserSuite,
  button,
  confirmAction,
  startSite,
  startWithoutGame,
} from './browser.mjs'

const journey = browserSuite('dev')

journey(
  'Cartridge reads respect cancellation before and after the chooser returns',
  async (page) => {
    // Resolve the device chooser and the read separately, like a slow USB device.
    await page.route('**/src/services/device/index.ts*', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        path: resolve(import.meta.dirname, 'fixtures/device.mjs'),
      })
    )
    await startSite(page)
    await page.locator('[data-version="emerald"] .game-cartridge-main').click()
    await button(page, 'Continue').click()
    await button(page, 'Read from GBA').click()
    const task = page.locator('.camp-gba-task')
    const start = () => button(task, 'Continue').click()
    const leave = () => button(page, '← Choose another game').click()
    const cancelled = page.getByText('The save read was cancelled.')

    await start()
    assert.match(await confirmAction(page, leave), /cartridge transfer/)
    await button(task, 'Cancel').click()
    await page.evaluate(() => window.connectDevice())
    await cancelled.waitFor()
    assert.equal(await page.evaluate(() => window.reads), 0)

    await start()
    await page.evaluate(() => window.connectDevice())
    await page.waitForFunction(() => window.reads === 1)
    await button(task, 'Cancel').click()
    await page.evaluate(() => window.finishRead(new Uint8Array()))
    await cancelled.waitFor()

    await start()
    await confirmAction(page, leave, true)
    await page.evaluate(() => window.connectDevice())
    await page.locator('.game-cartridge').first().waitFor()
    assert.equal(await page.evaluate(() => window.reads), 1)
  }
)

journey(
  'Mystery Gift closes late connections and recovers from a failed stop',
  async (page) => {
    await page.route('**/src/services/mysteryGift/gbaGift.ts*', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        path: resolve(import.meta.dirname, 'fixtures/gift.mjs'),
      })
    )
    await startWithoutGame(page)
    await page.goto('lab/?mode=gifts')
    const leave = () => button(page, 'Back').click()
    const start = () => button(page, 'Start').click()
    await start()
    assert.match(await confirmAction(page, leave), /Mystery Gift group/)
    await button(page, 'Cancel').click()
    assert.ok(await page.evaluate(() => window.giftSignal.aborted))
    await page.evaluate(() => window.openGift())
    await page.getByText('Cancelled.', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.stops), 1)

    await start()
    await confirmAction(page, leave, true)
    await page.waitForURL('lab/?mode=tools')
    await page.evaluate(() => window.openGift())
    await page.waitForFunction(() => window.stops === 2)
    await page.evaluate(() => window.giftHandlers.onStatus({ stage: 'open' }))
    assert.equal(await button(page, 'Stop').count(), 0)

    await page.getByRole('button', { name: /^Mystery Gifts/ }).click()
    await start()
    await page.evaluate(() => {
      window.failStop = true
      window.openGift()
    })
    await button(page, 'Stop').click()
    await page.getByText('Simulated stop failure', { exact: true }).waitFor()
    await button(page, 'Start').waitFor()
    await page.evaluate(() =>
      window.giftHandlers.onFailed(Error('Late failure'))
    )
    assert.equal(await page.getByText(/Late failure/).count(), 0)
  }
)
