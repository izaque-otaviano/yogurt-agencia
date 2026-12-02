import { language } from '../../shared/i18n'

/** Words of the shell (sidebar, Início, search palette, first run) in English and Brazilian Portuguese; no t() so no 32-language table. */
const labels = {
  en: {
    home: 'Home', recipes: 'Recipes', connections: 'Connections', search: 'Search', searchHint: 'Search meetings, people, folders…', mainNav: 'Main navigation',
    upcoming: 'Upcoming meetings', upcomingNone: 'No more meetings today', upcomingNoneText: 'Meetings from your calendar show up here, with a button to record them.',
    joinAndRecord: 'Join and record', record: 'Record', prepare: 'Prepare', openNote: 'Open note', hasNotes: 'Has notes', startsIn: 'Starts in {n} min', now: 'Now', allDay: 'All day',
    guests: '{n} guests', noGuests: 'No guests', recordingNow: 'Recording', paused: 'Paused',
    notes: 'Notes', notesEmptyTitle: 'Your notes will show up here', notesEmptyText: 'Record a meeting and the summary appears when you stop.',
    askPlaceholder: 'Ask about your meetings', askHint: 'Opens Ask',
    upcomingError: "Couldn't read your calendar.", retry: 'Try again', offline: 'Offline. Notes and recording keep working; the calendar updates when you are back.',
    calendarOff: 'Connect your calendar to see upcoming meetings here.', connectCalendar: 'Connect calendar', calendarDenied: 'Calendar access is off.', openSettings: 'Open settings',
    notesError: "Couldn't load your notes.",
    // Início as the day line (docs/design/goma-v5.md)
    lineNow: 'now', lineToday: "Today's line", lineLive: 'Happening now', lineStartsIn: 'In {n} min', lineRecorded1: '1 meeting recorded today', lineRecorded: '{n} meetings recorded today',
    lineAhead1: '1 still to come', lineAhead: '{n} still to come', lineNothingYet: 'Nothing recorded today yet', lineTask1: '1 task', lineTasks: '{n} tasks', lineTasksTitle: 'Open tasks from this meeting',
    lineWith: '{d} with {p}', lineRecordThis: 'Record {title}', lineNoMore: 'No more meetings today.', lineEventFallback: 'Meeting', lineHour: '{h} h', lineHourMin: '{h} h {m} min', lineMin: '{n} min',
    lineCalendarOff: 'Connect your calendar and the meetings still to come show up on this line.', lineOpenNote: 'Open note', lineMore: '{n} more today',
    // search palette
    sGroupMeetings: 'Meetings', sGroupPeople: 'People', sGroupFolders: 'Folders', sGroupActions: 'Actions', sGroupGo: 'Go to',
    sFooterOpen: 'Open', sFooterMove: 'Navigate', sFooterClose: 'Close', sNoResults: 'Nothing found', sNoResultsText: 'Try another word, a person or a folder.',
    // first run
    obBrand: 'Goma', welcomeEyebrow: 'Welcome to Goma', aiEyebrow: 'Your AI, your choice',
  },
  'pt-BR': {
    home: 'Início', recipes: 'Receitas', connections: 'Conexões', search: 'Buscar', searchHint: 'Buscar reuniões, pessoas, pastas…', mainNav: 'Navegação principal',
    upcoming: 'Próximas reuniões', upcomingNone: 'Sem mais reuniões hoje', upcomingNoneText: 'As reuniões da sua agenda aparecem aqui, com um botão para gravar.',
    joinAndRecord: 'Entrar e gravar', record: 'Gravar', prepare: 'Preparar', openNote: 'Abrir nota', hasNotes: 'Com notas', startsIn: 'Começa em {n} min', now: 'Agora', allDay: 'Dia todo',
    guests: '{n} convidados', noGuests: 'Sem convidados', recordingNow: 'Gravando', paused: 'Pausado',
    notes: 'Notas', notesEmptyTitle: 'Suas notas vão aparecer aqui', notesEmptyText: 'Grave uma reunião e o resumo aparece quando você parar.',
    askPlaceholder: 'Pergunte sobre suas reuniões', askHint: 'Abre o Perguntar',
    upcomingError: 'Não deu para ler a sua agenda.', retry: 'Tentar de novo', offline: 'Sem internet. As notas e a gravação seguem funcionando; a agenda atualiza quando você voltar.',
    calendarOff: 'Conecte sua agenda para ver as próximas reuniões aqui.', connectCalendar: 'Conectar agenda', calendarDenied: 'O acesso à agenda está desligado.', openSettings: 'Abrir ajustes',
    notesError: 'Não deu para carregar as suas notas.',
    lineNow: 'agora', lineToday: 'Linha do dia', lineLive: 'Em andamento', lineStartsIn: 'Em {n} min', lineRecorded1: '1 reunião gravada hoje', lineRecorded: '{n} reuniões gravadas hoje',
    lineAhead1: '1 ainda por vir', lineAhead: '{n} ainda por vir', lineNothingYet: 'Nada gravado hoje ainda', lineTask1: '1 tarefa', lineTasks: '{n} tarefas', lineTasksTitle: 'Tarefas abertas desta reunião',
    lineWith: '{d} com {p}', lineRecordThis: 'Gravar {title}', lineNoMore: 'Sem mais reuniões hoje.', lineEventFallback: 'Reunião', lineHour: '{h} h', lineHourMin: '{h} h {m} min', lineMin: '{n} min',
    lineCalendarOff: 'Conecte sua agenda e as reuniões que ainda vêm aparecem nesta linha.', lineOpenNote: 'Abrir nota', lineMore: 'Mais {n} hoje',
    sGroupMeetings: 'Reuniões', sGroupPeople: 'Pessoas', sGroupFolders: 'Pastas', sGroupActions: 'Ações', sGroupGo: 'Ir para',
    sFooterOpen: 'Abrir', sFooterMove: 'Navegar', sFooterClose: 'Fechar', sNoResults: 'Nada encontrado', sNoResultsText: 'Tente outra palavra, uma pessoa ou uma pasta.',
    obBrand: 'Goma', welcomeEyebrow: 'Boas-vindas ao Goma', aiEyebrow: 'Sua IA, sua escolha',
  },
}
export const shellTables = labels
export type ShellLabels = typeof labels.en
export function shellLabels(): ShellLabels { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
export const fill = (text: string, vars: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
