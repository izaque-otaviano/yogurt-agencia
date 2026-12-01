// Goma: one clear processing status per meeting, from the recording to the summary, so the person always sees what
// is happening (and, when it stops, why and what to do) instead of a summary that loads for ever.
// The main process feeds events from the real places (the saved-recording queue, each cloud piece, the local
// transcription's progress, the notes' statuses); the window shows the result. Pure, so it is tested on its own.
import type { NoteStatus } from './types'
import type { TranscriptionState } from './transcription'

export type ProcessingEngine = { kind: 'local' } | { kind: 'cloud'; name: string }
export type ProcessingWait =
  | { reason: 'model-download'; for: 'transcription' | 'summary' }
  | { reason: 'recording' }
  | { reason: 'queue'; ahead: number }
export type FailedStage = 'audio' | 'transcription' | 'summary'
/** the kinds of cloudAi/openaiCompat.ts's AiError, plus what can stop a job on this computer */
export type FailureReason =
  | 'invalid-key' | 'model-unavailable' | 'unsupported' | 'rate-limit' | 'too-large' | 'offline' | 'bad-url' | 'server'
  | 'local-limit' | 'no-credits' | 'xai-limit'
  | 'no-audio' | 'model-missing' | 'incomplete' | 'unknown'
export type FailureAction = 'retry-transcription' | 'retry-summary' | 'open-ai-models' | 'audio-check'
export type ProcessingFailure = { stage: FailedStage; reason: FailureReason; action: FailureAction }

export type ProcessingStage = 'recording' | 'preparing' | 'waiting' | 'transcribing' | 'summarizing' | 'done' | 'failed'
export type ProcessingStatus = {
  meetingId: string
  stage: ProcessingStage
  /** when this stage began */
  since: number
  updatedAt: number
  wait?: ProcessingWait
  engine?: ProcessingEngine
  /** transcription: ms of audio heard out of the audio to hear (null: not known, the bar just shows activity) */
  audio?: { doneMs: number; totalMs: number | null }
  /** transcription in the cloud: pieces sent and back, out of about this many */
  pieces?: { done: number; total: number | null }
  /** a long meeting's summary, written in parts */
  part?: { part: number; of: number }
  /** the summary waits for the AI model to load */
  loading?: boolean
  /** time left, when it can be measured (from the time each piece or part took so far) */
  etaMs?: number | null
  failure?: ProcessingFailure
  /** when the measured work began (ETA), and how much was already done then */
  measure?: { at: number; done: number }
}

export type ProcessingEvent =
  | { type: 'recording' }
  | { type: 'preparing' }
  | { type: 'waiting'; wait: ProcessingWait }
  /** fromMs: already heard before (a transcription that goes on where it stopped) */
  | { type: 'transcribing'; engine: ProcessingEngine; totalMs?: number | null; fromMs?: number; pieces?: number | null }
  | { type: 'transcribe-progress'; doneMs: number; piecesDone?: number }
  /** the transcript is in: the summary follows, or there is nothing more to do */
  | { type: 'transcribed'; summarizing: boolean }
  /** writing: the model is writing it (so the transcript is final); else it waits its turn */
  | { type: 'summarizing'; part?: { part: number; of: number }; loading?: boolean; writing?: boolean; engine?: ProcessingEngine }
  | { type: 'done' }
  | { type: 'failed'; stage: FailedStage; reason: FailureReason }
  | { type: 'clear' }

/** at least this much measured work before a time left is shown: the first seconds say little */
export const ETA_MIN_ELAPSED_MS = 3000

const transcriptionStages: ProcessingStage[] = ['preparing', 'waiting', 'transcribing']
/** the stage is about the transcript (a summary event then waits: the transcript comes first) */
export const inTranscription = (s?: ProcessingStatus) => !!s && transcriptionStages.includes(s.stage) && !(s.stage === 'waiting' && s.wait?.reason === 'model-download' && s.wait.for === 'summary')
export const processingActive = (s?: ProcessingStatus | null) => !!s && s.stage !== 'done' && s.stage !== 'failed'

