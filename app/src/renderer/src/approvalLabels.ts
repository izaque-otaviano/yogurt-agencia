import { language } from '../../shared/i18n'

const labels = {
  en: {
    history: 'Approvals', register: 'Record approval', deliverable: 'Screen or deliverable', version: 'Version',
    approvedBy: 'Approved by', choose: 'Choose a project', noFolders: 'Create a project folder to record approvals.',
    attach: 'Link capture', replace: 'Replaces an approval', noReplace: 'New approval', current: 'Current', replaced: 'Replaced',
    previousUnavailable: 'Previous approval is no longer available. Choose another.',
    empty: 'No approvals recorded. Open a meeting note to record one.',
    addMeeting: 'Saving will also add this meeting to the selected folder.',
    meetingNote: 'Whole meeting note', saved: 'Approval recorded', imported: 'Approvals imported',
    deleteWithHistory: 'The folder, its tasks and approvals will be deleted. Its meetings stay in Meetings.',
    pickApprovers: 'Who approved in the meeting', memberAdd: 'Add', memberSearch: 'Search people…', memberEmpty: 'No one found',
  },
  'pt-BR': {
    history: 'Aprovações', register: 'Registrar aprovação', deliverable: 'Tela ou entregável', version: 'Versão',
    approvedBy: 'Aprovado por', choose: 'Escolha um projeto', noFolders: 'Crie uma pasta de projeto para registrar aprovações.',
    attach: 'Vincular captura', replace: 'Substitui uma aprovação', noReplace: 'Nova aprovação', current: 'Vigente', replaced: 'Substituída',
    previousUnavailable: 'A aprovação anterior ficou indisponível. Escolha outra.',
    empty: 'Nenhuma aprovação registrada. Abra a nota de uma reunião para registrar uma.',
    addMeeting: 'Ao salvar, a reunião também será adicionada à pasta selecionada.',
    meetingNote: 'Nota da reunião', saved: 'Aprovação registrada', imported: 'Aprovações importadas',
    deleteWithHistory: 'A pasta, suas pendências e seu histórico de aprovações serão apagados. As reuniões continuam em Reuniões.',
    pickApprovers: 'Quem aprovou na reunião', memberAdd: 'Adicionar', memberSearch: 'Buscar participante…', memberEmpty: 'Ninguém encontrado',
  },
}
export function approvalLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
