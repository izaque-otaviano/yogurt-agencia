// A client for OpenAI-compatible APIs (Groq, or any provider the person sets up), used only from the main process.
// Transcription: POST {base}/audio/transcriptions. Summaries: POST {base}/chat/completions.
// The key goes in the Authorization header and nowhere else: never in a log, an error message or a file.
import { assemblyaiTranscribe, assemblyaiCheck } from './assemblyai'
export type Capability = 'transcription' | 'summary'
/** baseUrl: transcription (and chat when chatUrl is not set); see CustomProvider in shared/aiProviders.ts for the rest */
export type ProviderEndpoint = { baseUrl: string; name: string; chatUrl?: string; auth?: 'bearer' | 'key'; style?: 'openai' | 'assemblyai' }
const chatBase = (p: ProviderEndpoint) => p.chatUrl ?? p.baseUrl
type Fetch = typeof fetch

export type AiErrorKind = 'invalid-key' | 'model-unavailable' | 'unsupported' | 'rate-limit' | 'too-large' | 'offline' | 'bad-url' | 'server' | 'local-limit' | 'no-credits' | 'xai-limit'
export class AiError extends Error {
  /** what the provider said, with the key removed (only for errors the person can act on, e.g. a bad request) */
  public reason = ''
  constructor(public kind: AiErrorKind, public status: number | null, detail = '') { super(`${kind}${status ? ` (${status})` : ''}${detail ? `: ${detail}` : ''}`) }
}

/** A provider's own error message in a few words, with the key (and "Bearer") scrubbed out: shown in Settings to explain a refusal */
export function safeReason(body: string, key?: string): string {
  let text = body
  try { const j = JSON.parse(body) as { error?: unknown; message?: unknown; detail?: unknown }
    const e = typeof j.error === 'string' ? j.error : (j.error as { message?: unknown } | undefined)?.message
    text = String(e ?? j.message ?? j.detail ?? body) } catch { /* not JSON: the text as it is */ }
  if (key) text = text.split(key).join('[chave]')
  return text.replace(/Bearer\s+\S+/gi, 'Bearer [chave]').replace(/\s+/g, ' ').trim().slice(0, 220)
}

/** The base URL, trimmed of a trailing slash; only https (or http on this computer, for a local server) */
export function normalizeBaseUrl(raw: string): string | null {
  let u: URL
  try { u = new URL(raw.trim()) } catch { return null }
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname)
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null
  if (u.username || u.password || u.search || u.hash) return null
  return u.toString().replace(/\/+$/, '')
}

/** What a provider's error means for the person, from the status and the error body (never echoing the key) */
export function classify(status: number, body: string, key?: string): AiError {
  const e = classifyKind(status, body)
  if (e.kind === 'server' || e.kind === 'unsupported') e.reason = safeReason(body, key)
  return e
}
function classifyKind(status: number, body: string): AiError {
  const text = body.toLowerCase()
  // Providers may echo the credential in arbitrary text. Never propagate their body into an Error.
  const detail = ''
  if (status === 401 || (status === 403 && /key|auth|permission|unauthori/.test(text))) return new AiError('invalid-key', status, detail)
  if (/insufficient.?(credits|balance)|payment.required/.test(text)) return new AiError('no-credits', status)
  if (/monthly.?limit|spending.?limit|budget.?exceeded/.test(text)) return new AiError('xai-limit', status)
  if (status === 429 || /rate.?limit|quota|insufficient_quota|too many requests/.test(text)) {
    const retry = /try again in ([\d.]+)s/i.exec(body)?.[1]
    return new AiError('rate-limit', status, retry ? `try again in ${retry}s` : detail)
  }
  if (status === 413 || /too large|file size|exceeds.*(size|limit)/.test(text)) return new AiError('too-large', status, detail)
  if (/model.*(not.?found|does not exist|decommissioned|not available|unknown)|model_not_found/.test(text)) return new AiError('model-unavailable', status, detail)
  if (status === 404 || status === 405 || status === 501 || /not supported|unsupported|does not support/.test(text)) return new AiError('unsupported', status, detail)
  if (status >= 500) return new AiError('server', status, detail)
  return new AiError('server', status, detail)
}

