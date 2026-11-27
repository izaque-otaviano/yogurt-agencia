import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportBackup, importBackup } from '../src/main/backup'
import { snapshotCapture, snapshotWindows } from '../src/main/snapshotCapture'
import { openStore, type Store } from '../src/main/store'

const profiles: Array<{ dir: string; store: Store }> = []
function profile() {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-snapshots-'))
  const store = openStore(join(dir, 'yogurt.db'))
  profiles.push({ dir, store })
  return { dir, store }
}

afterEach(() => {
  for (const { dir, store } of profiles.splice(0)) {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

function review(store: Store, title = 'Home review') {
  return store.createMeeting({ title, startedAt: 100, endedAt: 4000, eventId: null, attendees: [], app: null, state: 'done' })
}
const photo = Uint8Array.from([255, 216, 255, 217])

it('lists only windows outside Yogurt and saves the chosen window at the recording position', async () => {
  expect(snapshotWindows([
    { id: 'screen:0:0', name: 'Entire screen' }, { id: 'window:8:1', name: 'Yogurt' }, { id: 'window:9:0', name: ' Figma ' },
  ])).toEqual([{ id: 'window:9:0', title: 'Figma' }])
  const { store } = profile()
  const meeting = review(store)
  const session = {}
  const image = vi.fn().mockResolvedValue({ title: 'Figma', jpeg: photo })
  const capture = snapshotCapture({
    store, image, position: id => id === meeting.id ? { session, atMs: 1560 } : undefined, permissionBlocked: () => false,
  })
  expect(await capture(meeting.id, 'screen:0:0')).toEqual({ ok: false, error: 'window' })
  expect(await capture('other', 'window:9:0')).toEqual({ ok: false, error: 'unavailable' })
  expect(image).not.toHaveBeenCalled()
  const result = await capture(meeting.id, 'window:9:0')
  expect(result).toMatchObject({ ok: true, value: { atMs: 1560, windowTitle: 'Figma', meetingId: meeting.id } })
  expect(image).toHaveBeenCalledExactlyOnceWith('window:9:0')
  expect(store.snapshots(meeting.id)).toHaveLength(1)
})

it('drops a capture when recording changes while the image is in flight, without adding a second request', async () => {
  const { store } = profile()
  const meeting = review(store)
  let session = {}
  let resolve!: (image: { title: string; jpeg: Uint8Array }) => void
  const image = vi.fn(() => new Promise<{ title: string; jpeg: Uint8Array }>(done => { resolve = done }))
  const capture = snapshotCapture({ store, image, position: () => ({ session, atMs: 250 }), permissionBlocked: () => false })
  const pending = capture(meeting.id, 'window:2:0')
  expect(await capture(meeting.id, 'window:2:0')).toEqual({ ok: false, error: 'unavailable' })
  session = {}
  resolve({ title: 'Review', jpeg: photo })
  expect(await pending).toEqual({ ok: false, error: 'unavailable' })
  expect(store.snapshots(meeting.id)).toEqual([])
})

it('links only the chosen meeting’s image and keeps the task when the image is removed', () => {
  const { store } = profile()
  const folder = store.createFolder('Client')
  const first = review(store), other = review(store, 'Other')
  store.addToFolder(folder.id, first.id)
  store.addToFolder(folder.id, other.id)
  const shot = store.addSnapshot(first.id, 1200, 'Figma', photo)
  const input = { title: 'Trocar o banner', owner: '', due: '', meetingId: first.id, atMs: null, snapshotId: shot.id }
  expect(store.saveProjectTask(folder.id, { ...input, meetingId: other.id })).toBe(false)
  expect(store.snapshotImage(other.id, shot.id)).toBeUndefined()
  expect(store.saveProjectTask(folder.id, input)).toBe(true)
  expect(store.projectTasks(folder.id)).toMatchObject([{ atMs: 1200, snapshot: shot }])
  expect(store.deleteSnapshot(other.id, shot.id)).toBe(false)
  expect(store.deleteSnapshot(first.id, shot.id)).toBe(true)
  const [task] = store.projectTasks(folder.id)
  expect(task.atMs).toBe(1200)
  expect(task.snapshot).toBeUndefined()
})

it('restores a new screenshot and task link into a profile that already has the meeting', async () => {
  const from = profile(), into = profile()
  const folder = from.store.createFolder('Client')
  const meeting = review(from.store)
  from.store.addToFolder(folder.id, meeting.id)
  const zip = join(from.dir, 'backup.zip')
  const save = () => exportBackup({ db: from.store.db, meetingsDir: join(from.dir, 'meetings'), out: zip, appVersion: '0.3.79' })
  const restore = () => importBackup({ db: into.store.db, meetingsDir: join(into.dir, 'meetings'), zip })
  await save()
  expect(await restore()).toMatchObject({ ok: true, added: 1 })
  const shot = from.store.addSnapshot(meeting.id, 900, 'Browser', photo)
  from.store.saveProjectTask(folder.id, { title: 'Ajustar a vitrine', owner: '', due: '', meetingId: meeting.id, atMs: null, snapshotId: shot.id })
  await save()
  expect(await restore()).toMatchObject({ ok: true, added: 0, snapshotsAdded: 1, tasksAdded: 1 })
  expect(into.store.snapshotImage(meeting.id, shot.id)).toEqual(photo)
  expect(into.store.projectTasks(folder.id)).toMatchObject([{ snapshot: shot, source: { atMs: 900 } }])
  expect(await restore()).toEqual({ ok: true, added: 0, skipped: 1 })
})
