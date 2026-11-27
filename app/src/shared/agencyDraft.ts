export const LAYOUT_REVIEW_INSTRUCTION =
  'Em português do Brasil, use as seções Aprovações, Ajustes de layout e Pendências do cliente. Liste itens em tópicos. Só indique responsável e prazo quando combinados. Omita seções vazias e não invente detalhes.'

export const agencyDraftPrompts = {
  figma: [
    'Escreva um checklist para a equipe aplicar no Figma, em português do Brasil.',
    'Retorne apenas uma linha por ajuste de layout acordado, no formato "- [ ] Tela ou componente — ajuste".',
    'Inclua responsável ou prazo só se foram combinados. Omita itens já aprovados, ideias sem aprovação e detalhes incertos.',
    'Se não houver ajustes acordados, escreva "Nenhum ajuste de layout foi combinado."',
  ].join(' '),
  whatsapp: [
    'Escreva uma mensagem curta para mandar ao cliente pelo WhatsApp, em português do Brasil.',
    'Inclua apenas o que foi aprovado, os ajustes combinados e o que ainda depende do cliente.',
    'Use texto simples com parágrafos curtos. Cite prazos só se foram combinados e omita notas internas, hipóteses e dados que não precisam ser compartilhados.',
    'Se não houver decisões ou pendências claras, diga isso sem inventar.',
  ].join(' '),
} as const

export type AgencyDraftResult =
  | { text: string }
  | { error: 'unavailable' | 'recording' | 'timeout' | 'failed' }
