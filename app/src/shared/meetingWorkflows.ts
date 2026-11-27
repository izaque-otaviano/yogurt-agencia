import { agencyDraftPrompts, LAYOUT_REVIEW_INSTRUCTION } from './agencyDraft'
import { REWRITE_NOTE_MAX } from './rewriteNote'

export const WORKFLOW_NAME_MAX = 80
export const WORKFLOW_PROMPT_MAX = 1200
export type WorkflowKind = 'template' | 'action'
export type WorkflowInput = { kind: WorkflowKind; name: string; instruction: string }
export type MeetingWorkflow = WorkflowInput & { id: string; builtIn: boolean; customized: boolean }

export const defaultWorkflows: ReadonlyArray<Omit<MeetingWorkflow, 'builtIn' | 'customized'>> = [
  { id: 'briefing', kind: 'template', name: 'Briefing', instruction:
    'Escreva em português do Brasil. Use seções Markdown para Objetivo, Público, Referências, Entregáveis, Prazos e Materiais pendentes. Separe pedidos confirmados de sugestões. Use apenas dados registrados na reunião. Omita seções vazias.' },
  { id: 'layout-review', kind: 'template', name: 'Revisão de layout', instruction: LAYOUT_REVIEW_INSTRUCTION },
  { id: 'delivery', kind: 'template', name: 'Entrega', instruction:
    'Escreva em português do Brasil. Use seções Markdown para Entregáveis, Aprovações, Ajustes antes da entrega e Próximos passos. Indique formato, canal, responsável e prazo só quando informados. Omita seções vazias.' },
  { id: 'figma', kind: 'action', name: 'Checklist para o Figma', instruction: agencyDraftPrompts.figma },
  { id: 'whatsapp', kind: 'action', name: 'Retorno para o WhatsApp', instruction: agencyDraftPrompts.whatsapp },
  { id: 'ticket', kind: 'action', name: 'Rascunho de ticket', instruction:
    'Escreva um rascunho de ticket em português do Brasil, no formato Título, Contexto, Ajustes e Critérios de aceite. Separe ajustes confirmados de dúvidas. Inclua prazo e responsável apenas se foram combinados.' },
  { id: 'client-materials', kind: 'action', name: 'Materiais do cliente', instruction:
    'Em português do Brasil, liste os materiais que o cliente concordou em enviar e os que ainda dependem de confirmação. Inclua prazos apenas quando combinados. Se nenhum material for mencionado, diga isso.' },
  { id: 'delivery-checklist', kind: 'action', name: 'Checklist de entrega', instruction:
    'Crie um checklist de entrega em português do Brasil. Use - [ ] para cada etapa ainda aberta. Indique aprovações, formatos e envio só se foram discutidos. Separe o que aguarda o cliente. Não invente prazos nem responsáveis.' },
]

export function summaryInstruction(extra?: string, template?: string): string {
  const note = extra?.slice(0, REWRITE_NOTE_MAX).trim() ?? ''
  const preset = template?.slice(0, WORKFLOW_PROMPT_MAX).trim()
  if (!preset) return note
  return note ? `${preset}\n\nInstrução adicional para este resumo: ${note}` : preset
}

export function workflowInput(raw: unknown): WorkflowInput | undefined {
  if (!raw || typeof raw !== 'object') return
  const { kind, name, instruction } = raw as Partial<WorkflowInput>
  if ((kind !== 'template' && kind !== 'action') || typeof name !== 'string' || typeof instruction !== 'string') return
  const title = name.trim(), prompt = instruction.trim()
  if (!title || title.length > WORKFLOW_NAME_MAX || !prompt || prompt.length > WORKFLOW_PROMPT_MAX) return
  return { kind, name: title, instruction: prompt }
}
