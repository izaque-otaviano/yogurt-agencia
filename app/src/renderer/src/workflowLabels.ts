import { language, t } from '../../shared/i18n'
import type { MeetingWorkflow } from '../../shared/meetingWorkflows'

const labels = {
  en: {
    manage: 'Templates and recipes', templates: 'Summary templates', actions: 'Recipes',
    name: 'Name', instruction: 'Prompt', createTemplate: 'New template', createAction: 'New recipe',
    template: 'Summary template', standard: 'Standard summary', run: 'Run', reset: 'Restore default',
    deleteConfirm: 'Delete this saved item?', resetConfirm: 'Restore the original name and instructions?',
    delivery: 'Delivery', ticket: 'Ticket draft', materials: 'Client materials', checklist: 'Delivery checklist',
    imported: 'Templates and recipes imported', generate: 'Generate text', manageMore: 'Templates and recipes…',
    description: 'Description', descriptionHint: 'Optional: one line on what it gives you.',
    scope: 'Runs on', scopeMeeting: 'One meeting', scopeMeetingHint: 'Runs on the open note, like the other texts.',
    scopeMultiple: 'Several meetings', scopeMultipleHint: 'Runs in Ask across a folder or your whole history, with sources.',
    test: 'Test recipe', testing: 'Testing…', testNote: 'A preview only: nothing is saved.',
    testedOn: 'Tested on “{title}”', testedAcross: 'Tested in Ask, across your meetings',
    testNoMeeting: 'Record or import a meeting with a transcript to test this recipe.',
    testRecording: 'Available after recording', testUnavailable: 'The AI isn’t ready yet. Try again in a moment.',
    testFailed: 'The recipe couldn’t run. Try again.', sources: 'Sources',
    acrossMeetings: 'Several meetings', recipeChips: 'Recipes', askFailed: 'Couldn’t open this recipe in Ask.',
    whatsapp: 'WhatsApp message', kickoff: 'Kickoff', clientMeeting: 'Client meeting',
    extractBriefing: 'Extract briefing', adjustments: 'Requested changes', decisions: 'Decisions', tasks: 'Tasks',
    scopeChanges: 'Scope changes', followupEmail: 'Follow-up email', clientWeek: 'Client’s week', openItems: 'Open items',
  },
  'pt-BR': {
    manage: 'Modelos e receitas', templates: 'Modelos de resumo', actions: 'Receitas',
    name: 'Nome', instruction: 'Prompt', createTemplate: 'Novo modelo', createAction: 'Nova receita',
    template: 'Modelo de resumo', standard: 'Resumo padrão', run: 'Executar', reset: 'Restaurar padrão',
    deleteConfirm: 'Excluir este item salvo?', resetConfirm: 'Restaurar o nome e as instruções originais?',
    delivery: 'Entrega', ticket: 'Rascunho de ticket', materials: 'Materiais do cliente', checklist: 'Checklist de entrega',
    imported: 'Modelos e receitas importados', generate: 'Gerar texto', manageMore: 'Modelos e receitas…',
    description: 'Descrição', descriptionHint: 'Opcional: uma linha sobre o que ela entrega.',
    scope: 'Onde roda', scopeMeeting: 'Uma reunião', scopeMeetingHint: 'Roda na nota aberta, como os outros textos.',
    scopeMultiple: 'Várias reuniões', scopeMultipleHint: 'Roda no Perguntar, em uma pasta ou em todo o histórico, com fontes.',
    test: 'Testar receita', testing: 'Testando…', testNote: 'Só uma prévia: nada é salvo.',
    testedOn: 'Testada em “{title}”', testedAcross: 'Testada no Perguntar, nas suas reuniões',
    testNoMeeting: 'Grave ou importe uma reunião com transcrição para testar esta receita.',
    testRecording: 'Disponível depois da gravação', testUnavailable: 'A IA ainda não está pronta. Tente de novo em instantes.',
    testFailed: 'Não foi possível rodar a receita. Tente de novo.', sources: 'Fontes',
    acrossMeetings: 'Várias reuniões', recipeChips: 'Receitas', askFailed: 'Não foi possível abrir a receita no Perguntar.',
    whatsapp: 'Mensagem para WhatsApp', kickoff: 'Kickoff', clientMeeting: 'Reunião com cliente',
    extractBriefing: 'Extrair briefing', adjustments: 'Ajustes pedidos', decisions: 'Decisões', tasks: 'Tarefas',
    scopeChanges: 'Mudanças de escopo', followupEmail: 'E-mail de follow-up', clientWeek: 'Resumo da semana do cliente', openItems: 'Pendências em aberto',
  },
}
export function workflowLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }

export function workflowName(item: MeetingWorkflow): string {
  if (item.customized) return item.name
  const label = workflowLabels()
  const builtInNames: Record<string, string> = {
    'layout-review': t('Layout review template'), figma: t('Figma checklist'), whatsapp: label.whatsapp,
    delivery: label.delivery, ticket: label.ticket, 'client-materials': label.materials, 'delivery-checklist': label.checklist,
    kickoff: label.kickoff, 'client-meeting': label.clientMeeting, 'extract-briefing': label.extractBriefing,
    adjustments: label.adjustments, decisions: label.decisions, tasks: label.tasks, 'scope-changes': label.scopeChanges,
    'followup-email': label.followupEmail, 'client-week': label.clientWeek, 'open-items': label.openItems,
  }
  return builtInNames[item.id] ?? item.name
}