/** time left from the rate so far: (elapsed / work done since the start) × work left */
export function eta(measure: { at: number; done: number } | undefined, done: number, total: number | null | undefined, now: number): number | null {
  if (!measure || !total || total <= 0 || done >= total) return null
  const elapsed = now - measure.at, progressed = done - measure.done
  if (elapsed < ETA_MIN_ELAPSED_MS || progressed <= 0) return null
  return Math.max(0, Math.round(elapsed / progressed * (total - done)))
}

/** what a stopped job means: a key or model problem opens AI models, no audio opens the audio check, else try again */
export function failureFor(stage: FailedStage, reason: FailureReason): ProcessingFailure {
  const settings: FailureReason[] = ['invalid-key', 'model-unavailable', 'unsupported', 'bad-url', 'local-limit', 'no-credits', 'xai-limit', 'too-large', 'model-missing']
  const action: FailureAction = reason === 'no-audio' ? 'audio-check' : settings.includes(reason) ? 'open-ai-models'
    : stage === 'summary' ? 'retry-summary' : 'retry-transcription'
  return { stage: reason === 'no-audio' ? 'audio' : stage, reason, action }
}

const KINDS: FailureReason[] = ['invalid-key', 'model-unavailable', 'unsupported', 'rate-limit', 'too-large', 'offline', 'bad-url', 'server', 'local-limit', 'no-credits', 'xai-limit', 'no-audio', 'model-missing', 'incomplete']
/** the reason in an error: an AiError's kind, the queue's own "no saved audio" / "incomplete", else unknown */
export function reasonOf(error: unknown): FailureReason {
  const kind = error && typeof error === 'object' && 'kind' in error ? String((error as { kind: unknown }).kind) : ''
  if ((KINDS as string[]).includes(kind)) return kind as FailureReason
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  if (/no saved audio/i.test(message)) return 'no-audio'
  if (/incomplete/i.test(message)) return 'incomplete'
  if (/no (speech|notes)? ?model|model (file )?(is )?missing/i.test(message)) return 'model-missing'
  return 'unknown'
}

/** The next status of a meeting after an event (undefined: nothing to show) */
export function nextStatus(prev: ProcessingStatus | undefined, meetingId: string, e: ProcessingEvent, now: number): ProcessingStatus | undefined {
  const base = (stage: ProcessingStage, keep: Partial<ProcessingStatus> = {}): ProcessingStatus =>
    ({ meetingId, stage, since: prev?.stage === stage ? prev.since : now, updatedAt: now, ...keep })
  switch (e.type) {
    case 'clear': return undefined
    case 'recording': return base('recording')
    case 'preparing': return base('preparing')
    case 'waiting': return base('waiting', { wait: e.wait, ...(prev?.engine ? { engine: prev.engine } : {}) })
    case 'transcribing': {
      const totalMs = e.totalMs && e.totalMs > 0 ? e.totalMs : null
      const from = Math.max(0, Math.min(e.fromMs ?? 0, totalMs ?? Infinity))
      return { meetingId, stage: 'transcribing', since: now, updatedAt: now, engine: e.engine, audio: { doneMs: from, totalMs },
        ...(e.pieces ? { pieces: { done: 0, total: e.pieces } } : {}), measure: { at: now, done: from }, etaMs: null }
    }
    case 'transcribe-progress': {
      if (prev?.stage !== 'transcribing') return prev
      const totalMs = prev.audio?.totalMs ?? null
      const doneMs = Math.max(prev.audio?.doneMs ?? 0, totalMs ? Math.min(e.doneMs, totalMs) : e.doneMs)
      const pieces = prev.pieces && e.piecesDone !== undefined
        // an estimate: never "4 of 3" while it is still going
        ? { done: e.piecesDone, total: prev.pieces.total === null ? null : Math.max(prev.pieces.total, e.piecesDone) } : prev.pieces
      return { ...prev, updatedAt: now, audio: { doneMs, totalMs }, ...(pieces ? { pieces } : {}), etaMs: eta(prev.measure, doneMs, totalMs, now) }
    }
    case 'transcribed': return e.summarizing ? base('summarizing', { measure: { at: now, done: 0 } }) : base('done')
    case 'summarizing': {
      // a summary event while the transcript is still being made: the transcript comes first
      if (inTranscription(prev) && !e.writing && !e.loading) return prev
      const engine = e.engine ?? (prev?.stage === 'summarizing' ? prev.engine : undefined)
      const sameRun = prev?.stage === 'summarizing'
      // each part's start: the time per part so far gives the time left
      const measure = sameRun && prev.measure ? prev.measure : { at: now, done: 0 }
      const part = e.part
      const atPart = part ? { ...measure, ...(sameRun && prev.part ? {} : { at: now, done: part.part - 1 }) } : measure
      return base('summarizing', { ...(engine ? { engine } : {}), ...(part ? { part } : {}), ...(e.loading ? { loading: true } : {}),
        measure: atPart, etaMs: part ? eta(atPart, part.part - 1, part.of, now) : null })
    }
    case 'done': return base('done')
    case 'failed': {
      // the transcript failed: the summary waiting for it failing too says nothing new
      if (e.stage === 'summary' && prev?.stage === 'failed' && prev.failure && prev.failure.stage !== 'summary') return prev
      return base('failed', { failure: failureFor(e.stage, e.reason), ...(prev?.engine ? { engine: prev.engine } : {}) })
    }
  }
}

