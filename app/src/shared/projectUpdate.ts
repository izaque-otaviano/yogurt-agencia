import type { TaskStatus } from './projectTasks'
import { isProjectDate } from './taskSuggestions'

export type ProjectUpdate = {
  name: string
  approvals: Array<{ title: string; version: string }>
  tasks: Array<{ title: string; status: TaskStatus; due: string }>
}

type UpdateSection = 'approved' | TaskStatus
const copy = {
  'pt-BR': {
    intro: (name: string) => `Olá! Segue a atualização do projeto ${name}.`,
    approved: 'Aprovado', done: 'Concluído', doing: 'Em andamento', open: 'Próximos passos', waiting: 'Aguardando retorno de vocês',
    deadline: (date: string) => `prazo em ${date}`,
  },
  en: {
    intro: (name: string) => `Hi! Here’s the update for ${name}.`,
    approved: 'Approved', done: 'Completed', doing: 'In progress', open: 'Next steps', waiting: 'Waiting on your input',
    deadline: (date: string) => `due ${date}`,
  },
}
const sections: UpdateSection[] = ['approved', 'done', 'doing', 'open', 'waiting']
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Plain text with WhatsApp-compatible headings. Dates represent deadlines, never completion dates. */
export function formatProjectUpdate(update: ProjectUpdate, locale: string): string {
  const language = locale === 'pt-BR' ? 'pt-BR' : 'en'
  const words = copy[language]
  const dateFormat = new Intl.DateTimeFormat(language, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
  const groups: Record<UpdateSection, string[]> = { approved: [], done: [], doing: [], open: [], waiting: [] }
  for (const item of update.approvals) {
    const title = oneLine(item.title)
    const version = oneLine(item.version)
    if (title && version) groups.approved.push(`${title} · ${version}`)
  }
  for (const item of update.tasks) {
    const title = oneLine(item.title)
    if (!title) continue
    const deadline = item.status !== 'done' && isProjectDate(item.due)
      ? words.deadline(dateFormat.format(new Date(item.due))) : ''
    groups[item.status].push(deadline ? `${title} — ${deadline}` : title)
  }
  const body = sections.flatMap(section => groups[section].length
    ? [`*${words[section]}*\n` + groups[section].map(item => `• ${item}`).join('\n')] : [])
  return body.length ? [words.intro(oneLine(update.name)), ...body].join('\n\n') : ''
}
