// Goma: which AI does each job. Transcription and summaries are chosen apart, so the audio can stay on this
// computer (local Whisper) while only the text goes to a cloud model, or the other way round.
// Keys are never here: they live sealed in ai-keys.json (main/cloudAi/keys.ts).
export type AiTask = 'transcription' | 'summary'

export const GROQ = {
  id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1',
  models: {
    transcription: ['whisper-large-v3-turbo', 'whisper-large-v3'],
    summary: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  },
  /** Groq's upload limit on the free plan, with room to spare */
  maxUploadBytes: 24 * 1024 * 1024,
} as const

/**
 * xAI uses its own /stt endpoint for transcription and OpenAI-compatible chat. The models are suggestions:
 * the key's own /models list and the test button say what it can use.
 */
export const XAI = {
  id: 'xai', name: 'xAI (Grok)', baseUrl: 'https://api.x.ai/v1',
  models: { transcription: ['grok-voice-transcribe-2.0'], summary: ['grok-4.7', 'grok-3-mini', 'grok-3'] },
  maxUploadBytes: 24 * 1024 * 1024,
} as const

/** The jobs a built-in provider can do (a custom provider: both, as far as Goma knows; its test says) */
export const providerTasks = (_kind: AiChoice['kind']): readonly AiTask[] => ['transcription', 'summary']

/**
 * A provider the person added. By default an API that follows OpenAI's (chat/completions, audio/transcriptions) at baseUrl.
 * One provider can do both jobs even when its two services live apart (AssemblyAI: transcripts at one address, an
 * OpenAI-style gateway for summaries at another), so a few optional settings say how to talk to it:
 *  - style: how audio is transcribed ('openai' = POST /audio/transcriptions; 'assemblyai' = upload, transcript, poll)
 *  - chatUrl: where summaries go, when not baseUrl
 *  - auth: how the key is sent ('bearer' = "Authorization: Bearer KEY"; 'key' = "Authorization: KEY")
 */
export type CustomProvider = { id: string; name: string; baseUrl: string; style?: 'openai' | 'assemblyai'; chatUrl?: string; auth?: 'bearer' | 'key' }

/** AssemblyAI filled in: transcription with speaker labels, and summaries through its LLM Gateway */
export const ASSEMBLYAI_PRESET = {
  name: 'AssemblyAI', baseUrl: 'https://api.assemblyai.com/v2', chatUrl: 'https://llm-gateway.assemblyai.com/v1',
  style: 'assemblyai' as const, auth: 'key' as const,
  /** the transcription "model" is optional (padrão = AssemblyAI's own default); the gateway's models change often: type any it lists */
  models: { transcription: ['padrão'], summary: ['claude-sonnet-4-5-20250929', 'gpt-5', 'gemini-2.5-flash'] },
} as const

export type AiChoice =
  | { kind: 'local' }
  | { kind: 'groq'; model: string }
  | { kind: 'xai'; model: string }
  | { kind: 'custom'; providerId: string; model: string }

export type AiSettings = { transcription: AiChoice; summary: AiChoice; custom: CustomProvider[] }

export const DEFAULT_AI: AiSettings = { transcription: { kind: 'local' }, summary: { kind: 'local' }, custom: [] }

/** Local unless a valid cloud choice is saved: new and existing installs start local */
export function aiSettings(raw: unknown): AiSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<AiSettings>
  const custom = Array.isArray(r.custom) ? r.custom.filter((p): p is CustomProvider =>
    !!p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.baseUrl === 'string')
    .map((p): CustomProvider => ({ id: p.id, name: p.name, baseUrl: p.baseUrl,
      ...(p.style === 'assemblyai' ? { style: 'assemblyai' as const } : {}),
      ...(typeof p.chatUrl === 'string' && p.chatUrl ? { chatUrl: p.chatUrl } : {}),
      ...(p.auth === 'key' ? { auth: 'key' as const } : {}) })) : []
  const choice = (c: unknown, task: AiTask): AiChoice => {
    const x = c as AiChoice | undefined
    if (x?.kind === 'groq' && typeof x.model === 'string' && x.model) return { kind: 'groq', model: x.model }
    if (x?.kind === 'xai' && typeof x.model === 'string' && x.model) return { kind: 'xai', model: task === 'transcription' ? XAI.models.transcription[0] : x.model }
    if (x?.kind === 'custom' && typeof x.model === 'string' && x.model && custom.some(p => p.id === x.providerId)) return { kind: 'custom', providerId: x.providerId, model: x.model }
    return { kind: 'local' }
  }
  return { transcription: choice(r.transcription, 'transcription'), summary: choice(r.summary, 'summary'), custom }
}

export const isCloud = (c: AiChoice): c is Exclude<AiChoice, { kind: 'local' }> => c.kind !== 'local'
/** The key a choice needs: Groq's one key serves both jobs; xAI has its own; each custom provider has its own */
export const keyIdOf = (c: AiChoice): string | null => (c.kind === 'groq' ? GROQ.id : c.kind === 'xai' ? XAI.id : c.kind === 'custom' ? c.providerId : null)

/** The name to show for a choice's provider */
export function providerNameOf(ai: Pick<AiSettings, 'custom'>, c: AiChoice): string {
  return c.kind === 'local' ? 'Local' : c.kind === 'groq' ? GROQ.name : c.kind === 'xai' ? XAI.name : ai.custom.find(p => p.id === c.providerId)?.name ?? 'API'
}

/** A mixed xAI setup saved by an older install. */
export function xaiPairing(ai: AiSettings): 'local' | 'groq' | null {
  return ai.summary.kind === 'xai' && (ai.transcription.kind === 'local' || ai.transcription.kind === 'groq') ? ai.transcription.kind : null
}

/** What leaves this computer, in words, for the screen */
export function whatIsSent(task: AiTask, c: AiChoice, providerName: string): string {
  if (c.kind === 'local') return task === 'transcription' ? 'Nada sai deste computador: o áudio é transcrito aqui.' : 'Nada sai deste computador: o resumo é feito aqui.'
  return task === 'transcription'
    ? `O áudio gravado de cada reunião vai para ${providerName} depois que ela termina, para virar texto.`
    : `O texto da reunião (transcrição e suas notas) vai para ${providerName} para gerar o resumo e os textos que você pedir.`
}

/** Where "Meu contexto" goes: with the meeting text to the AI that writes summaries and answers Ask */
export function whereMyContextGoes(c: AiChoice, providerName: string): string {
  return c.kind === 'local'
    ? `${whatIsSent('summary', c, providerName)} "Meu contexto" também fica aqui: só a IA local deste computador o lê.`
    : `"Meu contexto" vai para ${providerName} junto com o texto da reunião, em cada resumo e pergunta do Perguntar.`
}

/** One provider for everything: 'local', 'groq' or a custom provider id; null when the jobs are mixed (always with xAI) */
export function sharedProvider(ai: AiSettings): string | null {
  const a = ai.transcription, b = ai.summary
  if (a.kind === 'local' && b.kind === 'local') return 'local'
  if (a.kind === 'groq' && b.kind === 'groq') return GROQ.id
  if (a.kind === 'xai' && b.kind === 'xai') return XAI.id
  if (a.kind === 'custom' && b.kind === 'custom' && a.providerId === b.providerId) return a.providerId
  return null
}
