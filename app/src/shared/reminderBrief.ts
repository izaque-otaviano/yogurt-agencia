// Goma: the one line of the pre-meeting brief that goes in the reminder ("3 pendências com Estúdio Norte · última
// reunião: seguir com a versão 2"), and which client folder a calendar event belongs to.
import type { MeetingBrief } from './projectTasks'
import type { Person } from './types'
import { companyDomain } from './people'

export type FolderEvidence = {
  id: string; name: string
  /** everyone with an address seen in the folder's meetings (any case) */
  emails: string[]
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const email = (p: Pick<Person, 'email'>) => p.email?.trim().toLowerCase() || ''

/**
 * The folder an event is about, or null when nothing says so clearly. People count most (an address met in the
 * folder's meetings), then their company (the same non-personal domain), then the folder's name in the title.
 * A tie is no answer: a wrong client in a reminder is worse than none.
 */
export function matchEventFolder(event: { title: string; attendees: Pick<Person, 'email'>[] }, folders: FolderEvidence[], own: Array<string | null | undefined> = []): string | null {
  const mine = new Set(own.map(e => e?.trim().toLowerCase()).filter(Boolean))
  const guests = [...new Set(event.attendees.map(email).filter(e => e && !mine.has(e)))]
  const domains = new Set(guests.map(companyDomain).filter((d): d is string => !!d))
  const scored = folders.map(f => {
    const known = new Set(f.emails.map(e => e.trim().toLowerCase()).filter(e => e && !mine.has(e)))
    const people = guests.filter(e => known.has(e)).length
    const companies = [...domains].filter(d => [...known].some(e => companyDomain(e) === d)).length
    return { id: f.id, score: people * 10 + companies }
  }).filter(f => f.score > 0).sort((a, b) => b.score - a.score)
  if (scored.length && (scored.length === 1 || scored[0].score > scored[1].score)) return scored[0].id
  if (scored.length) return null
  const title = ` ${fold(event.title)} `
  const named = folders.filter(f => fold(f.name).length >= 3 && title.includes(` ${fold(f.name)} `))
    .sort((a, b) => fold(b.name).length - fold(a.name).length)
  if (named.length === 1 || (named.length > 1 && fold(named[0].name).length > fold(named[1].name).length)) return named[0].id
  return null
}

const labels = {
  en: { tasks: (n: number, name: string) => `${n} open task${n === 1 ? '' : 's'} with ${name}`, last: 'last meeting' },
  'pt-BR': { tasks: (n: number, name: string) => `${n} ${n === 1 ? 'pendência' : 'pendências'} com ${name}`, last: 'última reunião' },
}
const clip = (text: string, max: number) => {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim())
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('').trimEnd()}…`
}
/** how long the whole line may be: a notification shows two short lines */
export const BRIEF_LINE_MAX = 120

/**
 * The most useful line of a brief: how many open tasks there are with the client and what was decided last time
 * (the newest meeting's first recorded approval, else its first decision). null when the brief has neither, so the reminder stays as it was.
 */
export function briefLine(brief: MeetingBrief, folderName: string, language: string): string | null {
  const l = labels[language === 'pt-BR' ? 'pt-BR' : 'en']
  const open = brief.tasks.filter(task => task.status !== 'done').length
  const last = brief.recent[0]
  const decided = [...(last?.approvals ?? []), ...(last?.decisions ?? [])].find(item => item.trim())
  const name = clip(folderName, 40)
  const parts = [open > 0 ? l.tasks(open, name) : !decided ? null : name, decided ? `${l.last}: ${clip(decided, 70)}` : null].filter(Boolean)
  return parts.length && (open > 0 || decided) ? clip(parts.join(' · '), BRIEF_LINE_MAX) : null
}
