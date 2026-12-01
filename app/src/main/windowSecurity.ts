import { app, type Session, type WebContents, type WebPreferences } from 'electron'
import { join } from 'node:path'
import { preloadEnvArg } from '../shared/preloadEnv'

/**
 * Every Goma window's webPreferences: the preload, sandboxed and isolated from the page (it gets what it needs from
 * main's environment as an argument, shared/preloadEnv.ts), no Node in the page, and DevTools only in development.
 */
export function windowPreferences(extra: WebPreferences = {}, o: { env?: Record<string, string | undefined>; packaged?: boolean } = {}): WebPreferences {
  return {
    preload: join(__dirname, '../preload/index.cjs'),
    sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
    devTools: !(o.packaged ?? app.isPackaged),
    additionalArguments: [preloadEnvArg(o.env ?? process.env)],
    ...extra,
  }
}

/** a window that shows only Goma's own page (the widget, the cards): no new windows, no navigating anywhere else */
export function lockNavigation(contents: Pick<WebContents, 'setWindowOpenHandler' | 'on'>) {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (e) => e.preventDefault())
}

/** what the pages may ask the browser for: copying to the clipboard (Copy buttons). Anything else is refused. */
export const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set(['clipboard-sanitized-write'])

/** Chromium permissions for Goma's pages: only ALLOWED_PERMISSIONS; the mic, camera, location… are never given to a page */
export function installPermissionHandlers(s: Pick<Session, 'setPermissionRequestHandler' | 'setPermissionCheckHandler'>) {
  s.setPermissionRequestHandler((_contents, permission, callback) => callback(ALLOWED_PERMISSIONS.has(permission)))
  s.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.has(permission))
}

/** the DevTools shortcuts (Ctrl+Shift+I, ⌥⌘I, F12); a packaged build swallows them */
export function isDevToolsShortcut(input: { type: string; key: string; code?: string; control: boolean; meta: boolean; shift: boolean; alt: boolean }): boolean {
  if (input.type !== 'keyDown') return false
  const key = input.code === 'KeyI' ? 'i' : input.key.toLowerCase()
  if (key === 'f12') return true
  // ⌥⌘I: on a Mac, Option changes the key typed (ˆ), so the physical key is checked too
  return key === 'i' && ((input.control && input.shift && !input.meta) || (input.meta && input.alt))
}

/** packaged builds: every page (every window, now and later) swallows the DevTools shortcuts */
export function blockDevToolsShortcuts(packaged = app.isPackaged) {
  if (!packaged) return
  app.on('web-contents-created', (_e, contents) => {
    contents.on('before-input-event', (event, input) => { if (isDevToolsShortcut(input)) event.preventDefault() })
    contents.on('devtools-opened', () => contents.closeDevTools())
  })
}
