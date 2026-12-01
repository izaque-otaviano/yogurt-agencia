// Goma: the words for a meeting's processing status (shared/processingStatus.ts), in the {en, pt-BR} table pattern.
import { language } from '../../shared/i18n'
import { percentOf, type FailureAction, type FailureReason, type ProcessingStatus } from '../../shared/processingStatus'

type Lang = 'en' | 'pt-BR'
const labels = {
  en: {
    recording: 'Recording', preparing: 'Preparing audio', transcribing: 'Transcribing', summarizing: 'Writing the summary',
    loadingModel: 'Loading the AI model', done: 'Ready',
    waitTranscriptionModel: 'Waiting for the transcription model to download', waitSummaryModel: 'Waiting for the summary model to download',
    waitRecording: 'Waiting for the recording to end', queueNext: 'In line (next up)', queueOne: 'In line (1 meeting before)', queueMany: 'In line ({n} meetings before)',
    failedTranscription: "The transcription didn't finish", failedSummary: "The summary wasn't written", failedAudio: 'No audio to transcribe',
    keepTranscription: 'The recording and what was already transcribed are saved.', keepSummary: 'The transcript is saved.',
    part: 'part {i} of {n}', pieces: 'piece {i} of {n}', local: 'on this computer', cloud: 'via {name}',
    etaUnderMinute: 'less than 1 min left', etaMinutes: 'about {n} min left', etaHours: 'about {h} h {m} min left',
    chipTranscribing: 'Transcribing', chipSummarizing: 'Writing summary', chipFailed: 'Failed', chipQueue: 'In line', chipWaiting: 'Waiting', chipPreparing: 'Preparing audio',
    statusLabel: 'Processing status',
    action: { 'retry-transcription': 'Try again', 'retry-summary': 'Try again', 'open-ai-models': 'Open AI models', 'audio-check': 'Audio check' } as Record<FailureAction, string>,
    reason: {
      'invalid-key': 'The provider refused the API key.', 'model-unavailable': "The chosen model isn't available at the provider.",
      unsupported: "The provider doesn't offer this.", 'rate-limit': "The provider's usage limit was reached. Wait a little and try again.",
      'too-large': "The audio is over the provider's size limit.", offline: "Couldn't reach the provider. Check the internet connection.",
      'bad-url': "The provider's address isn't valid.", server: 'The provider answered with an error.',
      'local-limit': 'The monthly limit you set for xAI was reached.', 'no-credits': 'Your xAI account has no credits left.', 'xai-limit': "xAI's spending limit was reached.",
      'no-audio': 'No audio was recorded in this meeting. Check that the microphone and call audio are allowed.',
      'model-missing': "The AI model isn't on this computer yet.", incomplete: 'The transcription stopped before the end of the audio.',
      unknown: 'Something went wrong.',
    } as Record<FailureReason, string>,
  },
  'pt-BR': {
    recording: 'Gravando', preparing: 'Preparando o áudio', transcribing: 'Transcrevendo', summarizing: 'Escrevendo o resumo',
    loadingModel: 'Carregando o modelo de IA', done: 'Pronto',
    waitTranscriptionModel: 'Aguardando o modelo de transcrição baixar', waitSummaryModel: 'Aguardando o modelo de resumo baixar',
    waitRecording: 'Aguardando a gravação terminar', queueNext: 'Na fila (é a próxima)', queueOne: 'Na fila (1 reunião antes)', queueMany: 'Na fila ({n} reuniões antes)',
    failedTranscription: 'A transcrição não terminou', failedSummary: 'O resumo não foi escrito', failedAudio: 'Sem áudio para transcrever',
    keepTranscription: 'A gravação e o que já foi transcrito estão salvos.', keepSummary: 'A transcrição está salva.',
    part: 'parte {i} de {n}', pieces: 'trecho {i} de {n}', local: 'no computador', cloud: 'via {name}',
    etaUnderMinute: 'menos de 1 min restante', etaMinutes: 'cerca de {n} min restantes', etaHours: 'cerca de {h} h {m} min restantes',
    chipTranscribing: 'Transcrevendo', chipSummarizing: 'Escrevendo resumo', chipFailed: 'Falhou', chipQueue: 'Na fila', chipWaiting: 'Aguardando', chipPreparing: 'Preparando áudio',
    statusLabel: 'Status do processamento',
    action: { 'retry-transcription': 'Tentar de novo', 'retry-summary': 'Tentar de novo', 'open-ai-models': 'Abrir Modelos de IA', 'audio-check': 'Diagnóstico do áudio' } as Record<FailureAction, string>,
    reason: {
      'invalid-key': 'O provedor recusou a chave da API.', 'model-unavailable': 'O modelo escolhido não está disponível no provedor.',
      unsupported: 'O provedor não oferece esse recurso.', 'rate-limit': 'O limite de uso do provedor foi atingido. Espere um pouco e tente de novo.',
      'too-large': 'O áudio passou do limite de tamanho do provedor.', offline: 'Sem conexão com o provedor. Confira a internet.',
      'bad-url': 'O endereço do provedor não é válido.', server: 'O provedor respondeu com erro.',
      'local-limit': 'O limite mensal que você definiu para a xAI foi atingido.', 'no-credits': 'Sua conta na xAI está sem créditos.', 'xai-limit': 'O limite de gastos da xAI foi atingido.',
      'no-audio': 'Nenhum áudio foi gravado nesta reunião. Confira se o microfone e o áudio das chamadas estão permitidos.',
      'model-missing': 'O modelo de IA ainda não está neste computador.', incomplete: 'A transcrição parou antes do fim do áudio.',
      unknown: 'Algo deu errado.',
    } as Record<FailureReason, string>,
  },
}
const pick = (lang?: Lang) => labels[(lang ?? (language() === 'pt-BR' ? 'pt-BR' : 'en'))]
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))

