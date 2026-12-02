import { language } from '../../shared/i18n'

// Goma 0.5, "sistema" front: sentences in place of "·"-chained metadata, and the one action of each empty state.
const cap = (text: string) => text ? text[0].toLocaleUpperCase() + text.slice(1) : text
const end = (text: string) => text.endsWith('.') ? text : text + '.'
const labels = {
  en: {
    meetings: 'Meetings',
    /** who does it and by when, as one sentence */
    taskLine: (owner: string, due: string) => owner && due ? `${owner}, due ${due}` : owner || (due ? `Due ${due}` : ''),
    sourceAt: (title: string, time: string) => `${title}, at ${time}`,
    approvalLine: (version: string, who: string, date: string) => end(`${cap(version)}, approved by ${who} on ${date}`),
    replaces: (version: string) => `Replaces ${version}`,
    countAndLast: (count: string, when: string) => `${count}, last ${when}`,
    seeMeetings: 'See meetings', connectCalendar: 'Connect a calendar',
    weekEmptyTitle: 'Nothing pending yet', weekEmptyHint: 'What gets agreed in meetings and saved to a client folder shows up here, by deadline.',
    weekNoMatchTitle: 'Nothing with these filters', clearFilters: 'Clear filters',
    tasksEmptyTitle: 'No tasks yet', tasksEmptyHint: 'Write down what was agreed with the client, who does it and by when.',
    approvalsEmptyTitle: 'No approvals recorded', approvalsEmptyHint: 'Open a meeting note and record what the client approved, with the version.',
    askScope: (scope: string) => scope,
    googleUnavailable: 'Google sign-in is not available in this version of Goma. Use a calendar link, just below.',
    noneConnected: 'None yet', skip: 'Not now',
    soundMeasure: (active: number, db: number) => `Sound in ${active}% of the test, voice at ${db} dB`,
    versionLine: (version: string) => `You are on version ${version}.`,
    recentsEmpty: 'Your conversations will be listed here.',
  },
  'pt-BR': {
    meetings: 'Reuniões',
    taskLine: (owner: string, due: string) => owner && due ? `${owner}, até ${due}` : owner || (due ? `Até ${due}` : ''),
    sourceAt: (title: string, time: string) => `${title}, aos ${time}`,
    approvalLine: (version: string, who: string, date: string) => end(`${cap(version)}, aprovada por ${who} em ${date}`),
    replaces: (version: string) => `Substitui a ${version}`,
    countAndLast: (count: string, when: string) => `${count}, última ${when}`,
    seeMeetings: 'Ver reuniões', connectCalendar: 'Conectar agenda',
    weekEmptyTitle: 'Nenhuma pendência ainda', weekEmptyHint: 'O que ficar combinado nas reuniões e for salvo na pasta de um cliente aparece aqui, por prazo.',
    weekNoMatchTitle: 'Nada com esses filtros', clearFilters: 'Limpar filtros',
    tasksEmptyTitle: 'Nenhuma pendência ainda', tasksEmptyHint: 'Anote o que ficou combinado com o cliente, quem faz e até quando.',
    approvalsEmptyTitle: 'Nenhuma aprovação registrada', approvalsEmptyHint: 'Abra a nota de uma reunião e registre o que o cliente aprovou, com a versão.',
    askScope: (scope: string) => scope,
    googleUnavailable: 'O login do Google não está disponível nesta versão do Goma. Use um calendário por link, logo abaixo.',
    noneConnected: 'Nenhum ainda', skip: 'Agora não',
    soundMeasure: (active: number, db: number) => `Som em ${active}% do teste, voz em ${db} dB`,
    versionLine: (version: string) => `Você está na versão ${version}.`,
    recentsEmpty: 'Suas conversas ficam listadas aqui.',
  },
}
export function sysLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
