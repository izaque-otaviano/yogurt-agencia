import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONSENT_TIMEOUT_MS, createRecordingConsent } from '../src/main/mcp/recordingConsent'
import { recordingConsentLabels } from '../src/shared/recordingConsentLabels'

afterEach(() => { vi.useRealTimers() })

describe('an AI app asking to record', () => {
  it('Allow starts it, Deny or an error does not', async () => {
    expect(await createRecordingConsent(async () => true)()).toBe(true)
    expect(await createRecordingConsent(async () => false)()).toBe(false)
    expect(await createRecordingConsent(async () => { throw new Error('no window') })()).toBe(false)
  })
  it('no answer in 30 seconds is a no, and the question is closed', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const asked = createRecordingConsent((s) => { signal = s; return new Promise(() => {}) })()
    await vi.advanceTimersByTimeAsync(CONSENT_TIMEOUT_MS - 1)
    expect(signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await asked).toBe(false)
    expect(signal?.aborted).toBe(true)
    expect(CONSENT_TIMEOUT_MS).toBe(30_000)
  })
  it('two asks at once share one question; the next ask is a new one', async () => {
    let n = 0
    const confirm = createRecordingConsent(async () => { n++; return true })
    expect(await Promise.all([confirm(), confirm()])).toEqual([true, true])
    expect(n).toBe(1)
    await confirm()
    expect(n).toBe(2)
  })
  it('asks in Portuguese with Permitir and Recusar', () => {
    expect(recordingConsentLabels('pt-BR')).toMatchObject({ message: 'Um app de IA quer começar a gravar. Permitir?', allow: 'Permitir', deny: 'Recusar' })
    expect(recordingConsentLabels('en')).toMatchObject({ allow: 'Allow', deny: 'Deny' })
  })
})
