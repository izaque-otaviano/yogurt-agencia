import { language } from '../../shared/i18n'
import { secretLabels } from '../../shared/secretLabels'

const labels = {
  en: {
    heading: 'Google account',
    intro: 'Sign in to see your Google Calendar here and keep your meetings in sync between your computers. Everything is encrypted before it leaves this computer.',
    signIn: 'Sign in with Google', waiting: 'Finish signing in in your browser…',
    notConfigured: 'Google sign-in is not available in this version of Goma. Use a calendar link, just below.',
    errors: { cancelled: 'Sign-in was cancelled. Try again when you’re ready.', scopes: 'Goma needs both Google Calendar and Drive. Sign in again and keep both boxes ticked.', timeout: 'The browser didn’t answer in time. Try again.', failed: 'Google didn’t finish the sign-in. Try again.', offline: 'Couldn’t reach Google. Check your connection and try again.', 'not-configured': 'Google sign-in isn’t set up in this copy.', 'no-keychain': secretLabels('en').noKeychain },
    signedInAs: 'Signed in as {email}', calendarOn: 'Google Calendar is on, and your meetings can sync between your computers (below).',
    showKey: 'Show recovery key', signOut: 'Sign out', signOutConfirm: 'Sign out of Google on this computer? Your meetings stay here.',
    needsKey: 'This account already has a recovery key. Type it to use your synced meetings on this computer.',
    keyLabel: 'Recovery key', keyPlaceholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX', unlock: 'Unlock',
    keyErrors: { length: 'A recovery key has 28 letters and numbers, in 7 groups of 4.', typo: 'One of the characters is wrong. Check the key and try again.', 'wrong-key': 'That isn’t this account’s recovery key.', offline: 'Couldn’t reach Google Drive. Check your connection and try again.', 'no-keychain': secretLabels('en').noKeychain },
    keyTitle: 'Your recovery key', keyWhy: 'You type this key once on each new computer. Keep it somewhere safe outside this computer, like a password manager.',
    keyWarn: 'Without the key and without any of your computers, the synced copy can’t be opened, not even by Google.',
    copy: 'Copy key', copied: 'Copied', saved: 'I saved the key somewhere safe', done: 'Done', close: 'Close',
  },
  'pt-BR': {
    heading: 'Conta Google',
    intro: 'Entre para ver seu Google Agenda aqui e manter as reuniões sincronizadas entre seus computadores. Tudo é criptografado antes de sair deste computador.',
    signIn: 'Entrar com Google', waiting: 'Termine de entrar no navegador…',
    notConfigured: 'O login do Google não está disponível nesta versão do Goma. Use um calendário por link, logo abaixo.',
    errors: { cancelled: 'O login foi cancelado. Tente de novo quando quiser.', scopes: 'O Goma precisa do Google Agenda e do Drive. Entre de novo e deixe as duas opções marcadas.', timeout: 'O navegador não respondeu a tempo. Tente de novo.', failed: 'O Google não concluiu o login. Tente de novo.', offline: 'Não foi possível falar com o Google. Confira a conexão e tente de novo.', 'not-configured': 'O login do Google não está configurado nesta cópia.', 'no-keychain': secretLabels('pt-BR').noKeychain },
    signedInAs: 'Conectado como {email}', calendarOn: 'O Google Agenda está ligado, e suas reuniões podem ser sincronizadas entre seus computadores (abaixo).',
    showKey: 'Ver chave de recuperação', signOut: 'Sair', signOutConfirm: 'Sair da conta Google neste computador? Suas reuniões continuam aqui.',
    needsKey: 'Esta conta já tem uma chave de recuperação. Digite a chave para usar as reuniões sincronizadas neste computador.',
    keyLabel: 'Chave de recuperação', keyPlaceholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX', unlock: 'Desbloquear',
    keyErrors: { length: 'A chave tem 28 letras e números, em 7 grupos de 4.', typo: 'Algum caractere está errado. Confira a chave e tente de novo.', 'wrong-key': 'Essa não é a chave de recuperação desta conta.', offline: 'Não foi possível falar com o Google Drive. Confira a conexão e tente de novo.', 'no-keychain': secretLabels('pt-BR').noKeychain },
    keyTitle: 'Sua chave de recuperação', keyWhy: 'Você digita esta chave uma vez em cada computador novo. Guarde num lugar seguro fora deste computador, como um gerenciador de senhas.',
    keyWarn: 'Sem a chave e sem nenhum dos seus computadores, a cópia sincronizada não pode ser aberta, nem pelo Google.',
    copy: 'Copiar chave', copied: 'Copiada', saved: 'Guardei a chave num lugar seguro', done: 'Concluir', close: 'Fechar',
  },
}
export function accountLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }
