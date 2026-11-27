import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../src/main/store'
import { createTaskSuggestions, parseTaskSuggestions, spokenDueDate } from '../src/main/taskSuggestions'
import { createQueue } from '../src/main/notes/queue'
import type { Llm } from '../src/main/notes/enhance'

const profiles: Array<{ dir: string; store: Store }> = []
afterEach(() => {
  for (const { dir, store } of profiles.splice(0)) {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

const meetingAt = new Date(2026, 10, 25, 12).getTime()
function seed() {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-task-review-'))
  const store = openStore(join(dir, 'yogurt.db'))
  profiles.push({ dir, store })
  const meeting = store.createMeeting({ title: 'Figma', startedAt: meetingAt, endedAt: meetingAt + 5000,
    eventId: null, attendees: [], app: null, state: 'done' })
  store.addSegments([
    { meetingId: meeting.id, track: 'them', startMs: 300, endMs: 2000, text: 'Izaque troca o banner até sexta.', speaker: 'Ana' },
    { meetingId: meeting.id, track: 'them', startMs: 2100, endMs: 4000, text: 'Vou enviar as fotos amanhã.', speaker: 'Ana' },
  ])
  return { store, meeting, lines: store.segments(meeting.id) }
}

it('only accepts cited transcript text and keeps ungrounded owner or date out of proposals', () => {
  const { lines } = seed()
  const raw = JSON.stringify([
    { line: lines[0].id, quote: 'troca o banner até sexta', title: 'Trocar o banner', owner: 'Izaque', deadline: 'até sexta' },
    { line: lines[1].id, quote: 'Vou enviar as fotos', title: 'Enviar fotos', owner: 'Ricardo', deadline: 'segunda' },
    { line: lines[1].id, quote: 'aprovar o orçamento', title: 'Aprovar o orçamento' },
  ])
  expect(parseTaskSuggestions(raw, lines, meetingAt)).toMatchObject([
    { title: 'Trocar o banner', owner: 'Izaque', atMs: 300, due: '2026-11-27', excerpt: lines[0].text },
    { title: 'Enviar fotos', owner: '', due: '', atMs: 2100 },
  ])
  expect(spokenDueDate('amanhã', meetingAt)).toBe('2026-11-26')
  expect(spokenDueDate('até quarta', meetingAt)).toBe('')
  expect(spokenDueDate('até 31/02/2027', meetingAt)).toBe('')
  expect(spokenDueDate('até 02/12/2026', meetingAt)).toBe('2026-12-02')
  expect(() => parseTaskSuggestions('{bad json}', lines, meetingAt)).toThrow()
})

it('extracts in the local queue without saving tasks, then saves only the checked edits once', async () => {
  const { store, meeting, lines } = seed()
  const folder = store.createFolder('Morifarma')
  const response = JSON.stringify([
    { line: lines[0].id, quote: lines[0].text, title: 'Trocar o banner', owner: 'Izaque', deadline: 'sexta' },
    { line: lines[1].id, quote: lines[1].text, title: 'Enviar fotos', owner: 'Ana', deadline: 'amanhã' },
  ])
  const llm: Llm = { contextSize: 8192, count: async texts => texts.map(value => value.length / 3), chat: vi.fn(async () => response) }
  const changed = vi.fn()
  const service = createTaskSuggestions({ store, queue: createQueue({ smallMac: false, recording: () => false }),
    model: { llm: async () => llm }, changed })
  expect(service.schedule(meeting.id)).toBe(true)
  expect(service.view(meeting.id).status).toBe('working')
  await vi.waitFor(() => expect(service.view(meeting.id).status).toBe('ready'))
  expect(llm.chat).toHaveBeenCalledOnce()
  expect(store.projectTasks(folder.id)).toEqual([])
  expect(service.schedule(meeting.id)).toBe(false)

  const [first, second] = service.view(meeting.id).items
  const edit = { key: first.key, title: 'Trocar banner da home', owner: first.owner, due: first.due }
  expect(store.approveTaskSuggestions(meeting.id, folder.id, [edit, { ...edit, key: 'unknown' }])).toBe(false)
  expect(store.foldersOf(meeting.id)).toEqual([])
  expect(store.approveTaskSuggestions(meeting.id, folder.id, [edit])).toBe(true)
  expect(store.approveTaskSuggestions(meeting.id, folder.id, [edit])).toBe(false)
  expect(store.projectTasks(folder.id)).toMatchObject([{ title: edit.title, owner: 'Izaque', due: '2026-11-27',
    source: { meetingId: meeting.id, atMs: 300 } }])
  expect(service.view(meeting.id).items).toEqual([second])

  expect(service.schedule(meeting.id, true)).toBe(true)
  await vi.waitFor(() => expect(service.view(meeting.id).status).toBe('ready'))
  expect(service.view(meeting.id).items).toEqual([second])
  store.deleteSegments([lines[1].id])
  expect(store.approveTaskSuggestions(meeting.id, folder.id, [second])).toBe(false)
  expect(store.projectTasks(folder.id)).toHaveLength(1)
})
