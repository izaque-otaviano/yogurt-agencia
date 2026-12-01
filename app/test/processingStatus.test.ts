import { describe, expect, it, vi } from 'vitest'
import { openStore, type Meeting } from '../src/main/store'
import { eta, failureFor, fallbackStatus, nextStatus, noteEvent, percentOf, reasonOf, ETA_MIN_ELAPSED_MS, type ProcessingEvent, type ProcessingStatus } from '../src/shared/processingStatus'
import { createProcessing } from '../src/main/processing'
import { createSavedTranscriptions } from '../src/main/savedTranscription'
import { cloudTranscribe, AiError } from '../src/main/cloudAi/cloudTranscribe'
import { hookNotes } from '../src/main/notes'
import { createQueue } from '../src/main/notes/queue'
import { describeProcessing, etaText } from '../src/renderer/src/processingLabels'

const run = (events: Array<[number, ProcessingEvent]>, id = 'm1') => {
  let s: ProcessingStatus | undefined
  const seen: Array<ProcessingStatus | undefined> = []
  for (const [at, e] of events) { s = nextStatus(s, id, e, at); seen.push(s) }
  return { s, seen }
}

describe('processing status model', () => {
  it('goes recording → preparing → in line → transcribing → summary in parts → ready', () => {
    const { seen } = run([
      [0, { type: 'recording' }],
      [10, { type: 'preparing' }],
      [20, { type: 'waiting', wait: { reason: 'queue', ahead: 2 } }],
      [30, { type: 'transcribing', engine: { kind: 'cloud', name: 'Groq' }, totalMs: 600_000, pieces: 2 }],
      [40, { type: 'transcribe-progress', doneMs: 300_000, piecesDone: 1 }],
      [50, { type: 'transcribed', summarizing: true }],
      [60, { type: 'summarizing', writing: true, part: { part: 1, of: 3 } }],
      [70, { type: 'summarizing', writing: true, part: { part: 2, of: 3 } }],
      [80, { type: 'done' }],
    ])
    expect(seen.map(s => s?.stage)).toEqual(['recording', 'preparing', 'waiting', 'transcribing', 'transcribing', 'summarizing', 'summarizing', 'summarizing', 'done'])
    expect(seen[2]?.wait).toEqual({ reason: 'queue', ahead: 2 })
    expect(seen[4]).toMatchObject({ audio: { doneMs: 300_000, totalMs: 600_000 }, pieces: { done: 1, total: 2 }, engine: { kind: 'cloud', name: 'Groq' } })
    expect(percentOf(seen[4]!)).toBe(50)
    expect(seen[7]?.part).toEqual({ part: 2, of: 3 })
  })

  it('a summary still waiting its turn does not hide the transcription (the transcript comes first); writing does', () => {
    const t = run([[0, { type: 'transcribing', engine: { kind: 'local' }, totalMs: 1000 }], [5, { type: 'summarizing' }]])
    expect(t.s?.stage).toBe('transcribing')
    const p = run([[0, { type: 'preparing' }], [5, { type: 'summarizing', writing: true }]])
    expect(p.s?.stage).toBe('summarizing')
  })

  it('a transcription going on where it stopped starts its progress there, and never goes back', () => {
    const { seen } = run([[0, { type: 'transcribing', engine: { kind: 'local' }, totalMs: 1000, fromMs: 400 }], [10, { type: 'transcribe-progress', doneMs: 300 }], [20, { type: 'transcribe-progress', doneMs: 5000 }]])
    expect(seen[0]?.audio?.doneMs).toBe(400)
    expect(seen[1]?.audio?.doneMs).toBe(400)
    expect(seen[2]?.audio?.doneMs).toBe(1000)
  })

  it('measures the time left from the time each piece and part took', () => {
    expect(eta({ at: 0, done: 0 }, 250, 1000, 10_000)).toBe(30_000)
    expect(eta({ at: 0, done: 0 }, 250, 1000, ETA_MIN_ELAPSED_MS - 1)).toBeNull()
    expect(eta({ at: 0, done: 0 }, 0, 1000, 10_000)).toBeNull()
    expect(eta({ at: 0, done: 0 }, 1000, 1000, 10_000)).toBeNull()
    expect(eta({ at: 0, done: 0 }, 10, null, 10_000)).toBeNull()
    // transcription: 2 of 6 minutes heard in 20 s → 40 s left
    const t = run([[0, { type: 'transcribing', engine: { kind: 'local' }, totalMs: 360_000 }], [20_000, { type: 'transcribe-progress', doneMs: 120_000 }]])
    expect(t.s?.etaMs).toBe(40_000)
    // summary in 4 parts: part 1 took 30 s, so parts 2–4 take about 90 s
    const s = run([[0, { type: 'summarizing', writing: true, part: { part: 1, of: 4 } }], [30_000, { type: 'summarizing', writing: true, part: { part: 2, of: 4 } }]])
    expect(s.s?.etaMs).toBe(90_000)
    expect(etaText(40_000, 'pt-BR')).toBe('menos de 1 min restante')
    expect(etaText(150_000, 'pt-BR')).toBe('cerca de 3 min restantes')
    expect(etaText(3_900_000, 'pt-BR')).toBe('cerca de 1 h 5 min restantes')
  })

  it('maps every failure to a plain reason and the one action that helps', () => {
    expect(failureFor('transcription', 'invalid-key')).toEqual({ stage: 'transcription', reason: 'invalid-key', action: 'open-ai-models' })
    expect(failureFor('summary', 'no-credits').action).toBe('open-ai-models')
    expect(failureFor('transcription', 'offline').action).toBe('retry-transcription')
    expect(failureFor('summary', 'rate-limit').action).toBe('retry-summary')
    expect(failureFor('transcription', 'no-audio')).toEqual({ stage: 'audio', reason: 'no-audio', action: 'audio-check' })
    expect(failureFor('transcription', 'model-missing').action).toBe('open-ai-models')
    expect(reasonOf(new AiError('rate-limit', 429))).toBe('rate-limit')
    expect(reasonOf(new AiError('offline', null))).toBe('offline')
    expect(reasonOf(new Error('No saved audio'))).toBe('no-audio')
    expect(reasonOf(new Error('Saved transcription incomplete'))).toBe('incomplete')
    expect(reasonOf(new Error('boom'))).toBe('unknown')
    expect(reasonOf(undefined)).toBe('unknown')
    for (const kind of ['invalid-key', 'model-unavailable', 'unsupported', 'rate-limit', 'too-large', 'offline', 'bad-url', 'server', 'local-limit', 'no-credits', 'xai-limit'] as const) {
      const text = describeProcessing(nextStatus(undefined, 'm', { type: 'failed', stage: 'transcription', reason: kind }, 0)!, { lang: 'pt-BR' })
      expect(text.tone).toBe('failed')
      expect(text.reason).toMatch(/\S/)
      expect(text.reason).not.toMatch(/Algo deu errado/)
      expect(text.chip).toBe('Falhou')
    }
  })

  it('keeps the transcript failure up when the summary waiting for it fails too, and a retry replaces it', () => {
    const { seen } = run([
      [0, { type: 'failed', stage: 'transcription', reason: 'offline' }],
      [1, { type: 'failed', stage: 'summary', reason: 'unknown' }],
      [2, { type: 'waiting', wait: { reason: 'queue', ahead: 0 } }],
    ])
    expect(seen[1]?.failure).toMatchObject({ stage: 'transcription', reason: 'offline' })
    expect(seen[2]?.stage).toBe('waiting')
  })

  it('turns notes statuses into summary events, waiting for the model download when it is not here', () => {
    expect(noteEvent('waiting')).toEqual({ type: 'summarizing' })
    expect(noteEvent('waiting', { modelMissing: true })).toEqual({ type: 'waiting', wait: { reason: 'model-download', for: 'summary' } })
    expect(noteEvent('waiting', { step: 'loading' })).toEqual({ type: 'summarizing', loading: true })
    expect(noteEvent('writing', { part: { part: 2, of: 5 } })).toEqual({ type: 'summarizing', writing: true, part: { part: 2, of: 5 } })
    expect(noteEvent('failed')).toMatchObject({ type: 'failed', stage: 'summary' })
    expect(noteEvent('done')).toEqual({ type: 'done' })
    expect(noteEvent('empty')).toEqual({ type: 'clear' })
  })

  it('a window without a live status still tells what the saved meeting says', () => {
    expect(fallbackStatus('m', { transcriptionState: 'queued' })?.stage).toBe('waiting')
    expect(fallbackStatus('m', { transcriptionState: 'waiting-model' })?.wait).toEqual({ reason: 'model-download', for: 'transcription' })
    expect(fallbackStatus('m', { transcriptionState: 'error' })?.failure?.action).toBe('retry-transcription')
    expect(fallbackStatus('m', { notes: 'writing', part: { part: 1, of: 2 } })).toMatchObject({ stage: 'summarizing', part: { part: 1, of: 2 } })
    expect(fallbackStatus('m', { notes: 'done', transcriptionState: 'done' })).toBeUndefined()
  })

  it('describes each stage in Brazilian Portuguese', () => {
    const d = (e: ProcessingEvent[], at = 0) => { let s: ProcessingStatus | undefined; e.forEach((x, i) => { s = nextStatus(s, 'm', x, at * i) }); return describeProcessing(s!, { lang: 'pt-BR', now: at * (e.length - 1) }) }
    expect(d([{ type: 'waiting', wait: { reason: 'queue', ahead: 2 } }]).title).toBe('Na fila (2 reuniões antes)')
    expect(d([{ type: 'waiting', wait: { reason: 'recording' } }]).title).toBe('Aguardando a gravação terminar')
    expect(d([{ type: 'waiting', wait: { reason: 'model-download', for: 'transcription' } }]).title).toBe('Aguardando o modelo de transcrição baixar')
    const t = d([{ type: 'transcribing', engine: { kind: 'cloud', name: 'Groq' }, totalMs: 1_000_000, pieces: 3 }, { type: 'transcribe-progress', doneMs: 400_000, piecesDone: 1 }], 10_000)
    expect(t).toMatchObject({ title: 'Transcrevendo · 40%', chip: 'Transcrevendo 40%', percent: 40 })
    expect(t.details).toEqual(['trecho 2 de 3', 'via Groq', 'menos de 1 min restante'])
    expect(d([{ type: 'transcribing', engine: { kind: 'local' }, totalMs: null }]).details).toEqual(['no computador'])
    expect(d([{ type: 'summarizing', writing: true, part: { part: 2, of: 4 } }])).toMatchObject({ title: 'Escrevendo o resumo', chip: 'Escrevendo resumo', details: ['parte 2 de 4'] })
    expect(d([{ type: 'failed', stage: 'transcription', reason: 'no-audio' }])).toMatchObject({ title: 'Sem áudio para transcrever', action: { kind: 'audio-check', label: 'Diagnóstico do áudio' } })
    expect(d([{ type: 'failed', stage: 'summary', reason: 'invalid-key' }]).action?.label).toBe('Abrir Modelos de IA')
    expect(d([{ type: 'failed', stage: 'summary', reason: 'server' }]).action?.label).toBe('Tentar de novo')
  })
})