/**
 * The summary's event for a notes status, or null when nothing changes. modelMissing: the notes model is not on this
 * computer yet (and summaries are not in the cloud), so a waiting summary waits for it to download.
 */
export function noteEvent(status: NoteStatus, o: { part?: { part: number; of: number }; step?: 'loading'; modelMissing?: boolean } = {}): ProcessingEvent | null {
  if (status === 'waiting') return o.modelMissing ? { type: 'waiting', wait: { reason: 'model-download', for: 'summary' } } : { type: 'summarizing', ...(o.step === 'loading' ? { loading: true } : {}) }
  if (status === 'writing') return { type: 'summarizing', writing: true, ...(o.part ? { part: o.part } : {}) }
  if (status === 'done') return { type: 'done' }
  if (status === 'failed') return { type: 'failed', stage: 'summary', reason: 'unknown' }
  if (status === 'empty' || status === 'stopped' || status === 'idle') return { type: 'clear' }
  return null
}

/**
 * What the window can tell on its own, from the saved meeting and its notes, when the main process has no live status
 * (it was restarted): a waiting or running transcription, a summary being written, or a failure without its reason.
 */
export function fallbackStatus(meetingId: string, o: { recording?: boolean; transcriptionState?: TranscriptionState; notes?: NoteStatus; part?: { part: number; of: number } }, now = 0): ProcessingStatus | undefined {
  const s = (stage: ProcessingStage, extra: Partial<ProcessingStatus> = {}): ProcessingStatus => ({ meetingId, stage, since: now, updatedAt: now, ...extra })
  if (o.recording) return s('recording')
  switch (o.transcriptionState) {
    case 'preparing': return s('preparing')
    case 'queued': return s('waiting', { wait: { reason: 'queue', ahead: 0 } })
    case 'waiting-model': return s('waiting', { wait: { reason: 'model-download', for: 'transcription' } })
    case 'waiting-recording': return s('waiting', { wait: { reason: 'recording' } })
    case 'transcribing': return s('transcribing', { audio: { doneMs: 0, totalMs: null } })
    case 'error': return s('failed', { failure: failureFor('transcription', 'unknown') })
  }
  if (o.notes === 'waiting' || o.notes === 'writing') return s('summarizing', o.notes === 'writing' && o.part ? { part: o.part } : {})
  if (o.notes === 'failed') return s('failed', { failure: failureFor('summary', 'unknown') })
  return undefined
}

/** 0–100 when it can be measured */
export function percentOf(s: ProcessingStatus): number | undefined {
  if (s.stage === 'transcribing' && s.audio?.totalMs) return Math.min(100, Math.round(s.audio.doneMs / s.audio.totalMs * 100))
  if (s.stage === 'summarizing' && s.part && s.part.of > 1) return Math.min(100, Math.round((s.part.part - 1) / s.part.of * 100))
  return undefined
}
