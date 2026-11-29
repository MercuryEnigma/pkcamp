import assert from 'node:assert/strict'
import { launch, openPlayer } from './arcade-browser.mjs'

const browser = await launch()
try {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1440, 900],
    [1920, 1080],
    [667, 375],
    [850, 600],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 900,
    })
    try {
      const page = await context.newPage()
      await openPlayer(page)
      const metrics = await page.evaluate(() => {
        const box = (selector) =>
          document.querySelector(selector).getBoundingClientRect()
        const screen = box('.arcade-screen')
        return {
          pageWidth: document.documentElement.scrollWidth,
          ratio: screen.width / screen.height,
          playBottom: box('.arcade-power').bottom,
          tvTop: box('.arcade-start-tv').top,
          tvBottom: box('.arcade-start-tv').bottom,
          screenBottom: screen.bottom,
        }
      })
      assert.ok(
        metrics.pageWidth <= width + 1,
        `${width}×${height}: page overflow`
      )
      assert.ok(Math.abs(metrics.ratio - 1.5) < 0.01, 'Display must be 3:2')
      assert.ok(
        metrics.tvTop >= metrics.playBottom &&
          metrics.tvBottom <= metrics.screenBottom + 1,
        `${width}×${height}: TV Mode must fit below Play`
      )
      // The default skin carries Menu itself; the keyboard shortcut opens it.
      await page.keyboard.press('KeyX')
      await page.locator('dialog[open]').waitFor()
      for (const view of [null, 'Controls', 'Skins', 'Advanced options']) {
        if (view)
          await page.getByRole('button', { name: view, exact: true }).click()
        const size = await page.locator('dialog[open]').evaluate((dialog) => ({
          width: dialog.clientWidth,
          content: dialog.scrollWidth,
          height: dialog.getBoundingClientRect().height,
        }))
        assert.ok(
          size.content <= size.width + 1 && size.height <= height,
          `Menu overflow at ${width}×${height}`
        )
        if (view === 'Advanced options') {
          const opacity = await page
            .getByRole('button', { name: 'Download ROM', exact: true })
            .evaluate((button) => getComputedStyle(button).opacity)
          assert.equal(
            opacity,
            '0.4',
            'Menu disabled styling must stay independent of player styles'
          )
        }
        if (view)
          await page
            .getByRole('button', { name: '‹ Menu', exact: true })
            .click()
      }
      console.log(
        `PASS: ${width}×${height}, 3:2 display, no overflow, all menu views.`
      )
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
