import { describe, expect, it } from 'vitest'
import { aiLines } from '../src/renderer/src/components/AiStatusCard'
import { DEFAULT_AI } from '../src/shared/aiProviders'
import type { AiView } from '../src/main/cloudAi/ipc'

const row = (id: string, name: string, selected: boolean) => ({ id, name, bytes: 1, recommended: true, installed: selected, selected })
const view = (o: Partial<AiView> = {}): AiView => ({ settings: DEFAULT_AI, keys: {}, local: { asr: [row('turbo', 'Whisper large-v3-turbo', true)], llm: [row('gemma', 'Gemma 4 E4B', true)] }, firstRun: false, ...o })

describe('the sidebar card says which AI does each job', () => {
  it('local models in use, short names', () => {
    expect(aiLines(view(), undefined).map(l => [l.value, l.ready])).toEqual([['Local · Whisper turbo', true], ['Local · Gemma 4 E4B', true]])
  })
  it('a local model still downloading is on its way, not missing', () => {
    const v = view({ local: { asr: [row('turbo', 'Whisper large-v3-turbo', true)], llm: [row('gemma', 'Gemma 4 E4B', false)] } })
    expect(aiLines(v, { phase: 'ready', fraction: 1, notesDownloading: true, notesFraction: 0.42 })[1]).toMatchObject({ value: 'Local · baixando 42%', ready: false, busy: true })
  })
  it('nothing ready, or a cloud provider without its key: missing, so the card offers to choose', () => {
    const none = view({ local: { asr: [], llm: [] } })
    expect(aiLines(none, { phase: 'ready', fraction: 1 }).every(l => !l.ready && !l.busy)).toBe(true)
    const groq = view({ settings: { ...DEFAULT_AI, summary: { kind: 'groq', model: 'openai/gpt-oss-20b' } } })
    expect(aiLines(groq, undefined)[1]).toMatchObject({ value: 'Groq sem chave', ready: false })
    expect(aiLines({ ...groq, keys: { groq: 'gsk_…1234' } }, undefined)[1]).toMatchObject({ value: 'Groq · gpt-oss-20b', ready: true })
  })
})

import { cardLines } from '../src/renderer/src/components/AiStatusCard'
describe('one provider for everything', () => {
  it('shows one line when both jobs use the same ready provider', () => {
    const groq = view({ settings: { ...DEFAULT_AI, transcription: { kind: 'groq', model: 'whisper-large-v3-turbo' }, summary: { kind: 'groq', model: 'openai/gpt-oss-20b' } }, keys: { groq: 'gsk_…1' } })
    expect(cardLines(groq, undefined)).toEqual([expect.objectContaining({ label: 'Transcrição e resumo', value: 'Groq', ready: true })])
    expect(cardLines(view(), undefined)).toEqual([expect.objectContaining({ label: 'Transcrição e resumo', value: 'Local' })])
  })
  it('keeps two lines when something is missing or the jobs are mixed', () => {
    expect(cardLines(view({ settings: { ...DEFAULT_AI, transcription: { kind: 'groq', model: 'w' }, summary: { kind: 'groq', model: 's' } } }), undefined)).toHaveLength(2)
    expect(cardLines(view({ settings: { ...DEFAULT_AI, summary: { kind: 'groq', model: 's' } }, keys: { groq: 'x' } }), undefined)).toHaveLength(2)
  })
})

describe('xAI (Grok) in the sidebar card', () => {
  it('two lines: the transcription where it is done, Grok for summaries only', async () => {
    const { cardLines } = await import('../src/renderer/src/components/AiStatusCard')
    const view = { settings: { transcription: { kind: 'local' as const }, summary: { kind: 'xai' as const, model: 'grok-3-mini' }, custom: [] }, keys: { xai: 'xai-…1234' },
      local: { asr: [{ id: 'w', name: 'Whisper Small', bytes: 1, selected: true, installed: true, recommended: true }], llm: [] }, firstRun: false }
    const lines = cardLines(view as never, undefined)
    expect(lines.map(l => l.value)).toEqual(['Local · Whisper Small', 'xAI (Grok) · grok-3-mini'])
    expect(lines[1].full).toContain('só resumo')
  })
})
