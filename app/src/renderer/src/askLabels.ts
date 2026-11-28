import { language } from '../../shared/i18n'

/** Goma: texts of the Ask page that are new in the redesign (en and pt-BR only) */
const labels = {
  en: {
    greeting: 'Ask anything', placeholder: 'Summarize my meetings this week',
    scopeLabel: 'Search in', everything: 'Everything', folder: 'Folder', person: 'Person', company: 'Company',
    recents: 'Recent', recentsEmpty: 'Your conversations will show up here.', recentsAll: 'See all',
    recipes: 'Recipes', seeAllRecipes: 'See all',
    sources: 'Sources', noSources: "I didn't find this in your notes.", noSourcesHint: 'No meeting passage backs this answer. Pick a scope or rephrase the question.',
    failed: "Goma couldn't answer that.", offline: "You're offline. If your AI runs in the cloud, reconnect and try again.",
    openAiSettings: 'Open AI models', aiMissingTitle: 'Your AI is not set up yet',
    aiMissing: 'Add an API key, or switch back to the AI on this computer, to get answers.',
    aiCheckFailed: 'Goma could not check your AI settings.',
    peopleGroup: 'People', companiesGroup: 'Companies', tryAgain: 'Try again',
  },
  'pt-BR': {
    greeting: 'Pergunte qualquer coisa', placeholder: 'Resuma minhas reuniões desta semana',
    scopeLabel: 'Buscar em', everything: 'Tudo', folder: 'Pasta', person: 'Pessoa', company: 'Empresa',
    recents: 'Recentes', recentsEmpty: 'Suas conversas aparecem aqui.', recentsAll: 'Ver todas',
    recipes: 'Receitas', seeAllRecipes: 'Ver todas',
    sources: 'Fontes', noSources: 'Não encontrei isso nas notas.', noSourcesHint: 'Nenhum trecho de reunião sustenta esta resposta. Escolha um escopo ou reformule a pergunta.',
    failed: 'O Goma não conseguiu responder.', offline: 'Você está sem conexão. Se a sua IA roda na nuvem, reconecte e tente de novo.',
    openAiSettings: 'Abrir Modelos de IA', aiMissingTitle: 'A sua IA ainda não está configurada',
    aiMissing: 'Cadastre uma chave de API, ou volte para a IA deste computador, para receber respostas.',
    aiCheckFailed: 'Não foi possível conferir os ajustes de IA.',
    peopleGroup: 'Pessoas', companiesGroup: 'Empresas', tryAgain: 'Tentar de novo',
  },
}
export function askLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
