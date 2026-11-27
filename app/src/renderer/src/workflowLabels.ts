import { language, t } from '../../shared/i18n'
import type { MeetingWorkflow } from '../../shared/meetingWorkflows'

const labels = {
  en: {
    manage: 'Templates and actions', templates: 'Summary templates', actions: 'Actions',
    name: 'Name', instruction: 'Instructions for local AI', createTemplate: 'New template', createAction: 'New action',
    template: 'Summary template', standard: 'Standard summary', run: 'Run', reset: 'Restore default',
    deleteConfirm: 'Delete this saved item?', resetConfirm: 'Restore the original name and instructions?',
    delivery: 'Delivery', ticket: 'Ticket draft', materials: 'Client materials', checklist: 'Delivery checklist',
    imported: 'Templates and actions imported', generate: 'Generate text', manageMore: 'Templates and actions…',
  },
  'pt-BR': {
    manage: 'Modelos e ações', templates: 'Modelos de resumo', actions: 'Ações',
    name: 'Nome', instruction: 'Instruções para a IA local', createTemplate: 'Novo modelo', createAction: 'Nova ação',
    template: 'Modelo de resumo', standard: 'Resumo padrão', run: 'Executar', reset: 'Restaurar padrão',
    deleteConfirm: 'Excluir este item salvo?', resetConfirm: 'Restaurar o nome e as instruções originais?',
    delivery: 'Entrega', ticket: 'Rascunho de ticket', materials: 'Materiais do cliente', checklist: 'Checklist de entrega',
    imported: 'Modelos e ações importados', generate: 'Gerar texto', manageMore: 'Modelos e ações…',
  },
}
export function workflowLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }

export function workflowName(item: MeetingWorkflow): string {
  if (item.customized) return item.name
  const label = workflowLabels()
  const builtInNames: Record<string, string> = {
    'layout-review': t('Layout review template'), figma: t('Figma checklist'), whatsapp: t('WhatsApp follow-up'),
    delivery: label.delivery, ticket: label.ticket, 'client-materials': label.materials, 'delivery-checklist': label.checklist,
  }
  return builtInNames[item.id] ?? item.name
}
