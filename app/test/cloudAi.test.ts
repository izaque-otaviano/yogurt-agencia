import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AiError, chat, classify, encodeWav, normalizeBaseUrl, silentWav, testProvider, transcribe } from '../src/main/cloudAi/openaiCompat'
import { createKeyStore } from '../src/main/cloudAi/keys'

const groq = { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' }
const KEY = 'gsk_abcdefghijklmnopqrstuvwxyz123456'

/** A pretend provider: models list, chat and transcription, each switchable */
function provider(o: { models?: string[] | null; chat?: boolean; audio?: boolean; status?: number; body?: string } = {}) {
  const seen: Array<{ url: string; auth: string | null; body: unknown }> = []
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input), auth = new Headers(init?.headers).get('authorization')
    seen.push({ url, auth, body: init?.body })
    if (o.status) return new Response(o.body ?? '{}', { status: o.status })
    if (auth !== `Bearer ${KEY}`) return new Response(JSON.stringify({ error: { message: `Invalid API Key ${auth}` } }), { status: 401 })
    if (url.endsWith('/models')) return o.models === null ? new Response('', { status: 404 }) : Response.json({ data: (o.models ?? ['whisper-large-v3-turbo', 'openai/gpt-oss-20b']).map(id => ({ id })) })
    if (url.endsWith('/chat/completions')) return o.chat === false ? new Response('{"error":{"message":"not supported"}}', { status: 404 }) : Response.json({ choices: [{ message: { content: 'ok' } }] })
    if (url.endsWith('/audio/transcriptions')) return o.audio === false ? new Response('', { status: 404 })
      : Response.json({ text: 'Olá Marina', segments: [{ start: 0.5, end: 1.75, text: ' Olá ' }, { start: 1.75, end: 3, text: 'Marina' }] })
    return new Response('', { status: 404 })
  }) as typeof fetch
  return { fetcher, seen }
}

describe('OpenAI-compatible providers', () => {
  it('accepts https base URLs (and http only on this computer)', () => {
    expect(normalizeBaseUrl('https://api.groq.com/openai/v1/')).toBe('https://api.groq.com/openai/v1')
    expect(normalizeBaseUrl('http://localhost:11434/v1')).toBe('http://localhost:11434/v1')
    expect(normalizeBaseUrl('http://example.com/v1')).toBeNull()
    expect(normalizeBaseUrl('https://user:pass@x.com/v1')).toBeNull()
    expect(normalizeBaseUrl('nada')).toBeNull()
  })
  it('names each failure the way a person can act on it, and never repeats the key', () => {
    expect(classify(401, '{"error":{"message":"Invalid API Key gsk_abcdefghijklmnop"}}')).toMatchObject({ kind: 'invalid-key' })
    expect(classify(401, '{"error":{"message":"Invalid API Key gsk_abcdefghijklmnop"}}').message).not.toContain('gsk_abcdefghijklmnop')
    expect(classify(429, 'Rate limit reached')).toMatchObject({ kind: 'rate-limit' })
    expect(classify(400, '{"error":{"message":"insufficient_quota"}}')).toMatchObject({ kind: 'rate-limit' })
    expect(classify(404, '{"error":{"message":"The model `x` does not exist"}}')).toMatchObject({ kind: 'model-unavailable' })
    expect(classify(413, 'Request Entity Too Large')).toMatchObject({ kind: 'too-large' })
    expect(classify(404, '')).toMatchObject({ kind: 'unsupported' })
    expect(classify(503, 'busy')).toMatchObject({ kind: 'server' })
  })
  it('chat and transcription send the key only in the Authorization header', async () => {
    const { fetcher, seen } = provider()
    expect(await chat(groq, KEY, 'openai/gpt-oss-20b', [{ role: 'user', content: 'oi' }], { fetcher })).toBe('ok')
    const t = await transcribe(groq, KEY, 'whisper-large-v3-turbo', { bytes: silentWav(), name: 'a.wav', mime: 'audio/wav' }, { fetcher, language: 'pt' })
    expect(t.segments).toEqual([{ startMs: 500, endMs: 1750, text: 'Olá' }, { startMs: 1750, endMs: 3000, text: 'Marina' }])
    for (const s of seen) {
      expect(s.url).not.toContain(KEY)
      expect(JSON.stringify(s.body ?? '')).not.toContain(KEY)
    }
  })
  it('a lost connection is "offline"', async () => {
    const fetcher = (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    await expect(chat(groq, KEY, 'm', [], { fetcher })).rejects.toMatchObject({ kind: 'offline' })
  })
  it('testing says what it checked: key, model, then the capability', async () => {
    expect(await testProvider(groq, KEY, 'openai/gpt-oss-20b', 'summary', provider().fetcher))
      .toEqual({ ok: true, checked: [{ what: 'key', ok: true }, { what: 'model', ok: true }, { what: 'summary', ok: true }] })
    expect(await testProvider(groq, 'wrong', 'openai/gpt-oss-20b', 'summary', provider().fetcher))
      .toEqual({ ok: false, checked: [{ what: 'key', ok: false, error: 'invalid-key' }] })
    expect((await testProvider(groq, KEY, 'gpt-9', 'summary', provider().fetcher)).checked.at(-1)).toEqual({ what: 'model', ok: false, error: 'model-unavailable' })
  })
  it('a chat-only provider passes for summaries and fails for transcription as unsupported', async () => {
    const p = provider({ models: null, audio: false })
    expect((await testProvider(groq, KEY, 'llama', 'summary', p.fetcher)).ok).toBe(true)
    expect(await testProvider(groq, KEY, 'llama', 'transcription', p.fetcher))
      .toEqual({ ok: false, checked: [{ what: 'key', ok: true }, { what: 'transcription', ok: false, error: 'unsupported' }] })
  })
  it('a limit reached is reported as such', async () => {
    const r = await testProvider(groq, KEY, 'm', 'summary', provider({ status: 429, body: 'Rate limit reached' }).fetcher)
    expect(r.checked[0]).toEqual({ what: 'key', ok: false, error: 'rate-limit' })
  })
  it('encodes WAV headers correctly', () => {
    const w = encodeWav(new Int16Array([1, -1, 2]), 16000)
    expect(new TextDecoder().decode(w.slice(0, 4))).toBe('RIFF')
    expect(new DataView(w.buffer).getUint32(24, true)).toBe(16000)
    expect(w.length).toBe(44 + 6)
  })
})

describe('API keys', () => {
  it('are sealed on disk, readable back, and give only a hint', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'keys-')), 'ai-keys.json')
    const keys = createKeyStore({ file, seal: s => 'k:' + Buffer.from(s).toString('base64'), open: s => Buffer.from(s.slice(2), 'base64').toString() })
    keys.set('groq', ` ${KEY} `)
    expect(readFileSync(file, 'utf8')).not.toContain(KEY)
    expect(keys.get('groq')).toBe(KEY)
    expect(keys.hint('groq')).toBe('gsk_…3456')
    keys.remove('groq')
    expect(keys.has('groq')).toBe(false)
  })
})

it('AiError keeps its kind', () => expect(new AiError('rate-limit', 429).kind).toBe('rate-limit'))
