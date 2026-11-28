import { agencyDraftPrompts, LAYOUT_REVIEW_INSTRUCTION } from './agencyDraft'
import { REWRITE_NOTE_MAX } from './rewriteNote'

export const WORKFLOW_NAME_MAX = 80
export const WORKFLOW_PROMPT_MAX = 1200
export const WORKFLOW_DESCRIPTION_MAX = 160
export type WorkflowKind = 'template' | 'action'
/**
 * Yogurt Agência: an action is a "receita" (recipe). 'meeting' runs on one meeting (the note's drafts);
 * 'multiple' runs through Ask, across a folder or the whole history, with sources. Templates are always 'meeting'.
 */
export type RecipeScope = 'meeting' | 'multiple'
export type WorkflowInput = { kind: WorkflowKind; name: string; instruction: string; description?: string; scope?: RecipeScope }
export type MeetingWorkflow = { id: string; kind: WorkflowKind; name: string; instruction: string; description: string; scope: RecipeScope; builtIn: boolean; customized: boolean }

/** What every recipe must respect, whoever wrote it: appended at run time when a recipe's own prompt lacks it */
export const RECIPE_RULES = 'Regras: nunca invente informações; indique responsáveis e prazos somente quando foram ditos; responda em português do Brasil.'
const withRules = (body: string) => `${body} ${RECIPE_RULES}`

type Preset = Omit<MeetingWorkflow, 'builtIn' | 'customized'>
const template = (id: string, name: string, instruction: string): Preset => ({ id, kind: 'template', name, instruction, description: '', scope: 'meeting' })
const recipe = (id: string, name: string, description: string, body: string, scope: RecipeScope = 'meeting'): Preset =>
  ({ id, kind: 'action', name, description, instruction: withRules(body), scope })

export const defaultWorkflows: ReadonlyArray<Preset> = [
  template('briefing', 'Briefing',
    'Escreva em português do Brasil. Use seções Markdown para Objetivo, Público, Referências, Entregáveis, Prazos e Materiais pendentes. Separe pedidos confirmados de sugestões. Use apenas dados registrados na reunião. Omita seções vazias.'),
  template('layout-review', 'Revisão de layout', LAYOUT_REVIEW_INSTRUCTION),
  template('delivery', 'Entrega',
    'Escreva em português do Brasil. Use seções Markdown para Entregáveis, Aprovações, Ajustes antes da entrega e Próximos passos. Indique formato, canal, responsável e prazo só quando informados. Omita seções vazias.'),
  template('kickoff', 'Kickoff',
    'Escreva em português do Brasil. Use seções Markdown para Cliente e contexto, Objetivos do projeto, Escopo combinado, Fora do escopo, Equipe e contatos, Cronograma e Próximos passos. Indique responsáveis e prazos só quando ditos. Use apenas o que foi falado e omita seções vazias.'),
  template('client-meeting', 'Reunião com cliente',
    'Escreva em português do Brasil. Use seções Markdown para Assuntos tratados, Decisões, Ajustes pedidos, Aprovações, Pendências do cliente, Pendências da agência e Próximos passos. Indique responsáveis e prazos só quando ditos. Use apenas o que foi falado e omita seções vazias.'),
  recipe('figma', 'Checklist para o Figma', 'Ajustes de layout acordados, prontos para aplicar no Figma.', agencyDraftPrompts.figma),
  recipe('whatsapp', 'Mensagem para WhatsApp', 'Mensagem curta para o cliente com o que foi combinado.', agencyDraftPrompts.whatsapp),
  recipe('extract-briefing', 'Extrair briefing', 'Objetivo, público, entregáveis, referências e prazos falados.',
    'Extraia o briefing desta reunião em seções Markdown: Objetivo, Público, Entregáveis, Referências, Restrições, Prazos e Materiais pendentes. Separe o que foi confirmado do que ficou como sugestão. Omita seções sem informação.'),
  recipe('adjustments', 'Ajustes pedidos', 'Cada ajuste que o cliente pediu, por peça ou tela.',
    'Liste em tópicos cada ajuste pedido na reunião, agrupado por peça, tela ou entregável. Para cada um, diga o que muda e quem pediu, quando isso foi dito. Separe ajustes confirmados de ideias ainda em discussão. Se nenhum ajuste foi pedido, diga isso.'),
  recipe('decisions', 'Decisões', 'O que ficou decidido e aprovado.',
    'Liste em tópicos as decisões e aprovações desta reunião, uma por linha, com o contexto mínimo para entender cada uma. Não inclua sugestões que não foram decididas. Se nada foi decidido, diga isso.'),
  recipe('tasks', 'Tarefas', 'Quem vai fazer o quê, com prazos só quando ditos.',
    'Liste as tarefas combinadas na reunião como checklist, no formato "- [ ] Tarefa — responsável — prazo". Deixe de fora o responsável ou o prazo quando não foram ditos, sem deduzir. Separe tarefas da agência e tarefas do cliente. Se não houve tarefas, diga isso.'),
  recipe('scope-changes', 'Mudanças de escopo', 'Pedidos novos ou fora do combinado original.',
    'Identifique pedidos que mudam o escopo combinado: entregáveis novos, peças extras, mudanças de prazo ou de formato. Para cada um, descreva o pedido e o que foi dito sobre custo, prazo ou aprovação. Não classifique algo como mudança de escopo sem base no que foi falado. Se não houve mudanças, diga isso.'),
  recipe('followup-email', 'E-mail de follow-up', 'E-mail para o cliente com resumo, decisões e próximos passos.',
    'Escreva um e-mail de follow-up para o cliente, pronto para enviar: assunto, saudação, resumo curto da reunião, decisões, próximos passos e o que depende do cliente. Tom profissional e cordial. Não inclua notas internas da agência.'),
  recipe('ticket', 'Rascunho de ticket', 'Ticket com contexto, ajustes e critérios de aceite.',
    'Escreva um rascunho de ticket no formato Título, Contexto, Ajustes e Critérios de aceite. Separe ajustes confirmados de dúvidas.'),
  recipe('client-materials', 'Materiais do cliente', 'O que o cliente ficou de enviar.',
    'Liste os materiais que o cliente concordou em enviar e os que ainda dependem de confirmação. Se nenhum material for mencionado, diga isso.'),
  recipe('delivery-checklist', 'Checklist de entrega', 'Etapas abertas até a entrega.',
    'Crie um checklist de entrega. Use - [ ] para cada etapa ainda aberta. Indique aprovações, formatos e envio só se foram discutidos. Separe o que aguarda o cliente.'),
  recipe('client-week', 'Resumo da semana do cliente', 'O que aconteceu com o cliente nas reuniões dos últimos 7 dias.',
    'Resuma as reuniões dos últimos 7 dias com este cliente: decisões, aprovações, ajustes pedidos, pendências e próximos passos, agrupados por tema. Diga de qual reunião veio cada ponto.', 'multiple'),
  recipe('open-items', 'Pendências em aberto', 'O que continua pendente entre as reuniões.',
    'Liste as pendências que continuam em aberto nas reuniões: o que o cliente ficou de enviar ou aprovar, o que a agência ficou de fazer e dúvidas sem resposta. Diga de qual reunião veio cada item e deixe de fora o que já foi resolvido.', 'multiple'),
]

