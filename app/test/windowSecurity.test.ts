import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { isPackaged: false, on: vi.fn() } }))
import { ALLOWED_PERMISSIONS, installPermissionHandlers, isDevToolsShortcut, lockNavigation, windowPreferences } from '../src/main/windowSecurity'
import { preloadEnvArg, preloadEnvFrom } from '../src/shared/preloadEnv'

const key = (o: Partial<{ key: string; code: string; control: boolean; meta: boolean; shift: boolean; alt: boolean; type: string }>) =>
  ({ type: 'keyDown', key: '', control: false, meta: false, shift: false, alt: false, ...o })

describe('every window is sandboxed', () => {
  it('sandbox, isolation and no Node; DevTools only in development', () => {
    const dev = windowPreferences({ backgroundThrottling: false }, { env: {}, packaged: false })
    expect(dev).toMatchObject({ sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: true, backgroundThrottling: false })
    expect(dev.preload).toMatch(/preload[\\/]index\.cjs$/)
    expect(windowPreferences({}, { env: {}, packaged: true }).devTools).toBe(false)
  })
  it("hands the preload only the environment it reads, as an argument, and reads it back", () => {
    const prefs = windowPreferences({}, { env: { YOGURT_FAKE: '1', YOGURT_FAKE_PLATFORM: 'win32', YOGURT_PHONE: '1', HOME: '/home/x', GOOGLE_SECRET: 's' } })
    const args = prefs.additionalArguments!
    expect(args).toHaveLength(1)
    expect(args[0]).not.toContain('HOME')
    expect(args[0]).not.toContain('GOOGLE_SECRET')
    expect(preloadEnvFrom(['electron', '--type=renderer', ...args])).toEqual({ YOGURT_FAKE: '1', YOGURT_FAKE_PLATFORM: 'win32', YOGURT_PHONE: '1' })
    expect(preloadEnvFrom(['electron'])).toEqual({})
    expect(preloadEnvFrom(['--goma-preload-env=%7Bnot-json'])).toEqual({})
    expect(preloadEnvFrom([preloadEnvArg({})])).toEqual({})
  })
})

describe('the widget and the cards stay on their page', () => {
  it('denies new windows and navigation', () => {
    const on = vi.fn(), setWindowOpenHandler = vi.fn()
    lockNavigation({ on, setWindowOpenHandler } as never)
    expect(setWindowOpenHandler.mock.calls[0][0]({ url: 'https://example.com' })).toEqual({ action: 'deny' })
    const e = { preventDefault: vi.fn() }
    on.mock.calls.find((c) => c[0] === 'will-navigate')![1](e, 'https://example.com')
    expect(e.preventDefault).toHaveBeenCalled()
  })
})

describe('Chromium permissions', () => {
  it('only clipboard writing is allowed; the mic, camera, location and the rest are refused', () => {
    const s = { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() }
    installPermissionHandlers(s as never)
    const request = s.setPermissionRequestHandler.mock.calls[0][0], check = s.setPermissionCheckHandler.mock.calls[0][0]
    for (const p of ['media', 'geolocation', 'notifications', 'midi', 'openExternal', 'display-capture', 'clipboard-read', 'hid', 'serial', 'usb']) {
      const cb = vi.fn(); request({}, p, cb); expect(cb).toHaveBeenCalledWith(false)
      expect(check({}, p)).toBe(false)
    }
    const cb = vi.fn(); request({}, 'clipboard-sanitized-write', cb); expect(cb).toHaveBeenCalledWith(true)
    expect(check({}, 'clipboard-sanitized-write')).toBe(true)
    expect([...ALLOWED_PERMISSIONS]).toEqual(['clipboard-sanitized-write'])
  })
})

describe('DevTools shortcuts', () => {
  it('Ctrl+Shift+I, ⌥⌘I and F12 are the DevTools; other keys are not', () => {
    expect(isDevToolsShortcut(key({ key: 'I', control: true, shift: true }))).toBe(true)
    expect(isDevToolsShortcut(key({ key: 'ˆ', code: 'KeyI', meta: true, alt: true }))).toBe(true)
    expect(isDevToolsShortcut(key({ key: 'F12' }))).toBe(true)
    expect(isDevToolsShortcut(key({ key: 'F12', type: 'keyUp' }))).toBe(false)
    expect(isDevToolsShortcut(key({ key: 'i', control: true }))).toBe(false)
    expect(isDevToolsShortcut(key({ key: 'C', control: true, shift: true }))).toBe(false)
    expect(isDevToolsShortcut(key({ key: 'k', meta: true }))).toBe(false)
  })
})
