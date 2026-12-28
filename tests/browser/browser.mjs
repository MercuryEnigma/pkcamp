import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import { createServer, preview } from 'vite'

// Use Vite's dev server when a test needs to replace an integration module.
// The Arcade's isolation worker and production bundles run on Vite preview.
export function browserSuite(kind) {
  let server, browser, base
  before(async () => {
    const options = { host: '127.0.0.1', port: 0, open: false }
    if (kind === 'preview') {
      server = await preview({ preview: options })
    } else {
      server = await createServer({ server: { ...options, hmr: false } })
      await server.listen()
    }
    base = server.resolvedUrls.local[0]
    browser = await chromium.launch({
      channel: process.env.ARCADE_BROWSER_CHANNEL ?? 'chrome',
    })
  })

  after(async () => {
    await browser?.close()
    await server?.close()
  })

  // Each journey starts with empty browser storage and its own service workers.
  return (name, journey, options = {}) =>
    test(name, async () => {
      const context = await browser.newContext({ baseURL: base, ...options })
      const errors = []
      context.on('weberror', (event) => errors.push(event.error().message))
      context.setDefaultTimeout(15000)
      try {
        const page = await context.newPage()
        await journey(page)
        assert.deepEqual(errors, [], 'Uncaught browser errors')
      } finally {
        await context.close()
      }
    })
}

export function button(scope, name) {
  return scope.getByRole('button', { name, exact: true })
}

export async function startSite(page) {
  await page.goto('./')
  await button(page, 'Start').click()
}

export async function startWithoutGame(page) {
  await startSite(page)
  await button(page, 'Continue without a game').click()
  await button(page, 'Continue').click()
  await button(page, 'Camp').waitFor()
}

export async function confirmAction(page, action, accept = false) {
  const pending = page.waitForEvent('dialog')
  const click = action()
  const dialog = await pending
  if (accept) await dialog.accept()
  else await dialog.dismiss()
  await click
  return dialog.message()
}

// Synthetic GBA header and a single branch to itself. No game data.
export function demoRom() {
  const bytes = Buffer.alloc(1024)
  bytes.writeUInt32LE(0xeafffffe, 0)
  bytes.write('TEST', 0xac)
  bytes[0xb2] = 0x96
  return bytes
}
