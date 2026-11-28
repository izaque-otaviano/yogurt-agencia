import { afterEach, describe, expect, it } from 'vitest'
import { openStore } from '../src/main/store'
import { Library } from '../src/main/library/store'
import { companyDomain } from '../src/shared/people'
import { isCompanyDomain, isPersonKey, personKey, personOfKey, tasksMentioning } from '../src/shared/directory'
import { askDestination, chipScope } from '../src/shared/askContext'
import type { Person } from '../src/shared/types'

const stores: ReturnType<typeof openStore>[] = []
afterEach(() => stores.splice(0).forEach(s => s.close()))
const fresh = () => { const s = openStore(':memory:'); stores.push(s); return s }
const meet = (s: ReturnType<typeof fresh>, title: string, startedAt: number, attendees: Person[], o: { state?: 'done' | 'prepared'; ownEmail?: string } = {}) =>
  s.createMeeting({ title, startedAt, endedAt: startedAt + 1, eventId: o.ownEmail ? `ev-${title}` : null, ownEmail: o.ownEmail, app: null, attendees, state: o.state ?? 'done' })

const ann = { name: 'Ann Lee', email: 'Ann@Acme.example' }, bo = { name: 'Bo Park', email: 'bo@acme.example' }
const cy = { name: 'Cy Ho', email: 'cy@gmail.com' }, di = { name: 'Di Wu', email: null }

describe('favorites', () => {
  it('stars and unstars a meeting and lists only favorites when asked', () => {
    const s = fresh()
    const a = meet(s, 'Kickoff', 10, [ann]), b = meet(s, 'Review', 20, [bo])
    expect(s.meeting(a.id)?.starred).toBeUndefined()
    expect(s.setStarred(a.id, true)).toBe(true)
    expect(s.meeting(a.id)?.starred).toBe(true)
    expect(s.meetingCards({ limit: 10, starred: true }).map(m => m.id)).toEqual([a.id])
    expect(s.meetingCards({ limit: 10 }).map(m => m.id)).toEqual([b.id, a.id])
    expect(s.setStarred(a.id, false)).toBe(true)
    expect(s.meetingCards({ limit: 10, starred: true })).toEqual([])
    expect(s.setStarred('missing', true)).toBe(false)
  })
  it('keeps favorites in the Trash out of the list until restored', () => {
    const s = fresh()
    const a = meet(s, 'Kickoff', 10, [ann])
    s.setStarred(a.id, true); s.trashMeeting(a.id)
    expect(s.meetingCards({ limit: 10, starred: true })).toEqual([])
    s.restoreMeeting(a.id)
    expect(s.meetingCards({ limit: 10, starred: true }).map(m => m.id)).toEqual([a.id])
  })
  it('adds the column to a database from before favorites', () => {
    const s = fresh()
    expect((s.db.prepare('PRAGMA table_info(meetings)').all() as Array<{ name: string }>).some(c => c.name === 'starred')).toBe(true)
  })
})

describe('people', () => {
  it('aggregates everyone met by address or name, with meeting counts and the last time met', () => {
    const s = fresh()
    meet(s, 'One', 10, [ann, cy])
    meet(s, 'Two', 30, [{ name: 'Ann', email: 'ann@acme.example' }, bo, di])
    meet(s, 'Three', 20, [ann, ann])
    meet(s, 'Upcoming', 99, [ann, bo], { state: 'prepared' })
    const trashed = meet(s, 'Gone', 50, [cy]); s.trashMeeting(trashed.id)
    const people = s.people()
    expect(people.map(p => [p.email, p.meetings, p.lastMet])).toEqual([
      ['ann@acme.example', 3, 30], ['bo@acme.example', 1, 30], [null, 1, 30], ['cy@gmail.com', 1, 10],
    ])
    expect(people[0].domain).toBe('acme.example')
    expect(people.find(p => p.email === 'cy@gmail.com')?.domain).toBeNull()
    expect(people.find(p => p.email === null)?.name).toBe('Di Wu')
    expect(people.every(p => isPersonKey(p.key))).toBe(true)
  })
  it('leaves out the person themself, by their own address or their name', () => {
    const s = fresh()
    meet(s, 'Linked', 10, [ann, { name: 'Sam', email: 'sam@studio.example' }], { ownEmail: 'sam@studio.example' })
    meet(s, 'Typed', 20, [{ name: 'Sam Rivera', email: null }, bo])
    expect(s.people('Sam Rivera').map(p => p.email)).toEqual(['bo@acme.example', 'ann@acme.example'])
  })
  it('reads one person with their meetings newest first, and the meetings Ask reads for them', () => {
    const s = fresh()
    const one = meet(s, 'One', 10, [ann]), two = meet(s, 'Two', 30, [ann, bo])
    meet(s, 'Other', 20, [bo])
    const key = personKey({ name: '', email: 'ann@acme.example' })
    const found = s.person(key)
    expect(found?.person.name).toBe('Ann Lee')
    expect(found?.meetings.map(m => m.id)).toEqual([two.id, one.id])
    expect(s.personMeetingIds(key)).toEqual([two.id, one.id])
    expect(s.person(personKey({ name: 'Nobody', email: null }))).toBeUndefined()
    const lib = new Library(s.db)
    expect(lib.scope([{ kind: 'person', id: key }])).toEqual([two.id, one.id])
    expect(lib.describe([{ kind: 'person', id: key }])[0].title).toBe('Ann Lee')
  })
})

