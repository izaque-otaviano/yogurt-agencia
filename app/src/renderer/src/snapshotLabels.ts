import { language } from '../../shared/i18n'

const labels = {
  en: {
    capture: 'Capture window', snapshots: 'Captures', choose: 'Choose a window', window: 'Window',
    noWindows: 'No windows are available. Open the window you want to capture and try again.',
    permission: 'Allow screen recording for Yogurt in System Settings.',
    unavailable: 'Window capture is available while the meeting is recording.',
    windowGone: 'The selected window is unavailable. Refresh the list and try again.',
    failed: 'Couldn’t save the capture.', remove: 'Delete capture', deleteConfirm: 'Delete this image from the meeting and its linked tasks?',
    open: 'View capture', attach: 'Attach capture', time: 'Time of capture', noAttachment: 'No capture', imported: 'Captures imported',
  },
  'pt-BR': {
    capture: 'Capturar janela', snapshots: 'Capturas', choose: 'Escolha uma janela', window: 'Janela',
    noWindows: 'Nenhuma janela disponível. Abra a janela que deseja capturar e tente de novo.',
    permission: 'Permita que o Yogurt capture a tela nos Ajustes do Sistema.',
    unavailable: 'A captura de janela está disponível enquanto a reunião é gravada.',
    windowGone: 'A janela selecionada ficou indisponível. Atualize a lista e tente de novo.',
    failed: 'Não foi possível salvar a captura.', remove: 'Excluir captura', deleteConfirm: 'Excluir esta imagem da reunião e das pendências vinculadas?',
    open: 'Ver captura', attach: 'Vincular captura', time: 'Horário da captura', noAttachment: 'Sem captura', imported: 'Capturas importadas',
  },
}
export function snapshotLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
