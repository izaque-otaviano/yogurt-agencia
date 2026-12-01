import { language } from '../../shared/i18n'

const labels = {
  en: {
    askField: 'Ask about this meeting', joinMeet: 'Join Meet', joinCall: 'Join the call', actions: 'Meeting actions',
    recording: 'Recording', paused: 'Paused', ready: 'Ready to record', record: 'Record', recipes: 'Recipes',
    writingSummary: 'Writing the summary…', noTranscript: 'No transcript yet', noAudio: 'No audio kept for this meeting',
    trashedHint: 'Restore it to edit or record again.', findInTranscript: 'Search the transcript',
    tape: 'Meeting tape', tapeOf: (time: string, total: string) => `${time} of ${total}`, tapeNow: 'now', tapeSilence: 'no one speaking',
    tapeVoices: 'Voices in this meeting', tapeOnly: (name: string) => `Show only ${name}`, tapeAll: 'Show every voice',
    tapeTalk: (name: string, minutes: number) => minutes < 1 ? `${name}, under a minute of talk` : `${name}, ${minutes} min of talk`,
    tapeMatches: (count: number) => `${count} match${count === 1 ? '' : 'es'} here`, tapeHelp: 'Arrows move 5 seconds, with Shift 30. Enter plays from there.',
    tapeLength: 'Length',
  },
  'pt-BR': {
    askField: 'Pergunte sobre esta reunião', joinMeet: 'Entrar no Meet', joinCall: 'Entrar na chamada', actions: 'Ações da reunião',
    recording: 'Gravando', paused: 'Pausada', ready: 'Pronta para gravar', record: 'Gravar', recipes: 'Receitas',
    writingSummary: 'Escrevendo o resumo…', noTranscript: 'Ainda sem transcrição', noAudio: 'Esta reunião não guardou áudio',
    trashedHint: 'Restaure a nota para editar ou gravar de novo.', findInTranscript: 'Buscar na transcrição',
    tape: 'Fita da reunião', tapeOf: (time: string, total: string) => `${time} de ${total}`, tapeNow: 'agora', tapeSilence: 'ninguém falando',
    tapeVoices: 'Vozes desta reunião', tapeOnly: (name: string) => `Mostrar só ${name}`, tapeAll: 'Mostrar todas as vozes',
    tapeTalk: (name: string, minutes: number) => minutes < 1 ? `${name}, menos de um minuto de fala` : `${name}, ${minutes} min de fala`,
    tapeMatches: (count: number) => count === 1 ? '1 resultado aqui' : `${count} resultados aqui`, tapeHelp: 'As setas movem 5 segundos; com Shift, 30. Enter toca dali.',
    tapeLength: 'Duração',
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
