import { language } from '../../shared/i18n'

const labels = {
  en: {
    askField: 'Ask about this meeting', joinMeet: 'Join Meet', joinCall: 'Join the call', actions: 'Meeting actions',
    recording: 'Recording', paused: 'Paused', ready: 'Ready to record', record: 'Record', recipes: 'Recipes',
    writingSummary: 'Writing the summary…', noTranscript: 'No transcript yet', noAudio: 'No audio kept for this meeting',
    trashedHint: 'Restore it to edit or record again.', findInTranscript: 'Search the transcript',
  },
  'pt-BR': {
    askField: 'Pergunte sobre esta reunião', joinMeet: 'Entrar no Meet', joinCall: 'Entrar na chamada', actions: 'Ações da reunião',
    recording: 'Gravando', paused: 'Pausada', ready: 'Pronta para gravar', record: 'Gravar', recipes: 'Receitas',
    writingSummary: 'Escrevendo o resumo…', noTranscript: 'Ainda sem transcrição', noAudio: 'Esta reunião não guardou áudio',
    trashedHint: 'Restaure a nota para editar ou gravar de novo.', findInTranscript: 'Buscar na transcrição',
  },
}
export function noteLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }

/** The call link's brand name, from its address: Meet, Zoom, Teams, or just "the call" */
export function joinLabel(url: string) {
  const l = noteLabels()
  try {
    const host = new URL(url).hostname
    if (host === 'meet.google.com') return l.joinMeet
    if (/zoom\.(us|com)$/.test(host)) return language() === 'pt-BR' ? 'Entrar no Zoom' : 'Join Zoom'
    if (/teams\.(microsoft|live)\.com$/.test(host)) return language() === 'pt-BR' ? 'Entrar no Teams' : 'Join Teams'
  } catch { /* an unreadable address still opens as a call */ }
  return l.joinCall
}
