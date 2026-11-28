import { language } from '../../shared/i18n'

const labels = {
  en: {
    heading: 'My context',
    label: 'About you, for the AI',
    description: 'Your role, your agency, your main clients and how you like your notes. It is sent as background with each summary and Ask question, never as part of a meeting, and never shown as a source.',
    placeholder: 'E.g.: I’m the art director at Agência Exemplo. Main clients: Padaria Sol (social media) and Loja Lua (website). I prefer short notes, with tasks per person and client deadlines highlighted.',
    save: 'Save', saving: 'Saving…', saved: 'Saved', failed: 'Couldn’t save. Try again.',
    count: '{n} of {max} characters',
  },
  'pt-BR': {
    heading: 'Meu contexto',
    label: 'Sobre você, para a IA',
    description: 'Seu cargo, sua agência, seus principais clientes e como você gosta das notas. Vai como pano de fundo em cada resumo e pergunta do Perguntar, nunca como parte de uma reunião, e nunca aparece como fonte.',
    placeholder: 'Ex.: Sou diretora de arte na Agência Exemplo. Clientes principais: Padaria Sol (redes sociais) e Loja Lua (site). Prefiro notas curtas, com tarefas por pessoa e prazos do cliente em destaque.',
    save: 'Salvar', saving: 'Salvando…', saved: 'Salvo', failed: 'Não foi possível salvar. Tente de novo.',
    count: '{n} de {max} caracteres',
  },
}
export function myContextLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
