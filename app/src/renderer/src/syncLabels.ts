import { language } from '../../shared/i18n'
import type { SyncError, SyncStatus } from '../../main/cloud/sync'

const labels = {
  en: {
    heading: 'Sync between computers',
    enabled: 'Sync between computers',
    enabledHint: 'Your meetings, notes, transcripts, folders and tasks go to the Goma folder in your Google Drive, encrypted on this computer first. API keys and settings stay here.',
    audio: 'Sync audio (compressed)',
    audioHint: 'The compressed recordings go too, so you can listen on your other computers. Recordings over 200 MB stay here.',
    now: 'Sync now', syncing: 'Syncing…',
    never: 'Not synced yet', last: 'Last synced {when}',
    pending: (n: number) => (n === 1 ? '1 change waiting to sync' : `${n} changes waiting to sync`),
    upToDate: 'Everything is up to date',
    off: 'Sync is off on this computer. Your meetings stay only here.',
    needsKey: 'Type your recovery key above to turn on sync on this computer.',
    audioSkipped: (n: number) => (n === 1 ? '1 recording is over 200 MB and stays only here.' : `${n} recordings are over 200 MB and stay only here.`),
    errors: {
      offline: 'No internet connection. Sync picks up again when you’re back online.',
      expired: 'Access to your Google account expired. Sign in again to keep syncing.',
      key: 'This computer’s key can’t open your synced meetings. Sign out and sign in again with the right recovery key.',
      quota: 'Your Google Drive is full. Free up space to keep syncing.',
      failed: 'Couldn’t sync right now. Goma will try again shortly.',
    } satisfies Record<SyncError, string>,
    retry: 'Trying again {when}', justNow: 'just now', soon: 'in a few seconds',
  },
  'pt-BR': {
    heading: 'Sincronização entre computadores',
    enabled: 'Sincronizar entre computadores',
    enabledHint: 'Suas reuniões, notas, transcrições, pastas e tarefas vão para a pasta do Goma no seu Google Drive, criptografadas antes neste computador. Chaves de API e ajustes ficam aqui.',
    audio: 'Sincronizar áudio (compactado)',
    audioHint: 'As gravações compactadas vão junto, para você ouvir nos outros computadores. Gravações acima de 200 MB ficam só aqui.',
    now: 'Sincronizar agora', syncing: 'Sincronizando…',
    never: 'Ainda não sincronizado', last: 'Última sincronização {when}',
    pending: (n: number) => (n === 1 ? '1 alteração aguardando sincronização' : `${n} alterações aguardando sincronização`),
    upToDate: 'Tudo em dia',
    off: 'A sincronização está desligada neste computador. Suas reuniões ficam só aqui.',
    needsKey: 'Digite a chave de recuperação acima para ligar a sincronização neste computador.',
    audioSkipped: (n: number) => (n === 1 ? '1 gravação passa de 200 MB e fica só aqui.' : `${n} gravações passam de 200 MB e ficam só aqui.`),
    errors: {
      offline: 'Sem conexão com a internet. A sincronização volta sozinha quando a conexão voltar.',
      expired: 'O acesso à sua conta Google expirou. Entre de novo para continuar sincronizando.',
      key: 'A chave deste computador não abre as reuniões sincronizadas. Saia e entre de novo com a chave de recuperação certa.',
      quota: 'Seu Google Drive está cheio. Libere espaço para continuar sincronizando.',
      failed: 'Não foi possível sincronizar agora. O Goma tenta de novo em instantes.',
    } satisfies Record<SyncError, string>,
    retry: 'Nova tentativa {when}', justNow: 'agora há pouco', soon: 'em alguns segundos',
  },
}
export function syncLabels() { return labels[language() === 'pt-BR' ? 'pt-BR' : 'en'] }

/** "5 minutes ago", "in 30 seconds", in the app's language */
export function relativeTime(at: number, now = Date.now()): string {
  const lang = language() === 'pt-BR' ? 'pt-BR' : 'en'
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  const s = Math.round((at - now) / 1000)
  if (Math.abs(s) < 45) return s < 0 ? syncLabels().justNow : syncLabels().soon
  const m = Math.round(s / 60)
  if (Math.abs(m) < 60) return rtf.format(m, 'minute')
  const h = Math.round(m / 60)
  if (Math.abs(h) < 24) return rtf.format(h, 'hour')
  return rtf.format(Math.round(h / 24), 'day')
}

/** the one line under the switch: what sync is doing, or why it stopped */
export function syncLine(s: SyncStatus, now = Date.now()): { text: string; tone: 'ok' | 'busy' | 'warn' } {
  const l = syncLabels()
  if (s.state === 'syncing') return { text: l.syncing, tone: 'busy' }
  if (s.state === 'paused' && s.error) return { text: l.errors[s.error], tone: 'warn' }
  if (s.state === 'needs-key') return { text: l.needsKey, tone: 'warn' }
  if (s.state === 'off' || !s.enabled) return { text: l.off, tone: 'ok' }
  return { text: s.lastSyncAt ? l.last.replace('{when}', relativeTime(s.lastSyncAt, now)) : l.never, tone: 'ok' }
}
