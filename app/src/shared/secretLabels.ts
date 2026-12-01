import { language } from './i18n'

/** Goma: what is said when a key, token or calendar address can't be kept safely on this computer (pt-BR first, English as the fallback) */
const labels = {
  en: {
    noKeychain: 'Goma couldn’t save this securely: this computer has no system keychain turned on (on Linux, GNOME Keyring or KWallet). Turn one on and try again. Nothing was saved.',
  },
  'pt-BR': {
    noKeychain: 'Não foi possível guardar com segurança: este computador não tem um cofre de senhas do sistema ativo (no Linux, o GNOME Keyring ou o KWallet). Ative um e tente de novo. Nada foi salvo.',
  },
}
export function secretLabels(lang: string = language()) { return labels[lang === 'pt-BR' ? 'pt-BR' : 'en'] }