/** the Authorization header for a provider: "Bearer KEY", or just KEY for the ones that want it bare (AssemblyAI) */
export const authHeader = (p: Pick<ProviderEndpoint, 'auth'>, key: string) => (p.auth === 'key' ? key : `Bearer ${key}`)

export async function call(fetcher: Fetch, url: string, key: string, init: RequestInit, timeoutMs: number, auth: ProviderEndpoint['auth'] = 'bearer'): Promise<Response> {
  let res: Response
  try {
    res = await fetcher(url, { ...init, headers: { ...init.headers, authorization: authHeader({ auth }, key) }, signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs) })
  } catch (e) {
    throw new AiError('offline', null, e instanceof Error ? e.name : '')
  }
  if (!res.ok) throw classify(res.status, await res.text().catch(() => ''), key)
  return res
}

/** The models the key can use, when the provider lists them (GET /models); null when it doesn't */
export async function listModels(p: ProviderEndpoint, key: string, fetcher: Fetch = fetch): Promise<string[] | null> {
  try {
    const res = await call(fetcher, `${chatBase(p)}/models`, key, { method: 'GET' }, 20_000, p.auth)
    const json = await res.json() as { data?: Array<{ id?: string }> }
    return (json.data ?? []).map(m => String(m.id ?? '')).filter(Boolean).sort()
  } catch (e) {
    if (e instanceof AiError && (e.kind === 'unsupported')) return null
    throw e
  }
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

export async function chat(p: ProviderEndpoint, key: string, model: string, messages: ChatMessage[],
  o: { fetcher?: Fetch; maxTokens?: number; temperature?: number; signal?: AbortSignal; timeoutMs?: number; onCost?: (usd: number | null) => void } = {}): Promise<string> {
  const send = (body: Record<string, unknown>) => call(o.fetcher ?? fetch, `${chatBase(p)}/chat/completions`, key, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: o.signal, body: JSON.stringify(body),
  }, o.timeoutMs ?? 180_000, p.auth)
  let res: Response
  try { res = await send({ model, messages, temperature: o.temperature ?? 0.2, ...(o.maxTokens ? { max_tokens: o.maxTokens } : {}) }) } catch (e) {
    // some providers and models refuse temperature or max_tokens (newer reasoning models, gateways): once more with only model and messages
    if (e instanceof AiError && (e.kind === 'server' || e.kind === 'unsupported') && (e.status === 400 || e.status === 422)) res = await send({ model, messages })
    else throw e
  }
  const json = await res.json() as { choices?: Array<{ message?: { content?: string | null } }>; usage?: { cost_in_usd_ticks?: number } }
  const text = json.choices?.[0]?.message?.content
  if (typeof text !== 'string') throw new AiError('unsupported', res.status, 'no chat answer')
  o.onCost?.(typeof json.usage?.cost_in_usd_ticks === 'number' ? json.usage.cost_in_usd_ticks / 10_000_000_000 : null)
  return text
}

export type CloudSegment = { startMs: number; endMs: number; text: string; noSpeech?: number; speaker?: string }

/** One audio file in, its text and timed segments out (verbose_json; plain json when the provider has no segments) */
export async function transcribe(p: ProviderEndpoint, key: string, model: string, audio: { bytes: Uint8Array; name: string; mime: string },
  o: { fetcher?: Fetch; language?: string | null; prompt?: string; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<{ text: string; segments: CloudSegment[]; language?: string }> {
  // AssemblyAI-style providers: upload, create a transcript, poll (assemblyai.ts)
  if (p.style === 'assemblyai') return assemblyaiTranscribe(p, key, model, audio, o)
  const send = async (format: 'verbose_json' | 'json') => {
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(audio.bytes)], { type: audio.mime }), audio.name)
    form.append('model', model)
    form.append('response_format', format)
    if (format === 'verbose_json') form.append('timestamp_granularities[]', 'segment')
    if (o.language) form.append('language', o.language)
    if (o.prompt) form.append('prompt', o.prompt.slice(0, 800))
    form.append('temperature', '0')
    return call(o.fetcher ?? fetch, `${p.baseUrl}/audio/transcriptions`, key, { method: 'POST', body: form, signal: o.signal }, o.timeoutMs ?? 300_000, p.auth)
  }
  let res: Response
  try { res = await send('verbose_json') } catch (e) {
    // some compatible servers accept only plain json: try once without segments
    if (e instanceof AiError && e.kind === 'server' && e.status === 400) res = await send('json')
    else throw e
  }
  const json = await res.json() as { text?: string; language?: string; segments?: Array<{ start?: number; end?: number; text?: string; no_speech_prob?: number }> }
  const text = String(json.text ?? '').trim()
  const segments = (json.segments ?? [])
    .map(s => ({ startMs: Math.round(Number(s.start ?? 0) * 1000), endMs: Math.round(Number(s.end ?? 0) * 1000), text: String(s.text ?? '').trim(),
      ...(typeof s.no_speech_prob === 'number' ? { noSpeech: s.no_speech_prob } : {}) }))
    .filter(s => s.text && Number.isFinite(s.startMs) && s.endMs >= s.startMs)
  return { text, segments, ...(json.language ? { language: String(json.language) } : {}) }
}

/** Half a second of silence as 16 kHz mono WAV: enough for a provider to show it accepts audio, without sending any real sound */
export function silentWav(ms = 500, rate = 16000): Uint8Array {
  return encodeWav(new Int16Array(Math.round(rate * ms / 1000)), rate)
}

/** 16-bit PCM mono samples as a WAV file */
export function encodeWav(samples: Int16Array, rate: number): Uint8Array {
  const data = samples.length * 2, out = new Uint8Array(44 + data), v = new DataView(out.buffer)
  const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i) }
  ascii(0, 'RIFF'); v.setUint32(4, 36 + data, true); ascii(8, 'WAVE'); ascii(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ascii(36, 'data'); v.setUint32(40, data, true)
  new Int16Array(out.buffer, 44, samples.length).set(samples)
  return out
}

export type TestResult = { ok: boolean; checked: Array<{ what: 'key' | 'model' | Capability; ok: boolean; error?: AiErrorKind; reason?: string }> }
const why = (e: unknown) => (e instanceof AiError ? { error: e.kind, ...(e.reason ? { reason: `${e.status ? `HTTP ${e.status}: ` : ''}${e.reason}` } : {}) } : { error: 'server' as const })

/**
 * What a provider can do with this key and model: the key (GET /models, when listed), the model in that list, then the
 * capability itself with the smallest request (a 5-token chat, or half a second of silence). Nothing of a meeting is sent.
 */
export async function testProvider(p: ProviderEndpoint, key: string, model: string, capability: Capability, fetcher: Fetch = fetch): Promise<TestResult> {
  const checked: TestResult['checked'] = []
  // AssemblyAI-style transcription: the key and the upload are checked, without creating a transcript (nothing to pay for)
  if (capability === 'transcription' && p.style === 'assemblyai') {
    try { await assemblyaiCheck(p, key, fetcher); return { ok: true, checked: [{ what: 'key', ok: true }, { what: 'transcription', ok: true }] } }
    catch (e) { return { ok: false, checked: [{ what: 'key', ok: false, error: e instanceof AiError ? e.kind : 'server' }] } }
  }
  try {
    const models = capability === 'summary' || p.style !== 'assemblyai' ? await listModels(p, key, fetcher) : null
    checked.push({ what: 'key', ok: true })
    // an empty or odd list says nothing about the model: only a real list can say it is missing
    if (models && models.length) {
      const listed = models.includes(model)
      checked.push({ what: 'model', ok: listed, ...(listed ? {} : { error: 'model-unavailable' as const }) })
      if (!listed) return { ok: false, checked }
    }
  } catch (e) {
    const kind = e instanceof AiError ? e.kind : 'server'
    checked.push({ what: 'key', ok: false, error: kind, ...(e instanceof AiError && e.reason ? { reason: `HTTP ${e.status}: ${e.reason}` } : {}) })
    return { ok: false, checked }
  }
  try {
    if (capability === 'summary') await chat(p, key, model, [{ role: 'user', content: 'Responda apenas: ok' }], { fetcher, maxTokens: 5, timeoutMs: 30_000 })
    else await transcribe(p, key, model, { bytes: silentWav(), name: 'teste.wav', mime: 'audio/wav' }, { fetcher, timeoutMs: 60_000 })
    checked.push({ what: capability, ok: true })
    return { ok: true, checked }
  } catch (e) {
    checked.push({ what: capability, ok: false, ...why(e) })
    return { ok: false, checked }
  }
}
