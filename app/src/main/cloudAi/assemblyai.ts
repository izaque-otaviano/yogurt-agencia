// AssemblyAI's pre-recorded speech to text, used as a "custom provider" whose style is 'assemblyai'
// (shared/aiProviders.ts, ASSEMBLYAI_PRESET). Its flow is not OpenAI's: upload the audio, create a transcript, poll it,
// read it, delete it. The key goes bare in the Authorization header. Summaries for the same provider use its
// OpenAI-style gateway (chatUrl) through chat() in openaiCompat.ts, not this file.
// Written from AssemblyAI's v2 API as known when this was made; the base URL, the model and the header are
// editable in Settings, so a change on their side does not need a new Goma.
import { AiError, authHeader, classify, type CloudSegment, type ProviderEndpoint } from './openaiCompat'

type Fetch = typeof fetch
const POLL_MS = 3000
const MAX_WAIT_MS = 45 * 60 * 1000

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new AiError('offline', null, 'aborted'))
  const t = setTimeout(resolve, ms)
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new AiError('offline', null, 'aborted')) }, { once: true })
})

async function request(f: Fetch, p: ProviderEndpoint, key: string, path: string, init: RequestInit, signal?: AbortSignal, timeoutMs = 120_000): Promise<Response> {
  let res: Response
  try {
    res = await f(`${p.baseUrl}${path}`, { ...init, headers: { ...init.headers, authorization: authHeader({ auth: p.auth ?? 'key' }, key) },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs) })
  } catch (e) { throw new AiError('offline', null, e instanceof Error ? e.name : '') }
  if (!res.ok) throw classify(res.status, await res.text().catch(() => ''), key)
  return res
}

/** The key and the upload work: sends the audio and stops there (no transcript is created, so nothing is used up) */
export async function assemblyaiCheck(p: ProviderEndpoint, key: string, f: Fetch = fetch): Promise<void> {
  const up = await request(f, p, key, '/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array(1600) })
  const json = await up.json() as { upload_url?: string }
  if (typeof json.upload_url !== 'string') throw new AiError('unsupported', up.status, 'no upload address')
}

/** Speakers come back as "A", "B"…: shown as Pessoa 1, 2… in the order they first speak */
export function speakerNames(order: string[]): (s: string) => string {
  return (s) => { let i = order.indexOf(s); if (i < 0) { order.push(s); i = order.length - 1 } return `Pessoa ${i + 1}` }
}

export type AssemblyTranscript = { status?: string; error?: string; text?: string; audio_duration?: number
  utterances?: Array<{ speaker?: string; start?: number; end?: number; text?: string }>; words?: Array<{ start?: number; end?: number; text?: string }> }

/** A finished transcript as timed lines: one per turn of speech (with who spoke), else the text in one line */
export function linesOf(t: AssemblyTranscript): { text: string; segments: CloudSegment[] } {
  const name = speakerNames([])
  const segments: CloudSegment[] = (t.utterances ?? []).map(u => ({ text: String(u.text ?? '').trim(), startMs: Math.round(Number(u.start)), endMs: Math.round(Number(u.end)),
    ...(typeof u.speaker === 'string' && u.speaker ? { speaker: name(u.speaker) } : {}) }))
    .filter(s => s.text && Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs >= s.startMs)
  const text = String(t.text ?? '').trim()
  if (!segments.length && text) segments.push({ text, startMs: 0, endMs: Math.round(Number(t.audio_duration ?? 0) * 1000) })
  return { text, segments }
}

export async function assemblyaiTranscribe(p: ProviderEndpoint, key: string, model: string, audio: { bytes: Uint8Array; name: string; mime: string },
  o: { fetcher?: Fetch; language?: string | null; prompt?: string; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<{ text: string; segments: CloudSegment[]; language?: string }> {
  const f = o.fetcher ?? fetch
  const up = await request(f, p, key, '/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array(audio.bytes) }, o.signal, o.timeoutMs ?? 600_000)
  const uploaded = (await up.json() as { upload_url?: string }).upload_url
  if (typeof uploaded !== 'string') throw new AiError('unsupported', up.status, 'no upload address')
  const body: Record<string, unknown> = { audio_url: uploaded, speaker_labels: true, punctuate: true, format_text: true,
    ...(o.language ? { language_code: o.language } : { language_detection: true }),
    // "padrão" (or empty) leaves the model to AssemblyAI; anything else is sent as typed
    ...(model && !/^(padr[aã]o|default)$/i.test(model.trim()) ? { speech_model: model.trim() } : {}) }
  const made = await request(f, p, key, '/transcript', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, o.signal)
  const id = (await made.json() as { id?: string }).id
  if (typeof id !== 'string' || !/^[\w-]{6,80}$/.test(id)) throw new AiError('server', made.status, 'no transcript id')
  const started = Date.now()
  try {
    for (;;) {
      await sleep(POLL_MS, o.signal)
      const got = await request(f, p, key, `/transcript/${id}`, { method: 'GET' }, o.signal)
      const t = await got.json() as AssemblyTranscript
      if (t.status === 'completed') return linesOf(t)
      if (t.status === 'error') throw new AiError('server', null, 'transcript failed')
      if (Date.now() - started > MAX_WAIT_MS) throw new AiError('server', null, 'transcript took too long')
    }
  } finally {
    // the audio and its text are not kept at AssemblyAI longer than this job needs
    void request(f, p, key, `/transcript/${id}`, { method: 'DELETE' }, undefined, 20_000).catch(() => {})
  }
}
