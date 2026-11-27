export type Snapshot = {
  id: string
  meetingId: string
  atMs: number
  windowTitle: string
}

export type SnapshotWindow = { id: string; title: string }
export type SnapshotError = 'permission' | 'unavailable' | 'window' | 'failed'
export type SnapshotResult<T> = { ok: true; value: T } | { ok: false; error: SnapshotError }
