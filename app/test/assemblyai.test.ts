import { describe, expect, it, vi } from 'vitest'
import { assemblyaiCheck, assemblyaiTranscribe, linesOf, speakerNames } from '../src/main/cloudAi/assemblyai'
import { chat, testProvider, transcribe, type ProviderEndpoint } from '../src/main/cloudAi/openaiCompat'
import { resolve } from '../src/main/cloudAi/providers'
import { aiSettings, ASSEMBLYAI_PRESET } from '../src/shared/aiProviders'

const P: ProviderEndpoint = { name: 'AssemblyAI', baseUrl: ASSEMBLYAI_PRESET.baseUrl, chatUrl: ASSEMBLYAI_PRESET.chatUrl, style: 'assemblyai', auth: 'key' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** a stand-in AssemblyAI: records every request; the transcript is ready on the second poll */
function fake(opts: { status?: 'completed' | 'error'; polls?: number } = {}) {
  const seen: Array<{ method: string; url: string; auth: string | null; body: string | null }> = []
  let polls = 0
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url), method = init?.method ?? 'GET'
    const h = new Headers(init?.headers)
    seen.push({ method, url: u, auth: h.get('authorization'), body: typeof init?.body === 'string' ? init.body : null })
    if (u.endsWith('/upload')) return json({ upload_url: 'https://cdn.example/upload/abc' })
    if (u.endsWith('/transcript') && method === 'POST') return json({ id: 'tr-123456', status: 'queued' })
    if (u.endsWith('/transcript/tr-123456') && method === 'DELETE') return json({ id: 'tr-123456' })
    if (u.endsWith('/transcript/tr-123456')) {
      polls++
      if (polls < (opts.polls ?? 2)) return json({ status: 'processing' })
      if (opts.status === 'error') return json({ status: 'error', error: 'boom' })
      return json({ status: 'completed', text: 'Olá. Combinado.', audio_duration: 12, utterances: [
        { speaker: 'B', start: 500, end: 2500, text: 'Olá.' }, { speaker: 'A', start: 3000, end: 5000, text: 'Combinado.' }, { speaker: 'B', start: 6000, end: 7000, text: 'Fechado.' }] })
    }
    return json({}, 404)
  })
  return { f: f as unknown as typeof fetch, seen }
}
const fastSleep = () => vi.useFakeTimers({ shouldAdvanceTime: true })

describe('AssemblyAI as a provider', () => {
  it('upload, create, poll, read, then delete; the key goes bare and speakers are named in order', async () => {
    fastSleep()
    try {
      const { f, seen } = fake()
      const run = assemblyaiTranscribe(P, 'KEY123', 'padrão', { bytes: new Uint8Array(10), name: 'a.wav', mime: 'audio/wav' }, { fetcher: f, language: 'pt' })
      await vi.advanceTimersByTimeAsync(10_000)
      const got = await run
      expect(got.segments).toEqual([
        { text: 'Olá.', startMs: 500, endMs: 2500, speaker: 'Pessoa 1' },
        { text: 'Combinado.', startMs: 3000, endMs: 5000, speaker: 'Pessoa 2' },
        { text: 'Fechado.', startMs: 6000, endMs: 7000, speaker: 'Pessoa 1' }])
      expect(seen.every(r => r.auth === 'KEY123')).toBe(true)   // never "Bearer KEY123"
      const create = JSON.parse(seen.find(r => r.url.endsWith('/transcript') && r.method === 'POST')!.body!)
      expect(create).toMatchObject({ audio_url: 'https://cdn.example/upload/abc', speaker_labels: true, language_code: 'pt' })
      expect(create).not.toHaveProperty('speech_model')       // "padrão": AssemblyAI's own default
      await vi.advanceTimersByTimeAsync(50)
      expect(seen.at(-1)).toMatchObject({ method: 'DELETE' })  // nothing is left at the provider
    } finally { vi.useRealTimers() }
  })

  it('a model typed by the person is sent; no language means detection', async () => {
    fastSleep()
    try {
      const { f, seen } = fake({ polls: 1 })
      const run = assemblyaiTranscribe(P, 'k', 'universal', { bytes: new Uint8Array(1), name: 'a.wav', mime: 'audio/wav' }, { fetcher: f })
      await vi.advanceTimersByTimeAsync(5000)
      await run
      expect(JSON.parse(seen.find(r => r.url.endsWith('/transcript') && r.method === 'POST')!.body!)).toMatchObject({ speech_model: 'universal', language_detection: true })
    } finally { vi.useRealTimers() }
  })

  it('a failed transcript is an error with the reason kind, and is still deleted', async () => {
    fastSleep()
    try {
      const { f, seen } = fake({ status: 'error', polls: 1 })
      const run = assemblyaiTranscribe(P, 'k', 'padrão', { bytes: new Uint8Array(1), name: 'a.wav', mime: 'audio/wav' }, { fetcher: f })
      const expectation = expect(run).rejects.toMatchObject({ kind: 'server' })
      await vi.advanceTimersByTimeAsync(5000)
      await expectation
      await vi.advanceTimersByTimeAsync(50)
      expect(seen.at(-1)).toMatchObject({ method: 'DELETE' })
    } finally { vi.useRealTimers() }
  })

  it('transcribe() sends an assemblyai-style provider through this flow, not /audio/transcriptions', async () => {
    fastSleep()
    try {
      const { f, seen } = fake({ polls: 1 })
      const run = transcribe(P, 'k', 'padrão', { bytes: new Uint8Array(1), name: 'a.wav', mime: 'audio/wav' }, { fetcher: f })
      await vi.advanceTimersByTimeAsync(5000)
      await run
      expect(seen.some(r => r.url.includes('/audio/transcriptions'))).toBe(false)
      expect(seen[0].url).toBe('https://api.assemblyai.com/v2/upload')
    } finally { vi.useRealTimers() }
  })

  it('without speaker turns the text is one line; the speaker names follow first appearance', () => {
    expect(linesOf({ text: 'Só texto', audio_duration: 4 }).segments).toEqual([{ text: 'Só texto', startMs: 0, endMs: 4000 }])
    const name = speakerNames([]); expect([name('Z'), name('Y'), name('Z')]).toEqual(['Pessoa 1', 'Pessoa 2', 'Pessoa 1'])
  })

  it('the test of transcription checks the key and the upload and creates no transcript', async () => {
    const { f, seen } = fake()
    const r = await testProvider(P, 'k', 'padrão', 'transcription', f)
    expect(r.ok).toBe(true)
    expect(seen.map(x => x.method + ' ' + x.url)).toEqual(['POST https://api.assemblyai.com/v2/upload'])
    const bad = await testProvider(P, 'k', 'padrão', 'transcription', (async () => json({ error: 'Invalid' }, 401)) as unknown as typeof fetch)
    expect(bad).toMatchObject({ ok: false, checked: [{ what: 'key', ok: false, error: 'invalid-key' }] })
    await expect(assemblyaiCheck(P, 'k', (async () => json({}, 200)) as unknown as typeof fetch)).rejects.toMatchObject({ kind: 'unsupported' })
  })
})

