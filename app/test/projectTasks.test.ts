import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportBackup, importBackup } from '../src/main/backup'
import { openStore, type Store } from '../src/main/store'

const tmpDirs: string[] = []
const open: Store[] = []
function profile() {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-project-'))
  tmpDirs.push(dir)
  const path = join(dir, 'yogurt.db')
  const store = openStore(path)
  open.push(store)
  return { dir, path, store }
}
afterEach(() => {
  open.splice(0).forEach(store => store.close())
  tmpDirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true }))
})

function makeMeeting(store: Store, folder: string, title: string, startedAt: number) {
  const meeting = store.createMeeting({ title, startedAt, endedAt: startedAt + 1, eventId: null, attendees: [], app: null, state: 'done' })
  store.addToFolder(folder, meeting.id)
  return meeting.id
}

it('keeps task sources within their project and preserves the linked time and status after restart', () => {
  const { path, store } = profile()
  const design = store.createFolder('Design'), sales = store.createFolder('Sales')
  const meetingId = makeMeeting(store, design.id, 'Layout review', 10_000)
  store.addSegments([{ meetingId, track: 'me', startMs: 1200, endMs: 2500, speaker: null, text: 'Trocar o banner na sexta.' }])
  const input = { meetingId, atMs: 1200, title: 'Trocar o banner', owner: 'Ana', due: '2026-12-04' }
  expect(store.saveProjectTask(sales.id, input)).toBe(false)
  expect(store.saveProjectTask(design.id, { ...input, atMs: 1900 })).toBe(false)
  expect(store.saveProjectTask(design.id, input)).toBe(true)
  const [task] = store.projectTasks(design.id)
  expect(store.setProjectTaskStatus(sales.id, task.id, 'done')).toBe(false)
  expect(store.setProjectTaskStatus(design.id, task.id, 'waiting')).toBe(true)
  expect(store.saveProjectTask(design.id, { ...input, title: 'Trocar o banner da home' }, task.id)).toBe(true)
  const reopened = openStore(path)
  open.push(reopened)
  expect(reopened.projectTasks(design.id)).toMatchObject([{
    title: 'Trocar o banner da home', owner: 'Ana', due: '2026-12-04', status: 'waiting',
    source: { meetingId, atMs: 1200, title: 'Layout review' },
  }])
  expect(reopened.projectTasks(sales.id)).toEqual([])
  reopened.deleteFolder(design.id)
  expect(reopened.projectTasks(design.id)).toEqual([])
  expect(reopened.meeting(meetingId)).toBeDefined()
})

it('builds the brief from explicit approvals in earlier project meetings and open tasks only', () => {
  const { store } = profile()
  const folder = store.createFolder('Client'), other = store.createFolder('Other')
  const past = makeMeeting(store, folder.id, 'Previous review', 1000)
  const future = makeMeeting(store, folder.id, 'Future review', 3000)
  const unrelated = makeMeeting(store, other.id, 'Other project', 1000)
  store.setNotes(past, { enhanced: '## Aprovações\n- **Home aprovada**\n\n## Ajustes de layout\n- Trocar o banner' })
  store.setNotes(future, { enhanced: '## Aprovações\n- Future approval' })
  store.setNotes(unrelated, { enhanced: '## Approvals\n- Unrelated approval' })
  const task = { title: 'Enviar fotos', owner: '', due: '', meetingId: past, atMs: null }
  store.saveProjectTask(folder.id, { ...task, title: 'Concluída' })
  store.setProjectTaskStatus(folder.id, store.projectTasks(folder.id)[0].id, 'done')
  store.saveProjectTask(folder.id, task)
  const brief = store.meetingBrief(folder.id, 2000)
  expect(brief.tasks).toMatchObject([{ title: 'Enviar fotos', status: 'open' }])
  expect(brief.recent).toMatchObject([{ source: { meetingId: past }, approvals: ['Home aprovada'] }])
})

it('round-trips tasks in a backup and adds missing tasks without replacing existing ones', async () => {
  const from = profile(), into = profile()
  const folder = from.store.createFolder('Site')
  const meetingId = makeMeeting(from.store, folder.id, 'Review', 100)
  from.store.saveProjectTask(folder.id, { title: 'Revisar a home', owner: '', due: '', meetingId, atMs: null })
  const zip = join(from.dir, 'backup.zip')
  const save = () => exportBackup({ db: from.store.db, meetingsDir: join(from.dir, 'meetings'), out: zip, appVersion: '0.3.79' })
  const restore = () => importBackup({ db: into.store.db, meetingsDir: join(into.dir, 'meetings'), zip })
  await save()
  expect(await restore()).toMatchObject({ ok: true, added: 1, tasksAdded: 1 })
  const [first] = into.store.projectTasks(folder.id)
  expect(first.source?.meetingId).toBe(meetingId)
  into.store.setProjectTaskStatus(folder.id, first.id, 'done')
  from.store.saveProjectTask(folder.id, { title: 'Enviar o link', owner: '', due: '', meetingId: null, atMs: null })
  await save()
  expect(await restore()).toMatchObject({ ok: true, added: 0, tasksAdded: 1 })
  expect(into.store.projectTasks(folder.id)).toMatchObject([
    { title: 'Enviar o link', status: 'open' }, { title: 'Revisar a home', status: 'done' },
  ])
  expect(await restore()).toEqual({ ok: true, added: 0, skipped: 1 })
})

it('lists tasks across projects with their current project names and evidence, using the same status as the folder view', () => {
  const { store } = profile()
  const client = store.createFolder('Cliente'), other = store.createFolder('Loja')
  const meetingId = makeMeeting(store, client.id, 'Revisão da home', 1000)
  const snapshot = store.addSnapshot(meetingId, 35, 'Figma', Uint8Array.of(1, 2))
  store.saveProjectTask(client.id, { title: 'Ajustar banner', owner: '', due: '2026-11-27', meetingId, atMs: null, snapshotId: snapshot.id })
  store.saveProjectTask(other.id, { title: 'Enviar fotos', owner: '', due: '', meetingId: null, atMs: null })
  store.renameFolder(client.id, 'Padaria Aurora')
  const all = store.projectTasks()
  expect(all).toMatchObject([
    { folderId: client.id, folderName: 'Padaria Aurora', source: { meetingId, atMs: 35 }, snapshot },
    { folderId: other.id, folderName: 'Loja', title: 'Enviar fotos' },
  ])
  expect(store.setProjectTaskStatus(client.id, all[0].id, 'done')).toBe(true)
  expect(store.projectTasks(client.id)).toMatchObject([{ status: 'done' }])
  expect(store.projectTasks().find(task => task.id === all[0].id)?.status).toBe('done')
})
