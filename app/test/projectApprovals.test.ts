import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportBackup, importBackup } from '../src/main/backup'
import { openStore, type Store } from '../src/main/store'
import { approvalText, type ApprovalInput } from '../src/shared/projectApprovals'

const profiles: Array<{ dir: string; store: Store }> = []
function profile() {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-approvals-'))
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
const newMeeting = (store: Store, title: string, startedAt = 1000) => store.createMeeting({
  title, startedAt, endedAt: startedAt + 100, eventId: null, attendees: [], app: null, state: 'done',
})
const approval: ApprovalInput = { title: 'Home', version: 'V1', approvedBy: 'Ana', atMs: null, snapshotId: null, supersedesId: null }

it('records a replacement as a new entry and prevents a stale or cross-project replacement', () => {
  const { store } = profile()
  const folder = store.createFolder('Padaria Aurora'), other = store.createFolder('Outro')
  const m = newMeeting(store, 'Revisão')
  const newer = newMeeting(store, 'Revisão final', 2000)
  expect(store.recordProjectApproval('first', folder.id, m.id, approval)).toBe(true)
  expect(store.recordProjectApproval('first', folder.id, m.id, approval)).toBe(true)
  const revised = { ...approval, version: 'V2', approvedBy: 'Beatriz', supersedesId: 'first' }
  expect(store.recordProjectApproval('cross', other.id, newer.id, revised)).toBe(false)
  expect(store.recordProjectApproval('different', folder.id, newer.id, { ...revised, title: 'Checkout' })).toBe(false)
  expect(store.recordProjectApproval('second', folder.id, newer.id, revised)).toBe(true)
  expect(store.recordProjectApproval('duplicate-branch', folder.id, newer.id, { ...revised, version: 'V3' })).toBe(false)
  expect(store.projectApprovals(folder.id)).toMatchObject([
    { id: 'second', title: 'Home', version: 'V2', approvedBy: 'Beatriz', previousVersion: 'V1', replaced: false, source: { meetingId: newer.id } },
    { id: 'first', version: 'V1', approvedBy: 'Ana', replaced: true, source: { meetingId: m.id } },
  ])
  expect(store.foldersOf(newer.id).map(item => item.id)).toEqual([folder.id])
  expect(store.projectApprovals(other.id)).toEqual([])
})

it('links only evidence from that meeting and retains the record when the meeting or capture is deleted', () => {
  const { store } = profile()
  const folder = store.createFolder('Loja')
  const m = newMeeting(store, 'Revisão de layout')
  const other = newMeeting(store, 'Outro')
  store.addSegments([{ meetingId: m.id, track: 'me', startMs: 50, endMs: 75, speaker: null, text: 'Aprovado.' }])
  const shot = store.addSnapshot(m.id, 70, 'Figma', Uint8Array.of(1, 2))
  expect(store.recordProjectApproval('wrong-shot', folder.id, other.id, { ...approval, snapshotId: shot.id })).toBe(false)
  expect(store.recordProjectApproval('wrong-excerpt', folder.id, m.id, { ...approval, atMs: 90 })).toBe(false)
  expect(store.recordProjectApproval('ok', folder.id, m.id, { ...approval, atMs: 50, snapshotId: shot.id })).toBe(true)
  expect(store.projectApprovals(folder.id)).toMatchObject([{ source: { atMs: 50 }, snapshot: shot }])
  store.deleteSnapshot(m.id, shot.id)
  expect(store.projectApprovals(folder.id)[0]).toMatchObject({ snapshotId: null, atMs: 50 })
  store.deleteMeeting(m.id)
  const remaining = store.projectApprovals(folder.id)[0]
  expect(remaining).toMatchObject({ meetingTitle: 'Revisão de layout', meetingAt: m.startedAt, version: 'V1', approvedBy: 'Ana' })
  expect(remaining.source).toBeUndefined()
  expect(approvalText({ ...approval, approvedBy: ' ' })).toBeUndefined()
})

it('restores an entire approval chain and adds another version for an existing project', async () => {
  const from = profile(), into = profile()
  const folder = from.store.createFolder('Padaria Aurora')
  const m = newMeeting(from.store, 'Revisão')
  const shot = from.store.addSnapshot(m.id, 70, 'Figma', Uint8Array.of(1, 2))
  from.store.recordProjectApproval('first', folder.id, m.id, { ...approval, snapshotId: shot.id })
  from.store.recordProjectApproval('second', folder.id, m.id, { ...approval, version: 'V2', supersedesId: 'first' })
  const zip = join(from.dir, 'backup.zip')
  const save = () => exportBackup({ db: from.store.db, meetingsDir: join(from.dir, 'meetings'), out: zip, appVersion: '0.3.79' })
  const restore = () => importBackup({ db: into.store.db, meetingsDir: join(into.dir, 'meetings'), zip })
  await save()
  expect(await restore()).toMatchObject({ ok: true, added: 1, approvalsAdded: 2 })
  expect(into.store.projectApprovals(folder.id)).toMatchObject([
    { id: 'second', previousVersion: 'V1', replaced: false }, { id: 'first', replaced: true, snapshot: shot },
  ])
  from.store.recordProjectApproval('third', folder.id, m.id, { ...approval, version: 'V3', supersedesId: 'second' })
  await save()
  expect(await restore()).toMatchObject({ ok: true, added: 0, approvalsAdded: 1 })
  expect(into.store.projectApprovals(folder.id).filter(item => !item.replaced).map(item => item.version)).toEqual(['V3'])
  expect(await restore()).toEqual({ ok: true, added: 0, skipped: 1 })
})
