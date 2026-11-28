import { language } from './i18n'

/** Yogurt Agência: words for the text and JSON exports (the save dialog in main, the Share menu in the window) */
const labels = {
  en: { exportText: 'Export as text', exportJson: 'Export as JSON', textFiles: 'Text', saveText: 'Save as text (.txt)…', saveJson: 'Save as JSON…' },
  'pt-BR': { exportText: 'Exportar como texto', exportJson: 'Exportar como JSON', textFiles: 'Texto', saveText: 'Salvar como texto (.txt)…', saveJson: 'Salvar como JSON…' },
}
export function exportLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
