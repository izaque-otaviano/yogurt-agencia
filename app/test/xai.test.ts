import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createXaiBudget } from '../src/main/cloudAi/budget'
import { xaiTranscribe, ticksToUsd, estimateAudio } from '../src/main/cloudAi/xai'
import { aiSettings, XAI } from '../src/shared/aiProviders'
import { cloudTranscribe } from '../src/main/cloudAi/cloudTranscribe'

const file = () => join(mkdtempSync(join(tmpdir(), 'xai-')), 'usage.json')
const endpoint = { name: 'Grok xAI', baseUrl: XAI.baseUrl }
const audio = { bytes: new Uint8Array([1, 2]), name: 'a.wav', mime: 'audio/wav' }
const response = () => Response.json({ text: 'Oi, tudo bem?', duration: 2, words: [
  { text: 'Oi,', start: 0.25, end: 0.5, speaker: 0 }, { text: 'tudo', start: 0.6, end: 0.9, speaker: 1 },
  { text: 'bem?', start: 1, end: 1.4, speaker: 1 }], usage: { cost_in_usd_ticks: 1234567 } })

describe('xAI STT', () => {
  it('uses /stt, passes key only in header, keeps speakers, timestamps and actual cost', async () => {
    const fetcher = (async (url: string, init: RequestInit) => {
      expect(url).toBe('https://api.x.ai/v1/stt')
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer secret')
      const fields = [...(init.body as FormData).keys()]
      expect(fields.at(-1)).toBe('file')
      expect(fields).toContain('diarize')
      expect(JSON.stringify(fields)).not.toContain('secret')
      return response()
    }) as typeof fetch
    const got = await xaiTranscribe(endpoint, 'secret', XAI.models.transcription[0], audio, { fetcher })
    expect(got.segments.map(x => x.speaker)).toEqual(['Pessoa 1', 'Pessoa 2', 'Pessoa 2'])
    expect(got.segments[0]).toMatchObject({ startMs: 250, endMs: 500 })
    expect(got.costUsd).toBeCloseTo(0.0001234567)
  })
  it('rejects an invalid key without revealing it', async () => {
    const fetcher = (async () => new Response('{"error":{"message":"Invalid API key secret"}}', { status: 401 })) as typeof fetch
    await expect(xaiTranscribe(endpoint, 'secret', XAI.models.transcription[0], audio, { fetcher })).rejects.toMatchObject({ kind: 'invalid-key' })
  })
  it('keeps the original audio untouched and saves track-specific lines after chunking', async () => {
    const saved: Array<{ startMs: number; speaker: string | null; track: string }> = []
    let calls = 0
    const fetcher = (async () => { calls++; return response() }) as typeof fetch
    const sample = new Float32Array(16000)
    await cloudTranscribe('meeting', { them: (async function* () { yield sample; yield sample })(), me: (async function* () { yield sample })() }, {}, {
      provider: { endpoint, key: 'secret', model: XAI.models.transcription[0], maxUploadBytes: 16044, providerId: 'xai' },
      fetcher, save: lines => saved.push(...lines), saved: () => [],
    })
    expect(calls).toBeGreaterThan(2)
    expect(saved.some(x => x.track === 'me' && x.speaker === 'me')).toBe(true)
    expect(saved.some(x => x.track === 'them' && x.speaker === 'Pessoa 1')).toBe(true)
    expect(sample.every(x => x === 0)).toBe(true)
  })
})

describe('xAI spending', () => {
  it('converts ticks and reserves conservatively', () => {
    expect(ticksToUsd(10_000_000_000)).toBe(1)
    expect(estimateAudio(3600)).toBeGreaterThan(0.1)
  })
  it('blocks concurrent calls before either settles', () => {
    const budget = createXaiBudget(file())
    budget.setLimit(0.15)
    const one = budget.reserve('transcription', 0.1)
    expect(() => budget.reserve('summary', 0.1)).toThrow(/local-limit/)
    budget.settle(one, 0.08)
    expect(budget.view().categories.transcription).toBe(0.08)
  })
  it('releases reservations after failure or cancellation and persists the rest', () => {
    const path = file(), budget = createXaiBudget(path)
    const one = budget.reserve('question', 0.5)
    expect(readFileSync(path, 'utf8')).toContain(one)
    budget.release(one)
    expect(budget.view().reserved).toBe(0)
    expect(createXaiBudget(path).view().remaining).toBe(2)
  })
  it('cannot erase an active reservation while clearing local history', () => {
    const budget = createXaiBudget(file())
    const id = budget.reserve('question', 0.5)
    expect(() => budget.clearLocalHistory()).toThrow('requests in progress')
    budget.settle(id, 0.25)
    expect(budget.clearLocalHistory().confirmed).toBe(0)
  })
  it('renews in local calendar month while keeping history', () => {
    let date = new Date(2026, 10, 30)
    const budget = createXaiBudget(file(), () => date)
    budget.settle(budget.reserve('summary', 0.25), 0.2)
    date = new Date(2026, 11, 1)
    expect(budget.view().confirmed).toBe(0)
    expect(budget.view().history).toHaveLength(2)
  })
  it('migrates old AI choices and permits xAI transcription', () => {
    expect(aiSettings({ transcription: { kind: 'xai', model: 'old' }, summary: { kind: 'xai', model: 'grok-3' } }).transcription)
      .toEqual({ kind: 'xai', model: XAI.models.transcription[0] })
    expect(aiSettings({ summary: { kind: 'xai', model: 'grok-3' } }).summary).toEqual({ kind: 'xai', model: 'grok-3' })
  })
})