describe('one provider for both jobs, the summary at its own address', () => {
  it('the summary goes to chatUrl with the bare key; a provider without chatUrl uses baseUrl with Bearer', async () => {
    const calls: Array<{ url: string; auth: string | null }> = []
    const f = (async (url: string, init?: RequestInit) => { calls.push({ url, auth: new Headers(init?.headers).get('authorization') }); return json({ choices: [{ message: { content: 'ok' } }] }) }) as unknown as typeof fetch
    await chat(P, 'KEY', 'claude-sonnet-4-5-20250929', [{ role: 'user', content: 'oi' }], { fetcher: f })
    await chat({ name: 'X', baseUrl: 'https://api.example.com/v1' }, 'KEY', 'm', [{ role: 'user', content: 'oi' }], { fetcher: f })
    expect(calls).toEqual([
      { url: 'https://llm-gateway.assemblyai.com/v1/chat/completions', auth: 'KEY' },
      { url: 'https://api.example.com/v1/chat/completions', auth: 'Bearer KEY' }])
  })

  it('the summary test passes when the gateway answers and does not call the model missing when its list is empty', async () => {
    const f = (async (url: string) => (String(url).endsWith('/models') ? json({ data: [] }) : json({ choices: [{ message: { content: 'ok' } }] }))) as unknown as typeof fetch
    expect(await testProvider(P, 'k', 'qualquer-modelo', 'summary', f)).toMatchObject({ ok: true })
  })

  it('settings keep style, chatUrl and auth; a plain provider stays plain; the pieces are longer for AssemblyAI', () => {
    const ai = aiSettings({ custom: [
      { id: 'a', name: 'AssemblyAI', baseUrl: P.baseUrl, chatUrl: P.chatUrl, style: 'assemblyai', auth: 'key' },
      { id: 'b', name: 'Outro', baseUrl: 'https://api.example.com/v1', style: 'weird', auth: 'x' }],
      transcription: { kind: 'custom', providerId: 'a', model: 'padrão' }, summary: { kind: 'custom', providerId: 'a', model: 'gpt-5' } })
    expect(ai.custom[0]).toEqual({ id: 'a', name: 'AssemblyAI', baseUrl: P.baseUrl, chatUrl: P.chatUrl, style: 'assemblyai', auth: 'key' })
    expect(ai.custom[1]).toEqual({ id: 'b', name: 'Outro', baseUrl: 'https://api.example.com/v1' })
    const keys = { get: () => 'KEY' }
    expect(resolve(ai, keys, 'transcription')).toMatchObject({ kind: 'cloud', pieceMinutes: 30, endpoint: { style: 'assemblyai', auth: 'key', chatUrl: P.chatUrl } })
    expect(resolve(ai, keys, 'summary')).toMatchObject({ kind: 'cloud', endpoint: { chatUrl: P.chatUrl } })
  })
})

describe('a refusal says why, and the chat asks again with the plainest body', () => {
  const ok = () => json({ choices: [{ message: { content: 'ok' } }] })
  it('a 400 to temperature/max_tokens is retried with only model and messages', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const f = (async (_u: string, init?: RequestInit) => { const b = JSON.parse(String(init?.body)); bodies.push(b); return 'temperature' in b ? json({ error: { message: 'temperature is not supported for this model' } }, 400) : ok() }) as unknown as typeof fetch
    expect(await chat(P, 'KEY', 'gpt-5', [{ role: 'user', content: 'oi' }], { fetcher: f, maxTokens: 5 })).toBe('ok')
    expect(bodies).toHaveLength(2)
    expect(bodies[1]).toEqual({ model: 'gpt-5', messages: [{ role: 'user', content: 'oi' }] })
  })
  it('a refusal that stays comes back with the provider\'s words, and never with the key', async () => {
    const KEY = 'sk-super-secret-123'
    const f = (async (u: string) => (String(u).endsWith('/models') ? json({ data: [] }) : json({ error: { message: `model not allowed for key ${KEY}. Bearer ${KEY}` } }, 400))) as unknown as typeof fetch
    const r = await testProvider(P, KEY, 'x', 'summary', f)
    const bad = r.checked.find(c => !c.ok)!
    expect(bad).toMatchObject({ what: 'summary', ok: false, error: 'server' })
    expect(bad.reason).toMatch(/^HTTP 400: model not allowed/)
    expect(JSON.stringify(r)).not.toContain(KEY)
  })
})
