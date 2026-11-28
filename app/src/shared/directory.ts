import type { Person } from './types'
import { companyDomain, companyLabel, emailName, personEmail } from './people'
import { searchPersonKey } from './searchPeople'

/** Someone met in at least one meeting: one row per email address, or per name when there is none. */
export type DirectoryPerson = {
  /** URL-safe: the base64url of their search key (email:… or name:…) */
  key: string
  name: string
  email: string | null
  /** the company domain, null for personal or missing addresses */
  domain: string | null
  meetings: number
  lastMet: number
}
/** A company is an email domain, personal mail providers excluded. */
export type DirectoryCompany = { domain: string; label: string; people: number; meetings: number; lastMet: number }
export type DirectoryMeeting = { id: string; startedAt: number; attendees: Person[]; ownEmail?: string | null }

const base64url = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const personKey = (person: Person) => base64url(searchPersonKey(person))
/** The person a key names (their address, or their name when they have none); undefined for a key that is not one. */
export function personOfKey(key: string): Person | undefined {
  try {
    const binary = atob(key.replace(/-/g, '+').replace(/_/g, '/'))
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0)))
    if (text.startsWith('email:') && text.length > 6) return { name: emailName(text.slice(6)), email: text.slice(6) }
    if (text.startsWith('name:') && text.slice(5).trim()) return { name: text.slice(5), email: null }
  } catch { /* not a key */ }
  return undefined
}
export const isPersonKey = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{4,600}$/.test(value)
export const isCompanyDomain = (value: unknown): value is string => typeof value === 'string' && value.length <= 253
  && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(value)

/** Attendees without a name or address, and the person themself, are not people they met. */
const counted = (p: Person, own: Set<string>, me: string) => {
  if (p.email?.trim()) return !own.has(personEmail(p.email))
  const name = p.name.trim()
  return !!name && !name.includes('@') && name.toLocaleLowerCase() !== me.trim().toLocaleLowerCase()
}

/** Everyone met, most recently met first; a meeting counts once per person however often they are listed. */
export function aggregatePeople(meetings: DirectoryMeeting[], ownEmails: string[] = [], me = ''): DirectoryPerson[] {
  const own = new Set(ownEmails.map(personEmail))
  const people = new Map<string, DirectoryPerson & { ids: Set<string> }>()
  for (const m of meetings) {
    const mine = new Set(own)
    if (m.ownEmail?.trim()) mine.add(personEmail(m.ownEmail))
    for (const p of m.attendees) {
      if (!counted(p, mine, me)) continue
      const email = p.email?.trim() ? personEmail(p.email) : null
      const key = personKey(email ? { name: p.name, email } : p)
      const row = people.get(key) ?? { key, name: p.name.trim() || (email ? emailName(email) : ''), email, domain: companyDomain(email), meetings: 0, lastMet: m.startedAt, ids: new Set() }
      if (row.ids.has(m.id)) continue
      row.ids.add(m.id); row.meetings++
      if (m.startedAt >= row.lastMet) { row.lastMet = m.startedAt; if (p.name.trim()) row.name = p.name.trim() }
      people.set(key, row)
    }
  }
  return [...people.values()].map(({ ids: _ids, ...p }) => p)
    .sort((a, b) => b.lastMet - a.lastMet || a.name.localeCompare(b.name))
}

/** Companies of the people met, most recently met first; meetings counted once per company. */
export function aggregateCompanies(meetings: DirectoryMeeting[], ownEmails: string[] = []): DirectoryCompany[] {
  const own = new Set(ownEmails.map(personEmail))
  const companies = new Map<string, DirectoryCompany & { emails: Set<string> }>()
  for (const m of meetings) {
    const seen = new Set<string>()
    for (const p of m.attendees) {
      if (!p.email?.trim()) continue
      const email = personEmail(p.email), domain = companyDomain(email)
      if (!domain || own.has(email) || (m.ownEmail && personEmail(m.ownEmail) === email)) continue
      const row = companies.get(domain) ?? { domain, label: companyLabel(domain), people: 0, meetings: 0, lastMet: m.startedAt, emails: new Set() }
      if (!row.emails.has(email)) { row.emails.add(email); row.people++ }
      if (!seen.has(domain)) { seen.add(domain); row.meetings++; row.lastMet = Math.max(row.lastMet, m.startedAt) }
      companies.set(domain, row)
    }
  }
  return [...companies.values()].map(({ emails: _emails, ...c }) => c)
    .sort((a, b) => b.lastMet - a.lastMet || a.label.localeCompare(b.label))
}

/** The meetings this person attended, by their key. */
export const meetingsWith = (meetings: DirectoryMeeting[], key: string) =>
  meetings.filter(m => m.attendees.some(p => (p.name.trim() || p.email?.trim()) && personKey(p) === key)).map(m => m.id)
/** The meetings anyone from this company attended (the person's own address excluded). */
export const meetingsAt = (meetings: DirectoryMeeting[], domain: string, ownEmails: string[] = []) => {
  const own = new Set(ownEmails.map(personEmail))
  return meetings.filter(m => m.attendees.some(p => p.email?.trim() && !own.has(personEmail(p.email)) && (!m.ownEmail || personEmail(m.ownEmail) !== personEmail(p.email))
    && companyDomain(p.email) === domain)).map(m => m.id)
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/\s+/g, ' ').trim()
/** Open tasks owned by this person or naming them in full (a first name alone is too ambiguous). */
export function tasksMentioning<T extends { title: string; owner: string; status: string }>(tasks: T[], person: Pick<DirectoryPerson, 'name' | 'email'>): T[] {
  const name = fold(person.name), email = person.email ? personEmail(person.email) : ''
  const full = name.split(' ').length > 1
  const words = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}@.+_-]+/gu, ' ')} `
  return tasks.filter(task => {
    if (task.status === 'done') return false
    const owner = words(task.owner), title = words(task.title)
    if (email && (owner.includes(` ${email} `) || title.includes(` ${email} `))) return true
    if (!name) return false
    if (fold(task.owner) === name) return true
    return full && (owner.includes(` ${name} `) || title.includes(` ${name} `))
  })
}
