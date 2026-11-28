import { describe, expect, it } from 'vitest'
import { aiSettings, DEFAULT_AI, keyIdOf, providerNameOf, providerTasks, sharedProvider, XAI, xaiPairing } from '../src/shared/aiProviders'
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

describe('xAI (Grok): summaries and chat only', () => {
  it('resolves to api.x.ai with its own key, for summaries', () => {
    const ai = { transcription: { kind: 'local' }, summary: { kind: 'xai', model: 'grok-3-mini' } }
    expect(keyIdOf(aiSettings(ai).summary)).toBe('xai')
    expect(resolve(ai, keys({ xai: 'xai-1' }), 'summary')).toMatchObject({ kind: 'cloud', key: 'xai-1', model: 'grok-3-mini', providerId: 'xai', endpoint: { baseUrl: 'https://api.x.ai/v1', name: 'xAI (Grok)' } })
    expect(resolve(ai, keys({}), 'summary')).toEqual({ kind: 'no-key', providerName: 'xAI (Grok)' })
    expect(providerNameOf(aiSettings(ai), aiSettings(ai).summary)).toBe('xAI (Grok)')
  })
  it('has no transcription: a saved xAI transcription choice is local, and no audio is ever resolved to it', () => {
    expect(providerTasks('xai')).toEqual(['summary'])
    expect(providerTasks('groq')).toContain('transcription')
    expect(XAI.models).not.toHaveProperty('transcription')
    const wrong = { transcription: { kind: 'xai', model: 'grok-3' }, summary: { kind: 'xai', model: 'grok-3' } }
    expect(aiSettings(wrong).transcription).toEqual({ kind: 'local' })
    expect(resolve(wrong, keys({ xai: 'xai-1' }), 'transcription')).toEqual({ kind: 'local' })
  })
  it('Grok summaries pair with Local or Groq transcription; never "one provider for everything"', () => {
    const local = aiSettings({ transcription: { kind: 'local' }, summary: { kind: 'xai', model: 'grok-3' } })
    const groq = aiSettings({ transcription: { kind: 'groq', model: 'whisper-large-v3-turbo' }, summary: { kind: 'xai', model: 'grok-3' } })
    expect(xaiPairing(local)).toBe('local')
    expect(xaiPairing(groq)).toBe('groq')
    expect(sharedProvider(local)).toBe(null)
    expect(sharedProvider(groq)).toBe(null)
    expect(xaiPairing(aiSettings({ transcription: { kind: 'groq', model: 'w' }, summary: { kind: 'groq', model: 'm' } }))).toBe(null)
  })
})
