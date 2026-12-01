import { language } from './i18n'

/** Goma: the question asked before an AI app starts a recording (pt-BR first, English as the fallback) */
const labels = {
  en: {
    message: 'An AI app wants to start recording. Allow?',
    detail: 'Goma will record the microphone and the call’s sound on this computer. Everyone in the call should know they are being recorded. With no answer in 30 seconds, the recording is refused.',
    allow: 'Allow', deny: 'Deny',
  },
  'pt-BR': {
    message: 'Um app de IA quer começar a gravar. Permitir?',
    detail: 'O Goma vai gravar o microfone e o som da chamada neste computador. Todos na chamada devem saber que estão sendo gravados. Sem resposta em 30 segundos, a gravação é recusada.',
    allow: 'Permitir', deny: 'Recusar',
  },
}
export function recordingConsentLabels(lang: string = language()) { return labels[lang === 'pt-BR' ? 'pt-BR' : 'en'] }
