import { afterEach, describe, expect, it } from 'vitest'
import { stamp, toJsonFile, toTextFile, isExportFormat, type MeetingExport } from '../src/shared/exportMeeting'
import { fileNameFor } from '../src/shared/exportNotes'
import { language, setLanguage } from '../src/shared/i18n'
import type { Meeting, Segment } from '../src/shared/types'
import type { ProjectTaskInFolder } from '../src/shared/projectTasks'

const was = language()
afterEach(() => setLanguage(was))

const meeting: Meeting = {
  id: 'm1', title: 'Kickoff  Acme', startedAt: Date.UTC(2026, 10, 3, 14, 0), endedAt: Date.UTC(2026, 10, 3, 15, 2, 5), eventId: 'ev1', eventTitle: 'Kickoff',
  app: 'Google Meet', attendees: [{ name: 'Maya Lin', email: 'maya@acme.io' }, { name: 'Rui', email: null }], state: 'done', language: 'portuguese', titleSource: 'user',
}
const line = (id: number, track: 'me' | 'them', startMs: number, text: string, speaker: string | null = null): Segment =>
  ({ id, meetingId: 'm1', track, startMs, endMs: startMs + 900, text, speaker })
const task: ProjectTaskInFolder = { id: 't1', title: 'Send the brief', owner: 'Maya', due: '2026-11-10', meetingId: 'm1', atMs: 3_725_000, status: 'open', folderId: 'f1', folderName: 'Acme' }
const x: MeetingExport = {
  meeting, folders: [{ id: 'f1', name: 'Acme' }], mine: '- <mine>check budget</mine>', enhanced: '## Decisions\n- **Maya:** ships Tuesday', edited: true,
  // out of order on purpose: both files go by time
  segments: [line(2, 'them', 3_725_000, 'Ok, Tuesday.', 'Maya Lin'), line(1, 'me', 1000, ' Hello all ')], tasks: [task],
}

describe('stamp', () => {
  it('is always [hh:mm:ss]', () => {
    expect(stamp(0)).toBe('[00:00:00]')
    expect(stamp(3_725_999)).toBe('[01:02:05]')
    expect(stamp(-5)).toBe('[00:00:00]')
  })
})

describe('toTextFile', () => {
  it('has the title, date, people, folders, summary, my notes, transcript and tasks, in pt-BR', () => {
    setLanguage('pt-BR')
    const out = toTextFile(x)
    expect(out.startsWith('Kickoff Acme\n============\nData: ')).toBe(true)
    expect(out).toContain('Duração: 01:02:05')
    expect(out).toContain('Participantes: Maya Lin <maya@acme.io>, Rui')
    expect(out).toContain('Pastas: Acme')
    expect(out).toContain('Resumo\n------\nDecisions\n• Maya: ships Tuesday')
    expect(out).toContain('Minhas notas\n------------\n• check budget')
    expect(out).toContain('Transcrição\n-----------\n[00:00:01] Você: Hello all\n[01:02:05] Maya Lin: Ok, Tuesday.')
    expect(out).toContain('Tarefas\n-------\n[ ] Send the brief (responsável: Maya; prazo: 2026-11-10)')
    expect(out).not.toMatch(/<\/?mine>|\*\*/)
    expect(out.endsWith('\n')).toBe(true)
  })
  it('says when a part is empty, and leaves tasks out when there are none', () => {
    setLanguage('en')
    const out = toTextFile({ ...x, enhanced: null, mine: '', segments: [], tasks: [], folders: [], meeting: { ...meeting, attendees: [] } })
    expect(out).toContain('Summary\n-------\n(none)')
    expect(out).toContain('My notes\n--------\n(none)')
    expect(out).toContain('Transcript\n----------\n(none)')
    expect(out).not.toMatch(/Tasks|Attendees|Folders/)
  })
})

describe('toJsonFile', () => {
  it('is structured meeting data with the transcript line by line, and nothing else', () => {
    setLanguage('en')
    const j = JSON.parse(toJsonFile(x, Date.UTC(2026, 10, 4)))
    expect(Object.keys(j)).toEqual(['format', 'version', 'exportedAt', 'meeting', 'attendees', 'folders', 'summary', 'myNotes', 'transcript', 'tasks'])
    expect(j.meeting).toEqual({ id: 'm1', title: 'Kickoff  Acme', startedAt: '2026-11-03T14:00:00.000Z', endedAt: '2026-11-03T15:02:05.000Z',
      startedAtMs: meeting.startedAt, endedAtMs: meeting.endedAt, durationMs: 3_725_000, app: 'Google Meet', language: 'portuguese', calendarEvent: { id: 'ev1', title: 'Kickoff' } })
    expect(j.attendees).toEqual([{ name: 'Maya Lin', email: 'maya@acme.io' }, { name: 'Rui', email: null }])
    expect(j.folders).toEqual([{ id: 'f1', name: 'Acme' }])
    expect(j.summary).toEqual({ markdown: '## Decisions\n- **Maya:** ships Tuesday', text: 'Decisions\n• Maya: ships Tuesday', edited: true })
    expect(j.myNotes).toEqual({ markdown: '- check budget', text: '• check budget' })
    expect(j.transcript).toEqual([
      { startMs: 1000, endMs: 1900, speaker: 'You', track: 'me', text: 'Hello all' },
      { startMs: 3_725_000, endMs: 3_725_900, speaker: 'Maya Lin', track: 'them', text: 'Ok, Tuesday.' },
    ])
    expect(j.tasks).toEqual([{ id: 't1', title: 'Send the brief', owner: 'Maya', due: '2026-11-10', status: 'open', folder: 'Acme', atMs: 3_725_000 }])
    expect(JSON.stringify(j)).not.toMatch(/apiKey|api_key|settings|token/i)
  })
  it('has a null summary before one is written', () => {
    expect(JSON.parse(toJsonFile({ ...x, enhanced: null })).summary).toBeNull()
  })
})

describe('export formats', () => {
  it('names the file by format and accepts only known formats', () => {
    expect(fileNameFor('Kickoff', meeting.startedAt, 'txt')).toMatch(/^Kickoff 2026-11-0\d\.txt$/)
    expect(fileNameFor('Kickoff', meeting.startedAt, 'json')).toMatch(/\.json$/)
    expect(fileNameFor('Kickoff', meeting.startedAt)).toMatch(/\.md$/)
    expect(['md', 'txt', 'json', 'pdf', undefined].map(isExportFormat)).toEqual([true, true, true, false, false])
  })
})
