import { app, BrowserWindow, ipcMain, Notification, shell } from 'electron'
import type { AppUpdater } from 'electron-updater'
import { t } from '../shared/i18n'
import { updateLabels } from '../shared/updateLabels'
import type { UpdateStatus } from '../shared/types'
import { autoUpdateOn, loadSettings, updateSettings } from './settings'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
/** how often a running copy asks itself whether today's check is due */
const TICK_MS = 15 * 60 * 1000

/**
 * Each copy fetches latest*.yml about once per UTC day, so the release feed's daily downloads roughly count the copies
 * in use (no telemetry). Due when it never checked, on a later UTC day (once this copy's jitter, under an hour, has
 * passed, so copies don't all ask GitHub at midnight), after more than 24 h, or when the saved time is in the future
 * (the clock went back: that time can't be trusted, and waiting for it could mean weeks without updates).
 */
export function updateCheckDue(o: { now: number; last: number | undefined; jitterMs: number; on: boolean }): boolean {
  if (!o.on) return false
  const last = o.last
  if (typeof last !== 'number' || !Number.isFinite(last) || last > o.now || o.now - last >= DAY_MS) return true
  const today = Math.floor(o.now / DAY_MS) * DAY_MS
  return last < today && o.now >= today + Math.min(Math.max(o.jitterMs, 0), HOUR_MS - 1)
}

/**
 * Installed copies update themselves from GitHub Releases (latest-mac.yml, latest.yml for the Windows installer,
 * latest-linux.yml). Not while developing, testing, or on a separate profile; on Linux only the AppImage can replace itself.
 * Test installers can also move to the next published release from this repository.
 */
export function updatesOn(o: { packaged: boolean; fake: boolean; profile: boolean; feed: boolean; platform?: string; appImage?: boolean; preview?: boolean }): boolean {
  // Goma: a test build updates to a published release too (both come from this repository), so the
  // first release reaches whoever installed a test build
  return o.packaged && !o.fake && !o.profile && o.feed && (o.platform !== 'linux' || !!o.appImage)
}

/** preview.yml marks a build made by hand (not for a release) in the packaged package.json */
export const isPreviewBuild = (packageJson: string): boolean => {
  try { return JSON.parse(packageJson).yogurtPreview === true } catch { return false }
}

/** Goma's releases: the Mac checks these itself (no Developer ID, so it can't install an update on its own) */
export const RELEASES_API = 'https://api.github.com/repos/izaque-otaviano/yogurt-agencia/releases/latest'

/** a > b for versions like 0.4.0 or v0.4.1 (pre-release tags never count as newer) */
export function newerVersion(a: string, b: string): boolean {
  const parse = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim())?.slice(1).map(Number)
  const x = parse(a), y = parse(b)
  if (!x || !y) return false
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

