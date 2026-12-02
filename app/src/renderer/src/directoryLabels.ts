import { language } from '../../shared/i18n'

const labels = {
  en: {
    favorites: 'Favorites', people: 'People', companies: 'Companies',
    favoritesSub: 'The meetings you starred.', peopleSub: 'Everyone you have met, most recent first.', companiesSub: 'The companies behind the people you meet.',
    star: 'Add to Favorites', unstar: 'Remove from Favorites', starred: 'Favorite',
    favoritesEmpty: 'No favorites yet', favoritesEmptyHint: 'Star a meeting from its note or its row to keep it here.',
    peopleEmpty: 'No one here yet', peopleEmptyHint: 'People invited to or added to your meetings show up here.',
    companiesEmpty: 'No companies yet', companiesEmptyHint: 'Companies come from work email addresses in your meetings. Personal addresses like Gmail are left out.',
    searchPeople: 'Search people', searchCompanies: 'Search companies', noMatch: 'Nothing matches that search.',
    meetingCount: (n: number) => n === 1 ? '1 meeting' : `${n} meetings`,
    peopleCount: (n: number) => n === 1 ? '1 person' : `${n} people`,
    lastMet: (when: string) => `Last met: ${when}`,
    meetingsWith: 'Meetings', openTasks: 'Open tasks', noEmail: 'No email', personal: 'Personal address',
    askPerson: 'Ask about this person', askCompany: 'Ask about this company', askFailed: "Goma couldn't open Ask. Try again.",
    personGone: 'This person is no longer in any meeting.', companyGone: 'This company is no longer in any meeting.',
    peopleAt: 'People', company: 'Company', inFolder: (folder: string) => `In ${folder}`,
  },
  'pt-BR': {
    favorites: 'Favoritos', people: 'Pessoas', companies: 'Empresas',
    favoritesSub: 'As reuniões que você marcou com estrela.', peopleSub: 'Todas as pessoas com quem você se reuniu, as mais recentes primeiro.', companiesSub: 'As empresas das pessoas com quem você se reúne.',
    star: 'Adicionar aos favoritos', unstar: 'Remover dos favoritos', starred: 'Favorito',
    favoritesEmpty: 'Nenhum favorito ainda', favoritesEmptyHint: 'Marque uma reunião com a estrela na nota ou na lista para guardá-la aqui.',
    peopleEmpty: 'Ninguém por aqui ainda', peopleEmptyHint: 'Quem foi convidado ou adicionado às suas reuniões aparece aqui.',
    companiesEmpty: 'Nenhuma empresa ainda', companiesEmptyHint: 'As empresas vêm dos e-mails corporativos das suas reuniões. Endereços pessoais, como Gmail, ficam de fora.',
    searchPeople: 'Buscar pessoas', searchCompanies: 'Buscar empresas', noMatch: 'Nada corresponde a essa busca.',
    meetingCount: (n: number) => n === 1 ? '1 reunião' : `${n} reuniões`,
    peopleCount: (n: number) => n === 1 ? '1 pessoa' : `${n} pessoas`,
    lastMet: (when: string) => `Última reunião: ${when}`,
    meetingsWith: 'Reuniões', openTasks: 'Pendências em aberto', noEmail: 'Sem e-mail', personal: 'Endereço pessoal',
    askPerson: 'Perguntar sobre esta pessoa', askCompany: 'Perguntar sobre esta empresa', askFailed: 'Não foi possível abrir o Perguntar. Tente de novo.',
    personGone: 'Esta pessoa não está mais em nenhuma reunião.', companyGone: 'Esta empresa não está mais em nenhuma reunião.',
    peopleAt: 'Pessoas', company: 'Empresa', inFolder: (folder: string) => `Em ${folder}`,
  },
}
export function directoryLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
