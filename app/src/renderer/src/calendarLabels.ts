import { language } from '../../shared/i18n'

/** Yogurt Agência: Settings → Calendars, the Google account's calendars (English and Brazilian Portuguese) */
const labels = {
  en: {
    errors: {
      offline: 'Couldn’t reach Google to list your calendars. Check your connection; Yogurt keeps the last list it read.',
      expired: 'Your Google access expired or was removed. Sign in again under Google account to see your calendars.',
      denied: 'Google didn’t allow reading your calendars. Sign in again and keep Google Calendar ticked.',
      failed: 'Google didn’t answer with your calendars. Try again in a moment.',
    },
  },
  'pt-BR': {
    errors: {
      offline: 'Não foi possível falar com o Google para listar suas agendas. Confira a conexão; o Yogurt mantém a última lista que leu.',
      expired: 'O acesso ao Google expirou ou foi removido. Entre de novo em Conta Google para ver suas agendas.',
      denied: 'O Google não permitiu ler suas agendas. Entre de novo e deixe o Google Agenda marcado.',
      failed: 'O Google não respondeu com suas agendas. Tente de novo em instantes.',
    },
  },
}
export const calendarLabels = () => labels[language() === 'pt-BR' ? 'pt-BR' : 'en']
