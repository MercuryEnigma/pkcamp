import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableIsolation } from './enableIsolation'

afterEach(() => vi.unstubAllGlobals())

function browser(isolated = false, attempted = false) {
  const storage = new Map(attempted ? [['pkcamp:isolation-reload', '1']] : [])
  const reload = vi.fn()
  const register = vi.fn().mockResolvedValue({})
  vi.stubGlobal('crossOriginIsolated', isolated)
  const workers = {
    controller: { scriptURL: '' },
    register,
    ready: Promise.resolve({}),
    getRegistration: vi.fn(),
  }
  vi.stubGlobal('navigator', { serviceWorker: workers })
  vi.stubGlobal('location', { origin: 'https://example.org' })
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  })
  vi.stubGlobal('window', { location: { reload } })
  return { storage, reload, register, workers }
}

describe('Site isolation bootstrap', () => {
  it('reloads a controlled but unisolated first visit before mounting', async () => {
    const { reload } = browser()
    expect(await enableIsolation()).toBe(false)
    expect(reload).toHaveBeenCalledOnce()
  })
  it('replaces the old Arcade worker even on an isolated deep link', async () => {
    const { workers, reload, register } = browser(true)
    const scope = location.origin + import.meta.env.BASE_URL + 'arcade/'
    workers.controller.scriptURL = scope + 'isolation-sw.js'
    const unregister = vi.fn()
    workers.getRegistration.mockResolvedValue({ scope, unregister })
    expect(await enableIsolation()).toBe(false)
    expect(unregister).toHaveBeenCalledOnce()
    expect(register).toHaveBeenCalledWith(
      import.meta.env.BASE_URL + 'isolation-sw.js',
      { scope: import.meta.env.BASE_URL }
    )
    expect(reload).toHaveBeenCalledOnce()
  })
  it('still mounts the site when registration is suppressed', async () => {
    const { workers, reload } = browser()
    workers.register.mockResolvedValue(undefined)
    expect(await enableIsolation()).toBe(true)
    expect(reload).not.toHaveBeenCalled()
  })
  it('allows the unsupported state after one failed isolation attempt', async () => {
    const { reload } = browser(false, true)
    expect(await enableIsolation()).toBe(true)
    expect(reload).not.toHaveBeenCalled()
  })
  it('clears the reload guard after isolation succeeds', async () => {
    const { storage, register } = browser(true, true)
    expect(await enableIsolation()).toBe(true)
    expect(storage.size).toBe(0)
    expect(register).not.toHaveBeenCalled()
  })
  it('propagates registration errors instead of mounting over them', async () => {
    const { register } = browser()
    register.mockRejectedValue(new Error('Worker blocked'))
    await expect(enableIsolation()).rejects.toThrow('Worker blocked')
  })
})