describe('processing tracker (main)', () => {
  it('sends each change on one channel, keeps it for a window that opens later, and hears only real notes changes', () => {
    const sent: unknown[] = []
    let missing = false
    const p = createProcessing({ send: s => sent.push(s), now: () => 1, notesModelMissing: () => missing })
    p.note({ meetingId: 'a', status: 'done' })
    expect(p.get('a')).toBeNull()
    p.apply('a', { type: 'preparing' })
    p.note({ meetingId: 'a', status: 'waiting' })
    expect(p.get('a')?.stage).toBe('preparing')
    p.note({ meetingId: 'a', status: 'writing', part: { part: 1, of: 2 } })
    p.note({ meetingId: 'a', status: 'writing', part: { part: 1, of: 2 } })
    expect(p.get('a')).toMatchObject({ stage: 'summarizing', part: { part: 1, of: 2 } })
    const count = sent.length
    p.note({ meetingId: 'a', status: 'writing', part: { part: 1, of: 2 } })
    expect(sent.length).toBe(count)
    p.note({ meetingId: 'a', status: 'empty' })
    expect(p.get('a')).toBeNull()
    expect(sent.at(-1)).toEqual({ meetingId: 'a', cleared: true })
    missing = true
    p.note({ meetingId: 'b', status: 'waiting' })
    expect(p.get('b')?.wait).toEqual({ reason: 'model-download', for: 'summary' })
    missing = false
    p.notesModelChanged()
    expect(p.get('b')?.stage).toBe('summarizing')
    expect(p.all().map(s => s.meetingId)).toEqual(['b'])
  })
  it('after a recording, a settled transcript with the summary on its way moves on to the summary', () => {
    const p = createProcessing({ send: () => {} })
    p.apply('a', { type: 'recording' }); p.apply('a', { type: 'preparing' })
    p.note({ meetingId: 'a', status: 'waiting' })
    p.transcriptSettled('a')
    expect(p.get('a')?.stage).toBe('summarizing')
  })
})

