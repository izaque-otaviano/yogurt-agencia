import { language } from '../../shared/i18n'
import type { NoteVersionReason } from '../../shared/noteVersions'

/** Yogurt Agência: words for the summary's earlier versions (note menu and its dialog) */
const labels = {
  en: {
    menu: 'Previous summary versions', title: 'Previous summary versions',
    description: 'Yogurt keeps the summary each time it is written again or replaced, up to 20 per meeting. Your own notes are never changed.',
    empty: 'No previous versions yet. They appear here when the summary is written again, replaced or restored.',
    loading: 'Loading…', loadFailed: "Couldn't load the previous versions.",
    view: 'View', hide: 'Hide', restore: 'Restore', restoring: 'Restoring…', close: 'Close',
    restored: 'Summary restored. The one it replaced is kept in this list.',
    busy: 'The summary is being written or has unsaved changes. Try again in a moment.',
    failed: "Couldn't restore this version.", unsaved: "Couldn't save your latest changes. Try again before restoring.",
    yourEdits: 'with your edits',
    reasons: { rewritten: 'Before it was written again', replaced: 'Before an AI app replaced it', edited: 'As written, before your edits', restored: 'Before an earlier version was restored' } satisfies Record<NoteVersionReason, string>,
  },
  'pt-BR': {
    menu: 'Versões anteriores do resumo', title: 'Versões anteriores do resumo',
    description: 'O Yogurt guarda o resumo sempre que ele é reescrito ou substituído, até 20 por reunião. Suas próprias notas nunca são alteradas.',
    empty: 'Ainda não há versões anteriores. Elas aparecem aqui quando o resumo é reescrito, substituído ou restaurado.',
    loading: 'Carregando…', loadFailed: 'Não foi possível carregar as versões anteriores.',
    view: 'Ver', hide: 'Ocultar', restore: 'Restaurar', restoring: 'Restaurando…', close: 'Fechar',
    restored: 'Resumo restaurado. O que ele substituiu fica guardado nesta lista.',
    busy: 'O resumo está sendo escrito ou tem alterações não salvas. Tente de novo em instantes.',
    failed: 'Não foi possível restaurar esta versão.', unsaved: 'Não foi possível salvar suas últimas alterações. Tente de novo antes de restaurar.',
    yourEdits: 'com suas edições',
    reasons: { rewritten: 'Antes de ser reescrito', replaced: 'Antes de um app de IA substituir', edited: 'Como foi gerado, antes das suas edições', restored: 'Antes de restaurar uma versão anterior' } satisfies Record<NoteVersionReason, string>,
  },
}
export function noteVersionLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
