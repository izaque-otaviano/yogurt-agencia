import { desktopCapturer, ipcMain, nativeImage, systemPreferences, type BrowserWindow } from 'electron'
import { isId } from './ipcArgs'
import type { Store } from './store'
import { snapshotPosition } from './capture'
import { isFake } from './paths'
import { snapshotCapture, snapshotWindows } from './snapshotCapture'
import type { SnapshotResult, SnapshotWindow } from '../shared/snapshots'

export function hookSnapshots(d: { store: Store; window: () => BrowserWindow | null | undefined; changed: () => void }) {
  const fake = isFake()
  const supported = process.platform === 'darwin' || fake
  const canShow = (event: Electron.IpcMainInvokeEvent) => event.sender === d.window()?.webContents
  const blocked = () => {
    if (!supported || fake) return false
    const value = systemPreferences.getMediaAccessStatus('screen')
    return value === 'denied' || value === 'restricted'
  }
  const capture = snapshotCapture({
    store: d.store, position: snapshotPosition, permissionBlocked: blocked,
    async image(sourceId) {
      if (fake) return { title: 'Design review', jpeg: nativeImage.createFromBitmap(Buffer.from([0, 86, 255, 255]), { width: 1, height: 1 }).toJPEG(85) }
      const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1600, height: 1000 } })
      const source = sources.find(item => item.id === sourceId)
      if (source && !source.thumbnail.isEmpty()) return { title: source.name, jpeg: source.thumbnail.toJPEG(88) }
    },
  })
  ipcMain.handle('snapshots:windows', async (event, id: unknown): Promise<SnapshotResult<SnapshotWindow[]>> => {
    if (!canShow(event) || !supported || !isId(id) || !snapshotPosition(id)) return { ok: false, error: 'unavailable' }
    if (blocked()) return { ok: false, error: 'permission' }
    if (fake) return { ok: true, value: [{ id: 'window:1:0', title: 'Design review' }] }
    try {
      const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
      return blocked() ? { ok: false, error: 'permission' } : { ok: true, value: snapshotWindows(sources) }
    } catch (error) {
      console.error('Listing capture windows failed', error)
      return { ok: false, error: blocked() ? 'permission' : 'failed' }
    }
  })
  ipcMain.handle('snapshots:capture', async (event, id: unknown, source: unknown) => {
    if (!canShow(event) || !supported || !isId(id) || typeof source !== 'string' || source.length > 64) return { ok: false, error: 'unavailable' }
    const result = await capture(id, source)
    if (result.ok) d.changed()
    return result
  })
  ipcMain.handle('snapshots:list', (event, id: unknown) => canShow(event) && isId(id) ? d.store.snapshots(id) : [])
  ipcMain.handle('snapshots:image', (event, id: unknown, snapshot: unknown) => {
    if (!canShow(event) || !isId(id) || !isId(snapshot)) return null
    const image = d.store.snapshotImage(id, snapshot)
    return image ? 'data:image/jpeg;base64,' + Buffer.from(image).toString('base64') : null
  })
  ipcMain.handle('snapshots:delete', (event, id: unknown, snapshot: unknown) => {
    const deleted = canShow(event) && isId(id) && isId(snapshot) && d.store.deleteSnapshot(id, snapshot)
    if (deleted) d.changed()
    return deleted
  })
}