describe('the saved-recording queue and the cloud end in "falhou", never stuck', () => {
  const meeting = (store: ReturnType<typeof openStore>) => store.createMeeting({ title: 'Planning', startedAt: 100, endedAt: 200, state: 'stopped', attendees: [], eventId: null, app: null })
  const queue = (store: ReturnType<typeof openStore>, o: { transcribe: (...a: never[]) => Promise<boolean>; tracks?: () => Promise<Record<string, AsyncIterable<Float32Array>>> }) => {
    const p = createProcessing({ send: () => {} })
    const jobs = createSavedTranscriptions({ store, ready: () => true, recording: () => false, observe: (id, e) => p.apply(id, e),
      tracks: (o.tracks ?? (async () => ({ them: (async function* () { yield new Float32Array(1600) })() }))) as never,
      transcribe: o.transcribe as never, summarize: () => {}, changed: () => {} })
    return { p, jobs }
  }
  it('a cloud error (AiError) fails with its kind and the right action', async () => {
    const store = openStore(':memory:'); const id = meeting(store).id
    const { p, jobs } = queue(store, { transcribe: async () => { throw new AiError('invalid-key', 401) } })
    await jobs.start(id)
    await vi.waitFor(() => expect(p.get(id)?.stage).toBe('failed'))
    expect(p.get(id)?.failure).toEqual({ stage: 'transcription', reason: 'invalid-key', action: 'open-ai-models' })
    expect(store.meeting(id)?.transcriptionState).toBe('error')
    jobs.shutdown(); store.close()
  })
  it('no saved audio fails with the audio check; an incomplete one with a retry', async () => {
    const store = openStore(':memory:'); const a = meeting(store).id
    const none = queue(store, { transcribe: async () => true, tracks: async () => ({}) })
    await none.jobs.start(a)
    await vi.waitFor(() => expect(none.p.get(a)?.failure).toEqual({ stage: 'audio', reason: 'no-audio', action: 'audio-check' }))
    none.jobs.shutdown()
    const b = meeting(store).id
    const partial = queue(store, { transcribe: async () => false })
    await partial.jobs.start(b)
    await vi.waitFor(() => expect(partial.p.get(b)?.failure).toEqual({ stage: 'transcription', reason: 'incomplete', action: 'retry-transcription' }))
    partial.jobs.shutdown(); store.close()
  })
  it('reports the line, then the work, then the summary that follows', async () => {
    const store = openStore(':memory:'); const first = meeting(store).id, second = meeting(store).id
    let release = () => {}
    const { p, jobs } = queue(store, { transcribe: () => new Promise<boolean>(r => { release = () => r(true) }) })
    await jobs.start(first); await jobs.start(second)
    await vi.waitFor(() => expect(p.get(second)?.wait).toEqual({ reason: 'queue', ahead: 1 }))
    expect(p.get(first)?.stage).toBe('preparing')
    release()
    await vi.waitFor(() => expect(p.get(first)?.stage).toBe('summarizing'))
    release()
    await vi.waitFor(() => expect(p.get(second)?.stage).toBe('summarizing'))
    jobs.shutdown(); store.close()
  })
  it('cloudTranscribe reports each piece, and stops with the provider error (lines so far kept)', async () => {
    const lines: unknown[] = [], progress: number[] = []
    let calls = 0
    const fetcher = (async () => {
      calls++
      if (calls === 2) return new Response('{"error":{"message":"Rate limit reached"}}', { status: 429 })
      return new Response(JSON.stringify({ text: 'Oi', segments: [{ start: 0, end: 1, text: 'Oi pessoal', no_speech_prob: 0.01 }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const audio = (async function* () { yield new Float32Array(16000 * 3).fill(0.1) })()
    // pieces of one second (upload limit), so three pieces
    const err = await cloudTranscribe('m', { them: audio }, {}, { provider: { endpoint: { baseUrl: 'http://127.0.0.1:9/v1', name: 'Teste' }, key: 'k', model: 'w', maxUploadBytes: 16000 * 2 + 44 },
      save: l => lines.push(...l), saved: () => [], fetcher, progress: ms => progress.push(ms) }).catch(e => e)
    expect(err).toBeInstanceOf(AiError)
    expect(reasonOf(err)).toBe('rate-limit')
    expect(progress).toHaveLength(1); expect(progress[0]).toBeGreaterThan(0)
    expect(lines.length).toBe(1)
  })
})

describe('notes waiting for a cloud transcript', () => {
  it('are written once the transcript is in, instead of waiting for ever', async () => {
    const store = openStore(':memory:')
    const m = store.createMeeting({ title: 'Sync', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'stopped' })
    store.updateMeeting(m.id, { transcriptionPending: true })
    const stops: Array<(m: Meeting) => void> = []
    const notes = hookNotes({ store, queue: createQueue({ recording: () => false, smallMac: false }),
      model: { llm: async () => ({ contextSize: 32000, count: async (x: string[]) => x.map(s => s.length), chat: async (_p: string, on: (t: string) => void) => { on('## A\n- b'); return '## A\n- b' } }) },
      transcribed: async () => {}, language: () => null, waitsForTranscript: id => !!store.meeting(id)?.transcriptionPending,
      onStop: fn => stops.push(fn), send: () => {}, changed: () => {} })
    stops.forEach(f => f(store.meeting(m.id)!))
    await notes.written(m.id)
    expect(notes.view(m.id).status).toBe('waiting')
    store.addSegments([{ meetingId: m.id, track: 'them', startMs: 0, endMs: 1000, text: 'We ship Tuesday.', speaker: null }])
    store.updateMeeting(m.id, { transcriptionPending: false, transcriptionState: 'done' })
    await notes.writeAgain(m.id)
    await vi.waitFor(() => expect(notes.view(m.id).status).toBe('done'))
    store.close()
  })
  it('stop when the person stops that transcript', async () => {
    const store = openStore(':memory:')
    const m = store.createMeeting({ title: 'Sync', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'stopped' })
    store.updateMeeting(m.id, { transcriptionPending: true })
    const stops: Array<(m: Meeting) => void> = []
    const notes = hookNotes({ store, queue: createQueue({ recording: () => false, smallMac: false }),
      model: { llm: async () => { throw new Error('not asked') } },
      transcribed: async () => {}, language: () => null, waitsForTranscript: () => true,
      onStop: fn => stops.push(fn), send: () => {}, changed: () => {} })
    stops.forEach(f => f(store.meeting(m.id)!))
    await notes.written(m.id)
    notes.transcriptionStopped(m.id)
    expect(notes.view(m.id).status).toBe('stopped')
    store.close()
  })
})
