import { language } from './i18n'

/** Yogurt Agência's update texts (the Mac's download offer), in English and Brazilian Portuguese like its other additions */
const labels = {
  en: {
    available: 'Yogurt Agência {version} is available',
    click: 'Click to download the new version.',
    status: 'Version {version} is available',
    download: 'Download version {version}',
    automaticMac: 'Check for updates automatically',
    automaticMacDescription: 'Checks for new versions in the background and lets you know when one is available.',
  },
  'pt-BR': {
    available: 'Yogurt Agência {version} disponível',
    click: 'Clique para baixar a nova versão.',
    status: 'A versão {version} está disponível',
    download: 'Baixar versão {version}',
    automaticMac: 'Procurar atualizações automaticamente',
    automaticMacDescription: 'Procura novas versões em segundo plano e avisa quando houver uma disponível.',
  },
}
export function updateLabels(version: string) {
  const l = labels[language() === 'pt-BR' ? 'pt-BR' : 'en']
  return { ...l, available: l.available.replace('{version}', version), status: l.status.replace('{version}', version), download: l.download.replace('{version}', version) }
}