/** The prompt a recipe runs with: its own, plus the rules when it doesn't say them already */
export function recipeInstruction(item: Pick<WorkflowInput, 'instruction'>): string {
  const own = item.instruction.slice(0, WORKFLOW_PROMPT_MAX).trim()
  return own.includes(RECIPE_RULES) ? own : `${own}\n\n${RECIPE_RULES}`
}

/** A multiple-meeting recipe asked in Ask: the name first, so the conversation is titled after it */
export function recipeQuestion(item: Pick<WorkflowInput, 'name' | 'instruction'>): string {
  return `${item.name.trim()}: ${recipeInstruction(item)}`
}

export function summaryInstruction(extra?: string, template?: string): string {
  const note = extra?.slice(0, REWRITE_NOTE_MAX).trim() ?? ''
  const preset = template?.slice(0, WORKFLOW_PROMPT_MAX).trim()
  if (!preset) return note
  return note ? `${preset}\n\nInstrução adicional para este resumo: ${note}` : preset
}

/** A saved row or a form, checked; older rows without description or scope get '' and 'meeting' */
export function workflowInput(raw: unknown): Required<WorkflowInput> | undefined {
  if (!raw || typeof raw !== 'object') return
  const { kind, name, instruction, description, scope } = raw as Partial<Record<keyof WorkflowInput, unknown>>
  if ((kind !== 'template' && kind !== 'action') || typeof name !== 'string' || typeof instruction !== 'string') return
  if (description != null && typeof description !== 'string') return
  if (scope != null && scope !== 'meeting' && scope !== 'multiple') return
  const title = name.trim(), prompt = instruction.trim(), about = (description ?? '').replace(/\s+/g, ' ').trim()
  if (!title || title.length > WORKFLOW_NAME_MAX || !prompt || prompt.length > WORKFLOW_PROMPT_MAX || about.length > WORKFLOW_DESCRIPTION_MAX) return
  return { kind, name: title, instruction: prompt, description: about, scope: kind === 'action' && scope === 'multiple' ? 'multiple' : 'meeting' }
}
