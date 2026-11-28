import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ app: {}, BrowserWindow: {}, ipcMain: {}, Notification: {}, shell: {} }))
const { latestRelease, newerVersion, RELEASES_API } = await import('../src/main/updates')

describe("Yogurt Agência's Mac update check", () => {
  it('compares versions number by number', () => {
    expect(newerVersion('0.4.0', '0.3.79')).toBe(true)
    expect(newerVersion('v0.10.0', '0.9.9')).toBe(true)
    expect(newerVersion('0.4.0', '0.4.0')).toBe(false)
    expect(newerVersion('0.3.80', '0.4.0')).toBe(false)
    expect(newerVersion('0.5.0-beta', '0.4.0')).toBe(false)
  })
  it("reads only this project's releases and offers the Mac disk image", async () => {
    expect(RELEASES_API).toBe('https://api.github.com/repos/izaque-otaviano/yogurt-agencia/releases/latest')
    const fetcher = (async () => Response.json({ tag_name: 'v0.4.0', html_url: 'https://github.com/x/releases/tag/v0.4.0',
      assets: [{ name: 'Yogurt-Agencia-windows-x64.exe', browser_download_url: 'w' }, { name: 'Yogurt-Agencia-mac-arm64.dmg', browser_download_url: 'm' }] })) as unknown as typeof fetch
    expect(await latestRelease('0.3.79', fetcher)).toEqual({ version: '0.4.0', url: 'm' })
    expect(await latestRelease('0.4.0', fetcher)).toBeNull()
  })
  it('ignores drafts and pre-releases', async () => {
    const fetcher = (async () => Response.json({ tag_name: 'v9.0.0', prerelease: true })) as unknown as typeof fetch
    expect(await latestRelease('0.4.0', fetcher)).toBeNull()
  })
  it('treats the absence of a first release as up to date', async () => {
    const fetcher = async () => new Response(null, { status: 404 })
    expect(await latestRelease('0.3.79', fetcher)).toBeNull()
  })
})
