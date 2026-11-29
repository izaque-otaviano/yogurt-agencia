import { describe, expect, it } from 'vitest'
import { cloudTranscribe, echoOf, pieceSamples, pieces, quietCut } from '../src/main/cloudAi/cloudTranscribe'

const RATE = 16000
async function* audio(seconds: number, loud = (s: number) => Math.sin(s / 3) * 0.5): AsyncGenerator<Float32Array> {
  // one second at a time, like the decoder
  for (let s = 0; s < seconds; s++) { const f = new Float32Array(RATE); for (let i = 0; i < RATE; i++) f[i] = loud(s * RATE + i); yield f }
}

describe('cloud transcription of a saved recording', () => {
  it('pieces stay under the upload limit and cover the recording in order', async () => {
    const max = pieceSamples(2 * 60 * RATE * 2 + 44) // two minutes
    expect(max).toBe(2 * 60 * RATE)
    const got: Array<{ startMs: number; len: number }> = []
    for await (const p of pieces(audio(300), max)) got.push({ startMs: p.startMs, len: p.samples.length })
    expect(got.every(p => p.len <= max)).toBe(true)
    for (let i = 1; i < got.length; i++) {
      const previousEnd = got[i - 1].startMs + got[i - 1].len * 1000 / RATE
      expect(got[i].startMs).toBeLessThanOrEqual(previousEnd)
      expect(previousEnd - got[i].startMs).toBeLessThanOrEqual(500)
    }
    expect(got.at(-1)!.startMs + got.at(-1)!.len * 1000 / RATE).toBe(300_000)
  })
  it('starts after the saved transcript (a retry never sends what is already transcribed)', async () => {
    const first = (await pieces(audio(30), 60 * RATE, 12_000).next()).value!
    expect(first.startMs).toBe(12_000)
    expect(first.samples.length).toBe(18 * RATE)
  })
  it('cuts at the quietest moment near the limit', () => {
    const buf = new Int16Array(10 * RATE).fill(8000)
    buf.fill(0, 8 * RATE, 8 * RATE + RATE / 10)
    const cut = quietCut(buf, buf.length)
    expect(cut).toBeGreaterThan(8 * RATE); expect(cut).toBeLessThan(8 * RATE + RATE / 10)
  })
  it('tells the mic echo of the other side from real speech', () => {
    const theirs = [{ startMs: 1000, endMs: 4000, text: 'Gostei muito dessa versão da home' }]
    expect(echoOf({ startMs: 1200, endMs: 4100, text: 'gostei muito dessa versão da home' }, theirs)).toBe(true)
    expect(echoOf({ startMs: 1200, endMs: 4100, text: 'então fica aprovada a versão dois' }, theirs)).toBe(false)
    expect(echoOf({ startMs: 60000, endMs: 62000, text: 'gostei muito dessa versão da home' }, theirs)).toBe(false)
  })
  it('saves each piece as it comes back, with times in the recording, both tracks, echo hidden and silence guesses dropped', async () => {
    const saved: Array<{ track: 'me' | 'them'; startMs: number; endMs: number; text: string; hidden?: boolean }> = []
    let calls = 0
    const fetcher = (async (_u: string, init?: RequestInit) => {
      const name = ((init?.body as FormData).get('file') as File).name
      calls++
      const them = name.startsWith('them')
      return Response.json({ text: 'x', segments: them
        ? [{ start: 1, end: 3, text: ' Gostei muito dessa versão da home ' }, { start: 20, end: 21, text: 'Obrigado.', no_speech_prob: 0.6 }, { start: 25, end: 26, text: 'Obrigado.', no_speech_prob: 0.05 }]
        : [{ start: 1.2, end: 3.1, text: 'gostei muito dessa versão da home' }, { start: 5, end: 7, text: 'Então fica aprovada' }] })
    }) as unknown as typeof fetch
    const ok = await cloudTranscribe('m1', { me: audio(30), them: audio(30) }, {}, {
      provider: { endpoint: { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' }, key: 'k', model: 'whisper-large-v3-turbo', maxUploadBytes: 24 * 1024 * 1024 },
      save: lines => saved.push(...lines), saved: () => saved, fetcher,
    })
    expect(ok).toBe(true); expect(calls).toBe(2)
    expect(saved).toEqual([
      expect.objectContaining({ track: 'them', startMs: 1000, endMs: 3000, text: 'Gostei muito dessa versão da home', speaker: null }),
      // a real thank you (clearly speech) stays; the same words over silence went
      expect.objectContaining({ track: 'them', startMs: 25000, text: 'Obrigado.' }),
      expect.objectContaining({ track: 'me', startMs: 1200, hidden: true, echoConfident: true }),
      expect.objectContaining({ track: 'me', startMs: 5000, endMs: 7000, text: 'Então fica aprovada', speaker: 'me' }),
    ])
  })
  it('a dropped connection stops at a piece with the earlier pieces saved, and the retry goes on from there', async () => {
    const saved: Array<{ track: 'me' | 'them'; startMs: number; endMs: number; text: string }> = []
    let n = 0
    const flaky = (async () => { if (++n === 2) throw new TypeError('fetch failed'); return Response.json({ text: 'x', segments: [{ start: 0, end: 2, text: `parte ${n}` }] }) }) as unknown as typeof fetch
    const provider = { endpoint: { name: 'Groq', baseUrl: 'https://x/v1' }, key: 'k', model: 'w', maxUploadBytes: 60 * RATE * 2 + 44 }
    await expect(cloudTranscribe('m1', { them: audio(150) }, {}, { provider, save: l => saved.push(...l), saved: () => saved, fetcher: flaky })).rejects.toMatchObject({ kind: 'offline' })
    expect(saved.map(s => s.text)).toEqual(['parte 1'])
    const fromMs = { them: Math.max(...saved.map(s => s.endMs)) }
    expect(await cloudTranscribe('m1', { them: audio(150) }, fromMs, { provider, save: l => saved.push(...l), saved: () => saved, fetcher: flaky })).toBe(true)
    expect(saved[1].startMs).toBeGreaterThanOrEqual(fromMs.them)
  })
})
