import { language } from './i18n'

/** Yogurt Agência's update texts (the Mac's download offer), in English and Brazilian Portuguese like its other additions */
const labels = {
  en: { available: 'Yogurt Agência {version} is available', click: 'Click to download the new version.', status: 'Version {version} is available', download: 'Download version {version}' },
  'pt-BR': { available: 'Yogurt Agência {version} disponível', click: 'Clique para baixar a nova versão.', status: 'A versão {version} está disponível', download: 'Baixar versão {version}' },
}
export function updateLabels(version: string) {
  const l = labels[language() === 'pt-BR' ? 'pt-BR' : 'en']
  return { available: l.available.replace('{version}', version), click: l.click, status: l.status.replace('{version}', version), download: l.download.replace('{version}', version) }
}
