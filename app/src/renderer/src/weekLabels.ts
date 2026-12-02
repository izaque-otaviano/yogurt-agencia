import { language } from '../../shared/i18n'

const labels = {
  en: {
    title: 'My week', project: 'Folder', allProjects: 'All folders', allOwners: 'All owners', unassigned: 'Unassigned',
    active: 'Open tasks', overdue: 'Overdue', today: 'Today', week: 'Through Sunday', waiting: 'Waiting for client', done: 'Completed',
    upcoming: 'Later this week', later: 'After this week', undated: 'No deadline', noTasks: 'No tasks match these filters.',
    noProjects: 'Create tasks in a project folder to see them here.',
  },
  'pt-BR': {
    title: 'Minha semana', project: 'Pasta', allProjects: 'Todas as pastas', allOwners: 'Todos os responsáveis', unassigned: 'Sem responsável',
    active: 'Em aberto', overdue: 'Atrasadas', today: 'Hoje', week: 'Até domingo', waiting: 'Aguardando cliente', done: 'Concluídas',
    upcoming: 'Nesta semana', later: 'Depois desta semana', undated: 'Sem prazo', noTasks: 'Nenhuma pendência com esses filtros.',
    noProjects: 'Salve pendências na pasta de um cliente para vê-las aqui.',
  },
}
export function weekLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
