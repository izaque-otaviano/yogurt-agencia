import { language } from '../../shared/i18n'

// Localize the agency features for Portuguese, with English as the fallback.
const labels = {
  en: {
    tasks: 'Project tasks', newTask: 'New task', editTask: 'Edit task', owner: 'Owner', due: 'Due date',
    status: 'Status', open: 'Open', doing: 'In progress', waiting: 'Waiting for client', done: 'Done',
    noTasks: 'No tasks yet.', source: 'Source meeting', excerpt: 'Transcript excerpt', noExcerpt: 'Whole note',
    prepare: 'Prepare meeting', choose: 'Choose the project folder', noFolders: 'Create a folder for this project first.',
    noBrief: 'This project has no past meetings or open tasks yet.', openTasks: 'Open tasks', approvals: 'Recorded approvals',
    confirm: 'Points to confirm', noApprovals: 'No approvals were recorded in the recent summaries.',
    waitingQuestion: 'Confirm the client’s response',
    deleteTasks: 'The folder and its tasks will be deleted. Its meetings stay in Meetings.',
    importedTasks: 'Project tasks imported',
  },
  'pt-BR': {
    tasks: 'Pendências do projeto', newTask: 'Nova pendência', editTask: 'Editar pendência', owner: 'Responsável', due: 'Prazo',
    status: 'Status', open: 'Em aberto', doing: 'Em andamento', waiting: 'Aguardando cliente', done: 'Concluída',
    noTasks: 'Nenhuma pendência cadastrada.', source: 'Reunião de origem', excerpt: 'Trecho da transcrição', noExcerpt: 'Nota da reunião',
    prepare: 'Preparar reunião', choose: 'Escolha a pasta do projeto', noFolders: 'Crie uma pasta para este projeto primeiro.',
    noBrief: 'Este projeto ainda não tem reuniões anteriores nem pendências em aberto.', openTasks: 'Pendências em aberto', approvals: 'Aprovações registradas',
    confirm: 'Pontos para confirmar', noApprovals: 'Os resumos recentes não registram aprovações.',
    waitingQuestion: 'Confirmar o retorno do cliente',
    deleteTasks: 'A pasta e suas pendências serão apagadas. As reuniões continuam em Reuniões.',
    importedTasks: 'Pendências importadas',
  },
}
export function projectLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }

export function taskTime(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
