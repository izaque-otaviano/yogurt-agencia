import type { Snapshot, SnapshotResult, SnapshotWindow } from '../shared/snapshots'
import type { Store } from './store'

type Position = { session: object; atMs: number }
type CaptureDeps = {
  store: Pick<Store, 'addSnapshot'>
  position: (meetingId: string) => Position | undefined
  image: (sourceId: string) => Promise<{ title: string; jpeg: Uint8Array } | undefined>
  permissionBlocked: () => boolean
}

export const eligibleWindow = (id: string) => /^window:\d+:0$/.test(id)

export function snapshotWindows(sources: Array<{ id: string; name: string }>): SnapshotWindow[] {
  return sources.filter(source => eligibleWindow(source.id)).map(source => ({ id: source.id, title: source.name.trim().slice(0, 200) }))
}

export function snapshotCapture(d: CaptureDeps) {
  let capturing = false
  return async (meetingId: string, sourceId: string): Promise<SnapshotResult<Snapshot>> => {
    if (!eligibleWindow(sourceId)) return { ok: false, error: 'window' }
    const position = d.position(meetingId)
    if (!position || capturing) return { ok: false, error: 'unavailable' }
    if (d.permissionBlocked()) return { ok: false, error: 'permission' }
    capturing = true
    try {
      const image = await d.image(sourceId)
      if (d.position(meetingId)?.session !== position.session) return { ok: false, error: 'unavailable' }
      if (d.permissionBlocked()) return { ok: false, error: 'permission' }
      if (!image) return { ok: false, error: 'window' }
      if (!image.jpeg.length || image.jpeg.length > 3_000_000) return { ok: false, error: 'failed' }
      return { ok: true, value: d.store.addSnapshot(meetingId, position.atMs, image.title.trim().slice(0, 200), image.jpeg) }
    } catch (error) {
      console.error('Capturing meeting window failed', error)
      return { ok: false, error: d.permissionBlocked() ? 'permission' : 'failed' }
    } finally {
      capturing = false
    }
  }
}
