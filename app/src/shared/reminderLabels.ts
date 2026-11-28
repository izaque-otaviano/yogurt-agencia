import { language } from './i18n'

/** Yogurt Agência's meeting reminders (a notification a few minutes before a call), in English and Brazilian Portuguese */
const labels = {
  en: {
    setting: 'Remind me before meetings', description: 'A notification before calendar events with a call link or other people. Click it to open the meeting’s note.',
    off: 'Off', minutes: '{n} min before', soon: 'Starts in {n} min', now: 'Starting now', join: 'Join and record',
  },
  'pt-BR': {
    setting: 'Avisar antes das reuniões', description: 'Uma notificação antes dos eventos da agenda com link de chamada ou outros participantes. Clique para abrir a nota da reunião.',
    off: 'Desligado', minutes: '{n} min antes', soon: 'Começa em {n} min', now: 'Começando agora', join: 'Entrar e gravar',
  },
}
export const reminderLabels = () => labels[language() === 'pt-BR' ? 'pt-BR' : 'en']
/** "Starts in 5 min", or "Starting now" under a minute */
export function reminderWhen(leadMs: number): string {
  const l = reminderLabels(), n = Math.round(leadMs / 60_000)
  return n < 1 ? l.now : l.soon.replace('{n}', String(n))
}
