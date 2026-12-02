// Resolves "who does this job right now" from settings and the sealed keys. Read on every job, so a change in
// Settings applies to the next transcription or summary without restarting.
import { aiSettings, GROQ, keyIdOf, XAI, type AiChoice, type AiSettings, type AiTask } from '../../shared/aiProviders'
import type { KeyStore } from './keys'
import type { ProviderEndpoint } from './openaiCompat'

export type Resolved =
  | { kind: 'local' }
  | { kind: 'cloud'; endpoint: ProviderEndpoint; key: string; model: string; providerId: string; maxUploadBytes: number; pieceMinutes?: number }
  | { kind: 'no-key'; providerName: string }

export function endpointOf(ai: AiSettings, c: AiChoice): (ProviderEndpoint & { id: string }) | null {
  // fake mode only (tests): a stand-in for Groq on this computer
  if (c.kind === 'groq') return { id: GROQ.id, name: GROQ.name, baseUrl: process.env.YOGURT_FAKE === '1' && process.env.YOGURT_FAKE_GROQ_URL ? process.env.YOGURT_FAKE_GROQ_URL : GROQ.baseUrl }
  if (c.kind === 'xai') return { id: XAI.id, name: XAI.name, baseUrl: process.env.YOGURT_FAKE === '1' && process.env.YOGURT_FAKE_XAI_URL ? process.env.YOGURT_FAKE_XAI_URL : XAI.baseUrl }
  if (c.kind === 'custom') { const p = ai.custom.find(x => x.id === c.providerId); return p ? { id: p.id, name: p.name, baseUrl: p.baseUrl, ...(p.chatUrl ? { chatUrl: p.chatUrl } : {}), ...(p.auth ? { auth: p.auth } : {}), ...(p.style ? { style: p.style } : {}) } : null }
  return null
}

export function resolve(rawAi: unknown, keys: Pick<KeyStore, 'get'>, task: AiTask): Resolved {
  const ai = aiSettings(rawAi)
  const c = ai[task]
  if (c.kind === 'local') return { kind: 'local' }
  const endpoint = endpointOf(ai, c)
  if (!endpoint) return { kind: 'local' }
  const key = keys.get(keyIdOf(c)!)
  if (!key) return { kind: 'no-key', providerName: endpoint.name }
  // a custom provider's upload limit isn't known: OpenAI's own is 25 MB, so pieces stay under it
  // AssemblyAI takes long files and keeps the same speaker name through one: pieces of half an hour, not ten minutes
  const long = endpoint.style === 'assemblyai'
  return { kind: 'cloud', endpoint, key, model: c.model, providerId: endpoint.id, ...(long ? { pieceMinutes: 30 } : {}), maxUploadBytes: c.kind === 'groq' ? GROQ.maxUploadBytes : c.kind === 'xai' ? XAI.maxUploadBytes : long ? 200 * 1024 * 1024 : 24 * 1024 * 1024 }
}