describe('companies', () => {
  it('groups by email domain, leaving out personal mail providers and the own address', () => {
    const s = fresh()
    meet(s, 'One', 10, [ann, bo, cy])
    meet(s, 'Two', 30, [bo, { name: 'Me', email: 'me@studio.example' }], { ownEmail: 'me@studio.example' })
    meet(s, 'Three', 20, [{ name: 'Eve', email: 'eve@beta.example' }])
    expect(s.companies()).toEqual([
      { domain: 'acme.example', label: 'Acme', people: 2, meetings: 2, lastMet: 30 },
      { domain: 'beta.example', label: 'Beta', people: 1, meetings: 1, lastMet: 20 },
    ])
  })
  it('reads one company with its people and meetings, and scopes Ask to them', () => {
    const s = fresh()
    const one = meet(s, 'One', 10, [ann]), two = meet(s, 'Two', 30, [bo, cy])
    meet(s, 'Other', 20, [cy])
    const found = s.company('acme.example')
    expect(found?.people.map(p => p.email)).toEqual(['bo@acme.example', 'ann@acme.example'])
    expect(found?.meetings.map(m => m.id)).toEqual([two.id, one.id])
    expect(s.company('gmail.com')).toBeUndefined()
    const lib = new Library(s.db)
    expect(lib.scope([{ kind: 'company', id: 'acme.example' }])).toEqual([two.id, one.id])
    expect(lib.describe([{ kind: 'company', id: 'acme.example' }])[0].title).toBe('Acme')
  })
})

describe('directory helpers', () => {
  it('round-trips person keys and checks routes and chips', () => {
    expect(personOfKey(personKey({ name: 'x', email: 'Zoë@Acme.example' }))).toEqual({ name: 'Zoë', email: 'zoë@acme.example' })
    expect(personOfKey(personKey({ name: ' Ana  Souza ', email: null }))).toEqual({ name: 'ana souza', email: null })
    expect(personOfKey('not-a-key')).toBeUndefined()
    expect(isCompanyDomain('acme.com.br')).toBe(true)
    expect(isCompanyDomain('../etc')).toBe(false)
    expect(companyDomain('a@outlook.com.br')).toBeNull()
    expect(companyDomain('a@agencia.com.br')).toBe('agencia.com.br')
    expect(askDestination('/people/abcd')).toEqual({ kind: 'conversation', chips: [{ kind: 'person', id: 'abcd' }] })
    expect(askDestination('/companies/acme.example')).toEqual({ kind: 'conversation', chips: [{ kind: 'company', id: 'acme.example' }] })
    expect(chipScope([{ kind: 'person', id: 'k' }], id => id !== 'gone', () => [], () => ['a', 'gone'])).toEqual(['a'])
  })
  it('finds open tasks owned by or naming a person in full', () => {
    const tasks = [
      { title: 'Send the layout', owner: 'Ann Lee', status: 'open' },
      { title: 'Review with ann lee tomorrow', owner: 'Bo', status: 'doing' },
      { title: 'Ping Ann', owner: 'Bo', status: 'open' },
      { title: 'Old', owner: 'ann lee', status: 'done' },
      { title: 'Mail', owner: 'ann@acme.example', status: 'waiting' },
    ]
    expect(tasksMentioning(tasks, { name: 'Ann Lee', email: 'ann@acme.example' }).map(t => t.title)).toEqual(['Send the layout', 'Review with ann lee tomorrow', 'Mail'])
    expect(tasksMentioning(tasks, { name: 'Ann', email: null }).map(t => t.title)).toEqual([])
  })
})