/** The newest release, when it is newer than this copy: its version and the page to download it from */
export async function latestRelease(current: string, fetcher: typeof fetch = fetch): Promise<{ version: string; url: string } | null> {
  const res = await fetcher(RELEASES_API, { headers: { accept: 'application/vnd.github+json' } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`releases: ${res.status}`)
  const r = await res.json() as { tag_name?: string; html_url?: string; draft?: boolean; prerelease?: boolean; assets?: Array<{ name: string; browser_download_url: string }> }
  if (!r.tag_name || r.draft || r.prerelease || !newerVersion(r.tag_name, current)) return null
  const dmg = r.assets?.find(a => /mac.*\.dmg$/i.test(a.name))
  return { version: r.tag_name.replace(/^v/, ''), url: dmg?.browser_download_url ?? r.html_url ?? 'https://github.com/izaque-otaviano/yogurt-agencia/releases/latest' }
}

let updater: AppUpdater | undefined
let installOnQuit = false

/** After quit, installs a downloaded version and reopens if that was requested via Settings. */
export function finishQuit(): void {
  if (installOnQuit && updater) updater.quitAndInstall(true, true)
  else app.quit()
}

/**
 * Settings → Updates: the version, a manual check, the automatic updates switch and Restart Goma once a version is ready.
 * available: false in a build that never updates (see updatesOn); Settings then shows only the version.
 * Checks and downloads may run while recording, but restarting must wait.
 */
export async function hookUpdates(d: { file: string; available: boolean; /** a Mac: check the releases and offer the download (no self-install) */ manual?: boolean; recording(): boolean; /** started by an AI app and not opened yet: no notification (#147) */ quiet?(): boolean; /** fake mode: a version already downloaded */ fake?: { version: string; restarted(): void }; /** tests */ now?(): number; jitterMs?: number }): Promise<void> {
  const now = d.now ?? Date.now
  const jitterMs = d.jitterMs ?? Math.floor(Math.random() * HOUR_MS)
  let runningVersion = app.getVersion()
  let state: UpdateStatus['state'] = 'idle'
  let next: string | undefined, dismissedVersion: string | undefined
  let progress: number | undefined
  const status = (): UpdateStatus => {
    const on = autoUpdateOn(loadSettings(d.file))
    return { version: runningVersion, available: d.available || !!d.fake, on, state, next, dismissed: !!next && next === dismissedVersion, ...(progress === undefined ? {} : { progress }) }
  }
  const publishStatus = () => {
    const snapshot = status()
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('updates:status', snapshot)
  }
  const set = (s: UpdateStatus['state'], version?: string) => {
    state = s
    next = version
    progress = undefined
    publishStatus()
  }

  ipcMain.handle('updates:status', status)
  ipcMain.handle('updates:set', (_e, on: unknown) => {
    if (typeof on !== 'boolean') return status()
    updateSettings(d.file, { autoUpdate: on ? undefined : false })
    // off means off: a version that already downloaded doesn't install on quit either (Restart Goma still can)
    if (updater) updater.autoInstallOnAppQuit = on
    if (on) check()
    return status()
  })
  ipcMain.handle('updates:check', () => { check() })
  let downloadUrl: string | undefined
  ipcMain.handle('updates:download', () => { if (state === 'download' && downloadUrl) void shell.openExternal(downloadUrl) })
  ipcMain.handle('updates:later', () => {
    if (state !== 'ready' || !next) return
    dismissedVersion = next
    set(state, next)
  })
  ipcMain.handle('updates:restart', () => {
    if (state !== 'ready' || d.recording()) return false
    // fake mode: as if Goma came back on the new version
    if (d.fake) {
      d.fake.restarted()
      runningVersion = d.fake.version
      set('latest')
      return true
    }
    installOnQuit = true
    app.quit()
    return true
  })
  // right away: at start (when due), Check for updates, and turning updates back on
  const check = () => {
    if (!d.available || d.fake || state === 'checking' || state === 'downloading' || state === 'ready') return
    if (d.manual) { void manualCheck(); return }
    if (updater) updater.checkForUpdates().catch(() => {})
  }
  let announced: string | undefined
  async function manualCheck() {
    set('checking')
    try {
      const found = await latestRelease(runningVersion)
      checked()
      if (!found) { set('latest'); return }
      downloadUrl = found.url
      set('download', found.version)
      if (announced === found.version || !Notification.isSupported() || d.quiet?.()) return
      announced = found.version
      const words = updateLabels(found.version)
      const n = new Notification({ title: words.available, body: words.click })
      n.on('click', () => { void shell.openExternal(found.url) })
      n.show()
    } catch (err) {
      console.warn('checking for a new version failed', err instanceof Error ? err.message : err)
      set('error')
    }
  }
  const checkIfDue = () => {
    const s = loadSettings(d.file)
    if (state !== 'checking' && updateCheckDue({ now: now(), last: s.lastUpdateCheck, jitterMs, on: autoUpdateOn(s) })) check()
  }
  // any feed that arrived counts as the day's check, a click on Check for updates too; a failed one is tried again next tick
  const checked = () => updateSettings(d.file, { lastUpdateCheck: now() })
  if (d.fake) { set('ready', d.fake.version); return }
  if (!d.available) return
  if (d.manual) {
    setTimeout(checkIfDue, 30_000)
    setInterval(checkIfDue, TICK_MS)
    return
  }

  // loaded here: it reads Electron's app as it loads, which tests don't have
  updater = (await import('electron-updater')).default.autoUpdater
  updater.autoDownload = true
  updater.autoInstallOnAppQuit = autoUpdateOn(loadSettings(d.file))
  updater.logger = null
  updater.on('checking-for-update', () => set('checking'))
  updater.on('update-not-available', () => { checked(); set('latest') })
  updater.on('update-available', (info) => { checked(); set('downloading', info.version) })
  updater.on('download-progress', ({ percent }) => {
    if (state !== 'downloading' || !Number.isFinite(percent)) return
    const value = Math.min(100, Math.max(0, Math.floor(percent)))
    if (value === progress) return
    progress = value
    publishStatus()
  })
  updater.on('update-downloaded', (info) => {
    set('ready', info.version)
    if (!Notification.isSupported() || d.quiet?.()) return
    const body = updater?.autoInstallOnAppQuit ? t('It installs the next time you quit Goma.') : t('Restart Goma')
    new Notification({ title: t('Goma {version} is ready', { version: info.version }), body }).show()
  })
  updater.on('error', (err) => {
    console.warn('checking for a new version failed', err.message)
    set('error')
  })
  setTimeout(checkIfDue, 30_000)
  setInterval(checkIfDue, TICK_MS)
}
