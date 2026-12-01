import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const main = readFileSync(join(__dirname, '../src/main/index.ts'), 'utf8')
/** the source of one ipcMain.handle('channel', …), up to the next handler */
const handler = (channel: string) => {
  const at = main.indexOf(`ipcMain.handle('${channel}'`)
  expect(at, channel).toBeGreaterThan(-1)
  const next = main.indexOf('ipcMain.handle(', at + 1)
  return main.slice(at, next < 0 ? undefined : next)
}

// The widget and the cards load the same page and preload as the main window. What changes things, opens links or
// gives out a secret answers only to the main window, like the app's other handlers of that kind.
describe('handlers that only the main window may use', () => {
  it.each(['account:recovery-key', 'sync:now', 'sync:set', 'notes:open-draft', 'notes:take-brief', 'workflows:test', 'audio:test', 'audio:test-cancel', 'search:lines'])(
    '%s checks which window asked', (channel) => {
      expect(handler(channel)).toMatch(/e\.sender [!=]== win\?\.webContents/)
    })
  it('a draft link is built in main from the meeting, never taken from the page', () => {
    const draft = handler('notes:open-draft')
    expect(draft).toMatch(/buildDraftUrl\(kind, \{ to, subject, body: content \}\)/)
    expect(draft).toMatch(/if \(!isAllowedDraftUrl\(url\)\) return \{ ok: false \}/)
    expect(draft).not.toMatch(/raw as [^\n]*url/i)
  })
  it('ids from the page are checked before they are used', () => {
    expect(handler('processing:get')).toMatch(/isId\(id\)/)
    expect(handler('audio:check')).toMatch(/isId\(id\)/)
    expect(handler('search:lines')).toMatch(/q\.slice\(0, 200\)/)
  })
})
