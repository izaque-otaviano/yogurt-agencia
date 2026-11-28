import { describe, expect, it } from 'vitest'
import { aiSettings, DEFAULT_AI, keyIdOf } from '../src/shared/aiProviders'
import { resolve } from '../src/main/cloudAi/providers'

const keys = (k: Record<string, string>) => ({ get: (id: string) => k[id] ?? null })

describe('AI per job', () => {
  it('is local for new and existing installs, and for anything malformed', () => {
    expect(aiSettings(undefined)).toEqual(DEFAULT_AI)
    expect(aiSettings({ transcription: { kind: 'groq' }, summary: { kind: 'custom', providerId: 'gone', model: 'm' } })).toEqual(DEFAULT_AI)
  })
  it('one Groq key serves both jobs', () => {
    const ai = { transcription: { kind: 'groq', model: 'whisper-large-v3-turbo' }, summary: { kind: 'groq', model: 'openai/gpt-oss-20b' } }
    expect(keyIdOf(aiSettings(ai).transcription)).toBe('groq')
    expect(keyIdOf(aiSettings(ai).summary)).toBe('groq')
    const k = keys({ groq: 'gsk_x' })
    expect(resolve(ai, k, 'transcription')).toMatchObject({ kind: 'cloud', key: 'gsk_x', model: 'whisper-large-v3-turbo', endpoint: { baseUrl: 'https://api.groq.com/openai/v1' } })
    expect(resolve(ai, k, 'summary')).toMatchObject({ kind: 'cloud', key: 'gsk_x', model: 'openai/gpt-oss-20b' })
  })
  it('local transcription with a custom provider for summaries', () => {
    const ai = { transcription: { kind: 'local' }, summary: { kind: 'custom', providerId: 'p1', model: 'llama' }, custom: [{ id: 'p1', name: 'Meu provedor', baseUrl: 'https://llm.exemplo.com/v1' }] }
    const k = keys({ p1: 'sk-1' })
    expect(resolve(ai, k, 'transcription')).toEqual({ kind: 'local' })
    expect(resolve(ai, k, 'summary')).toMatchObject({ kind: 'cloud', providerId: 'p1', endpoint: { name: 'Meu provedor' } })
  })
  it('says when the key is missing instead of falling back silently', () => {
    expect(resolve({ summary: { kind: 'groq', model: 'm' } }, keys({}), 'summary')).toEqual({ kind: 'no-key', providerName: 'Groq' })
  })
})
