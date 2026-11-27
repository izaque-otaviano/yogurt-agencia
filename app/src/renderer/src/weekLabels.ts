import { language } from '../../shared/i18n'

const labels = {
  en: {
    title: 'My week', project: 'Project', allProjects: 'All projects', allOwners: 'All owners', unassigned: 'Unassigned',
    active: 'Open tasks', overdue: 'Overdue', today: 'Today', week: 'Through Sunday', waiting: 'Waiting for client', done: 'Completed',
    upcoming: 'Later this week', later: 'After this week', undated: 'No deadline', noTasks: 'No tasks match these filters.',
    noProjects: 'Create tasks in a project folder to see them here.',
  },
  'pt-BR': {
    title: 'Minha semana', project: 'Projeto', allProjects: 'Todos os projetos', allOwners: 'Todos os responsáveis', unassigned: 'Sem responsável',
    active: 'Em aberto', overdue: 'Atrasadas', today: 'Hoje', week: 'Até domingo', waiting: 'Aguardando cliente', done: 'Concluídas',
    upcoming: 'Nesta semana', later: 'Depois desta semana', undated: 'Sem prazo', noTasks: 'Nenhuma pendência com esses filtros.',
    noProjects: 'Cadastre pendências em uma pasta de projeto para vê-las aqui.',
  },
}
export function weekLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