export function etaText(ms: number | null | undefined, lang?: Lang): string | undefined {
  if (ms == null || !Number.isFinite(ms)) return undefined
  const l = pick(lang)
  if (ms < 60_000) return l.etaUnderMinute
  const min = Math.round(ms / 60_000)
  return min < 60 ? fill(l.etaMinutes, { n: min }) : fill(l.etaHours, { h: Math.floor(min / 60), m: min % 60 })
}

export type ProcessingText = {
  tone: 'busy' | 'waiting' | 'failed' | 'done'
  title: string
  /** what else is known: the part, the engine, the time left */
  details: string[]
  percent?: number
  reason?: string
  action?: { kind: FailureAction; label: string }
  /** the short form for a meeting row */
  chip: string
}

/** The words for a status. now: the ETA counts down from when it was measured */
export function describeProcessing(s: ProcessingStatus, o: { lang?: Lang; now?: number } = {}): ProcessingText {
  const l = pick(o.lang)
  const percent = percentOf(s)
  const engine = s.engine ? (s.engine.kind === 'local' ? l.local : fill(l.cloud, { name: s.engine.name })) : undefined
  const left = s.etaMs != null ? etaText(Math.max(0, s.etaMs - Math.max(0, (o.now ?? s.updatedAt) - s.updatedAt)), o.lang) : undefined
  const details = (xs: Array<string | undefined | false>) => xs.filter((x): x is string => !!x)
  switch (s.stage) {
    case 'recording': return { tone: 'busy', title: l.recording, details: [], chip: l.recording }
    case 'preparing': return { tone: 'busy', title: l.preparing, details: [], chip: l.chipPreparing }
    case 'waiting': {
      const w = s.wait
      const title = !w ? l.chipWaiting : w.reason === 'recording' ? l.waitRecording : w.reason === 'model-download' ? (w.for === 'summary' ? l.waitSummaryModel : l.waitTranscriptionModel)
        : w.ahead === 0 ? l.queueNext : w.ahead === 1 ? l.queueOne : fill(l.queueMany, { n: w.ahead })
      return { tone: 'waiting', title, details: [], chip: w?.reason === 'queue' ? l.chipQueue : l.chipWaiting }
    }
    case 'transcribing': {
      // the piece on its way now (a long recording goes in several)
      const p = s.pieces?.total && s.pieces.total > 1 ? fill(l.pieces, { i: Math.min(s.pieces.done + 1, s.pieces.total), n: s.pieces.total }) : undefined
      return { tone: 'busy', title: percent !== undefined ? `${l.transcribing} · ${percent}%` : l.transcribing, details: details([p, engine, left]), percent,
        chip: percent !== undefined ? `${l.chipTranscribing} ${percent}%` : l.chipTranscribing }
    }
    case 'summarizing': {
      const part = s.part && s.part.of > 1 ? fill(l.part, { i: s.part.part, n: s.part.of }) : undefined
      return { tone: 'busy', title: s.loading ? l.loadingModel : l.summarizing, details: details([part, engine, left]), percent, chip: l.chipSummarizing }
    }
    case 'done': return { tone: 'done', title: l.done, details: [], chip: l.done }
    case 'failed': {
      const f = s.failure ?? { stage: 'transcription', reason: 'unknown', action: 'retry-transcription' }
      const title = f.stage === 'audio' ? l.failedAudio : f.stage === 'summary' ? l.failedSummary : l.failedTranscription
      const keep = f.stage === 'summary' ? l.keepSummary : f.stage === 'transcription' ? l.keepTranscription : ''
      return { tone: 'failed', title, details: details([engine]), reason: [l.reason[f.reason] ?? l.reason.unknown, keep].filter(Boolean).join(' '),
        action: { kind: f.action, label: l.action[f.action] }, chip: l.chipFailed }
    }
  }
}

export const processingLabels = () => pick()
