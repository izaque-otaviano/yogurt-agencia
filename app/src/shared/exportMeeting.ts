/**
 * A whole meeting out of Yogurt as plain text or JSON: its details, people, folders, summary, the person's own notes,
 * the transcript and the tasks taken from it. Built only from the meeting's own rows: never a setting or a key.
 * The Markdown file (exportNotes.ts) stays the way to export one side of the notes as shown.
 */
import { language } from './i18n'
import { toPlainText, whoSaid } from './exportNotes'
import { turns } from './transcript'
import type { Meeting, Segment } from './types'
import type { ProjectTaskInFolder } from './projectTasks'

export type ExportFormat = 'md' | 'txt' | 'json'
export const isExportFormat = (v: unknown): v is ExportFormat => v === 'md' || v === 'txt' || v === 'json'

export type MeetingExport = {
  meeting: Meeting
  folders: Array<{ id: string; name: string }>
  mine: string
  enhanced: string | null
  /** the summary has the person's own changes */
  edited: boolean
  /** shown lines only: echoes hidden from the transcript stay out */
  segments: Segment[]
  tasks: ProjectTaskInFolder[]
}

const labels = {
  en: { date: 'Date', duration: 'Duration', attendees: 'Attendees', folders: 'Folders', summary: 'Summary', mine: 'My notes', transcript: 'Transcript', tasks: 'Tasks', owner: 'owner', due: 'due', done: 'done', none: '(none)' },
  'pt-BR': { date: 'Data', duration: 'Duração', attendees: 'Participantes', folders: 'Pastas', summary: 'Resumo', mine: 'Minhas notas', transcript: 'Transcrição', tasks: 'Tarefas', owner: 'responsável', due: 'prazo', done: 'concluída', none: '(nada)' },
}
const label = () => labels[language() === 'pt-BR' ? 'pt-BR' : 'en']

/** [hh:mm:ss] from the start of the recording, always with hours so the lines line up */
export function stamp(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  return `[${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}]`
}

const durationOf = (m: Meeting) => m.durationMs ?? (m.endedAt != null ? Math.max(0, m.endedAt - m.startedAt) : null)
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
/** the person's words in a summary are marked <mine>; outside the editor they are just words */
const unmarked = (md: string) => md.replace(/<\/?mine>/g, '').trim()

/** Plain text: a heading per part, underlined, so it reads the same in any editor or e-mail */
export function toTextFile(x: MeetingExport): string {
  const l = label(), m = x.meeting
  const section = (name: string, body: string) => `${name}\n${'-'.repeat(name.length)}\n${body.trim() || l.none}`
  const title = oneLine(m.title)
  const head = [title, '='.repeat(Math.max(3, Array.from(title).length)),
    `${l.date}: ${new Date(m.startedAt).toLocaleString(language(), { dateStyle: 'long', timeStyle: 'short' })}`]
  const duration = durationOf(m)
  if (duration) head.push(`${l.duration}: ${stamp(duration).slice(1, -1)}`)
  const people = m.attendees.map((a) => [oneLine(a.name), a.email ? `<${a.email}>` : ''].filter(Boolean).join(' ')).filter(Boolean)
  if (people.length) head.push(`${l.attendees}: ${people.join(', ')}`)
  if (x.folders.length) head.push(`${l.folders}: ${x.folders.map((f) => oneLine(f.name)).join(', ')}`)
  const out = [head.join('\n')]
  out.push(section(l.summary, x.enhanced ? toPlainText(unmarked(x.enhanced)) : ''))
  out.push(section(l.mine, toPlainText(unmarked(x.mine))))
  const lines = turns([...x.segments].sort((a, b) => a.startMs - b.startMs))
    .map((turn) => `${stamp(turn[0].startMs)} ${whoSaid(turn[0])}: ${oneLine(turn.map((s) => s.text).join(' '))}`)
  out.push(section(l.transcript, lines.join('\n')))
  if (x.tasks.length) {
    out.push(section(l.tasks, x.tasks.map((task) => {
      const extra = [task.owner.trim() && `${l.owner}: ${oneLine(task.owner)}`, task.due && `${l.due}: ${task.due}`, task.status === 'done' && l.done].filter(Boolean)
      return `${task.status === 'done' ? '[x]' : '[ ]'} ${oneLine(task.title)}${extra.length ? ` (${extra.join('; ')})` : ''}`
    }).join('\n')))
  }
  return out.join('\n\n') + '\n'
}

/** JSON for other tools: times in ms and ISO, the transcript line by line as saved, Markdown kept as Markdown */
export function toJsonFile(x: MeetingExport, now = Date.now()): string {
  const m = x.meeting, iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString())
  return JSON.stringify({
    format: 'yogurt-meeting', version: 1, exportedAt: iso(now),
    meeting: {
      id: m.id, title: m.title, startedAt: iso(m.startedAt), endedAt: iso(m.endedAt), startedAtMs: m.startedAt, endedAtMs: m.endedAt,
      durationMs: durationOf(m), app: m.app, language: m.language,
      calendarEvent: m.eventId ? { id: m.eventId, title: m.eventTitle ?? null } : null,
    },
    attendees: m.attendees.map((a) => ({ name: a.name, email: a.email })),
    folders: x.folders.map((f) => ({ id: f.id, name: f.name })),
    summary: x.enhanced == null ? null : { markdown: unmarked(x.enhanced), text: toPlainText(unmarked(x.enhanced)), edited: x.edited },
    myNotes: { markdown: unmarked(x.mine), text: toPlainText(unmarked(x.mine)) },
    transcript: [...x.segments].sort((a, b) => a.startMs - b.startMs).map((s) => ({ startMs: s.startMs, endMs: s.endMs, speaker: whoSaid(s), track: s.track, text: s.text.trim() })),
    tasks: x.tasks.map((t) => ({ id: t.id, title: t.title, owner: t.owner, due: t.due || null, status: t.status, folder: t.folderName, atMs: t.atMs })),
  }, null, 2) + '\n'
}
