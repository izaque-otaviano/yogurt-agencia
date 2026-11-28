// Yogurt Agência: which AI does each job. Transcription and summaries are chosen apart, so the audio can stay on this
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

/** A provider the person added: any API that follows OpenAI's (chat/completions, audio/transcriptions) */
export type CustomProvider = { id: string; name: string; baseUrl: string }

export type AiChoice =
  | { kind: 'local' }
  | { kind: 'groq'; model: string }
  | { kind: 'custom'; providerId: string; model: string }

export type AiSettings = { transcription: AiChoice; summary: AiChoice; custom: CustomProvider[] }

export const DEFAULT_AI: AiSettings = { transcription: { kind: 'local' }, summary: { kind: 'local' }, custom: [] }

/** Local unless a valid cloud choice is saved: new and existing installs start local */
export function aiSettings(raw: unknown): AiSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<AiSettings>
  const custom = Array.isArray(r.custom) ? r.custom.filter((p): p is CustomProvider =>
    !!p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.baseUrl === 'string') : []
  const choice = (c: unknown): AiChoice => {
    const x = c as AiChoice | undefined
    if (x?.kind === 'groq' && typeof x.model === 'string' && x.model) return { kind: 'groq', model: x.model }
    if (x?.kind === 'custom' && typeof x.model === 'string' && x.model && custom.some(p => p.id === x.providerId)) return { kind: 'custom', providerId: x.providerId, model: x.model }
    return { kind: 'local' }
  }
  return { transcription: choice(r.transcription), summary: choice(r.summary), custom }
}

export const isCloud = (c: AiChoice): c is Exclude<AiChoice, { kind: 'local' }> => c.kind !== 'local'
/** The key a choice needs: Groq's one key serves both jobs; each custom provider has its own */
export const keyIdOf = (c: AiChoice): string | null => (c.kind === 'groq' ? GROQ.id : c.kind === 'custom' ? c.providerId : null)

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

/** One provider for everything: 'local', 'groq' or a custom provider id; null when the jobs are mixed */
export function sharedProvider(ai: AiSettings): string | null {
  const a = ai.transcription, b = ai.summary
  if (a.kind === 'local' && b.kind === 'local') return 'local'
  if (a.kind === 'groq' && b.kind === 'groq') return GROQ.id
  if (a.kind === 'custom' && b.kind === 'custom' && a.providerId === b.providerId) return a.providerId
  return null
}
