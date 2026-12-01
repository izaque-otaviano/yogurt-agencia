// Goma: each meeting's processing status (shared/processingStatus.ts), kept here and sent to the window on one channel
// as it changes; the window asks for it again when it opens. It only observes the jobs, never steers them.
import { nextStatus, noteEvent, type ProcessingEvent, type ProcessingStatus } from '../shared/processingStatus'
import type { NoteView } from '../shared/types'

export function createProcessing(o: {
  send: (status: ProcessingStatus | { meetingId: string; cleared: true }) => void
  now?: () => number
  /** the notes model is not on this computer (and summaries are not in the cloud) */
  notesModelMissing?: () => boolean
}) {
  const now = o.now ?? Date.now
  const statuses = new Map<string, ProcessingStatus>()
  /** the last notes status seen per meeting: the notes resend their view for many reasons, only a change counts */
  const notes = new Map<string, string>()
  const apply = (id: string, e: ProcessingEvent) => {
    const prev = statuses.get(id)
    const next = nextStatus(prev, id, e, now())
    if (next === prev) return prev
    if (next) statuses.set(id, next); else statuses.delete(id)
    try { o.send(next ?? { meetingId: id, cleared: true }) } catch (err) { console.error('could not send the processing status', id, err) }
    return next
  }
  const noteKey = (v: Pick<NoteView, 'status' | 'part' | 'step'>, missing: boolean) => `${v.status}/${v.part ? `${v.part.part}:${v.part.of}` : ''}/${v.step ?? ''}/${missing}`
  const last = new Map<string, Pick<NoteView, 'status' | 'part' | 'step'>>()
  return {
    apply,
    get: (id: string) => statuses.get(id) ?? null,
    all: () => [...statuses.values()],
    /** the notes of a meeting changed (hookNotes' send): a new summary status becomes an event */
    note(v: Pick<NoteView, 'meetingId' | 'status' | 'part' | 'step'>) {
      const missing = v.status === 'waiting' && !!o.notesModelMissing?.()
      const key = noteKey(v, missing)
      if (notes.get(v.meetingId) === key) return
      const first = !notes.has(v.meetingId)
      notes.set(v.meetingId, key); last.set(v.meetingId, { status: v.status, part: v.part, step: v.step })
      // a meeting opened with notes already done (or never written) has nothing being processed: no "done" is made up for it
      if (first && (v.status === 'done' || v.status === 'idle') && !statuses.has(v.meetingId)) return
      const e = noteEvent(v.status, { part: v.part, step: v.step, modelMissing: missing })
      // a done or cleared summary after a failed transcript leaves the failure up
      if (e && (e.type === 'done' || e.type === 'clear') && statuses.get(v.meetingId)?.stage === 'failed' && statuses.get(v.meetingId)?.failure?.stage !== 'summary' && v.status !== 'done') return
      if (e) apply(v.meetingId, e)
    },
    /** the notes model arrived (or went): summaries waiting for it are seen again */
    notesModelChanged() {
      for (const [id, v] of last) if (v.status === 'waiting') this.note({ meetingId: id, ...v })
    },
    /** the live transcript after a recording is settled: still "preparing" means the summary is next */
    transcriptSettled(id: string) {
      if (statuses.get(id)?.stage !== 'preparing') return
      const v = last.get(id)
      if (v && (v.status === 'waiting' || v.status === 'writing')) apply(id, { type: 'transcribed', summarizing: true })
      else if (v?.status === 'done') apply(id, { type: 'done' })
    },
    forget(id: string) { statuses.delete(id); notes.delete(id); last.delete(id) },
  }
}
export type Processing = ReturnType<typeof createProcessing>
