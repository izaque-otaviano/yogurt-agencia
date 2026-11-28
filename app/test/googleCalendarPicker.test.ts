import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAccount } from '../src/main/cloud/account'
import { googleCalendarList, GoogleCalendarError, mapCalendarList } from '../src/main/cloud/googleCalendar'
import { accountOf, calendarEnabled, chooseCalendar } from '../src/main/calendarChoice'

const LIST = [
  { id: 'feriados#pt', summary: 'Feriados no Brasil', selected: false, backgroundColor: '#16A765' },
  { id: 'eu@gmail.com', summary: 'eu@gmail.com', summaryOverride: 'Pessoal', primary: true, backgroundColor: '#9fe1e7' },
  { id: 'clientes', summary: 'Clientes', backgroundColor: 'red' },
  { id: 'velha', summary: 'Removida', hidden: true },
]

describe('Google calendar list', () => {
  it('maps calendarList: name (override first), colour, whether Google shows it; primary first, removed ones left out', () => {
    expect(mapCalendarList(LIST)).toEqual([
      { id: 'eu@gmail.com', name: 'Pessoal', color: '#9fe1e7', selected: true, primary: true },
      { id: 'clientes', name: 'Clientes', color: null, selected: true, primary: false },
      { id: 'feriados#pt', name: 'Feriados no Brasil', color: '#16a765', selected: false, primary: false },
    ])
    expect(mapCalendarList(undefined)).toEqual([])
  })
  it('a refused token is "expired", no answer is "offline"', async () => {
    const refused = (async () => new Response('', { status: 401 })) as unknown as typeof fetch
    await expect(googleCalendarList(async () => 'tk', refused)).rejects.toMatchObject({ kind: 'expired' })
    const down = (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    await expect(googleCalendarList(async () => 'tk', down)).rejects.toBeInstanceOf(GoogleCalendarError)
    await expect(googleCalendarList(async () => 'tk', down)).rejects.toMatchObject({ kind: 'offline' })
  })
})

describe('choosing calendars', () => {
  const all = [{ id: 'google:eu@gmail.com:eu@gmail.com' }, { id: 'google:eu@gmail.com:feriados#pt', defaultHidden: true }, { id: 'mac-1' }]
  it('hidden turns one off; one off by default is on only once turned on', () => {
    expect(calendarEnabled(all[0], [], [])).toBe(true)
    expect(calendarEnabled(all[1], [], [])).toBe(false)
    expect(calendarEnabled(all[1], [], [all[1].id])).toBe(true)
    expect(calendarEnabled(all[2], ['mac-1'], [])).toBe(false)
    expect(chooseCalendar(all, all[1].id, true, [], [])).toEqual({ hidden: [], shown: [all[1].id] })
    expect(chooseCalendar(all, all[1].id, false, [], [all[1].id])).toEqual({ hidden: [all[1].id], shown: [] })
  })
  it('an account turned off as a whole (older settings) opens up one calendar at a time', () => {
    expect(accountOf(all[0].id)).toBe('google:eu@gmail.com')
    expect(accountOf('google:eu@gmail.com')).toBe(null)
    expect(calendarEnabled(all[0], ['google:eu@gmail.com'], [])).toBe(false)
    const next = chooseCalendar(all, all[0].id, true, ['google:eu@gmail.com'], [])
    expect(next.hidden).toEqual([all[1].id])
    expect(calendarEnabled(all[0], next.hidden, next.shown)).toBe(true)
    expect(calendarEnabled(all[1], next.hidden, next.shown)).toBe(false)
  })
})

describe('the Google account as calendar sources', () => {
  const signedIn = () => {
    const file = join(mkdtempSync(join(tmpdir(), 'gcal-')), 'account.json')
    const tokens = { access: 'a', expiresAt: Date.now() + 3_600_000, refresh: 'r', email: 'eu@gmail.com', scopes: [] }
    writeFileSync(file, JSON.stringify({ email: 'eu@gmail.com', tokens: 'sealed:' + Buffer.from(JSON.stringify(tokens)).toString('base64'), dataKey: 'x' }))
    return file
  }
  const make = (fetcher: typeof fetch, shown: string[] = []) => createAccount({
    file: signedIn(), client: { id: 'id', secret: 's' }, seal: s => s, open: s => Buffer.from(s.slice(7), 'base64').toString(),
    openExternal: async () => {}, changed: () => {}, fetcher, shownCalendars: () => shown,
  })
  const start = new Date(Date.now() + 3_600_000).toISOString(), end = new Date(Date.now() + 5_400_000).toISOString()
  const asked: string[] = []
  const google = (async (url: string) => {
    asked.push(String(url))
    if (String(url).includes('calendarList')) return Response.json({ items: LIST })
    return Response.json({ items: [{ id: `ev-${decodeURIComponent(String(url).split('/calendars/')[1].split('/')[0])}`, summary: 'Reunião', start: { dateTime: start }, end: { dateTime: end },
      attendees: [{ email: 'eu@gmail.com', self: true, responseStatus: 'declined' }, { email: 'm@x.com', displayName: 'Marina' }] }] })
  }) as unknown as typeof fetch

  it('lists every calendar of the account with its colour; one unticked at Google is off by default', async () => {
    const list = await make(google).calendar.calendars()
    expect(list).toEqual([
      { id: 'google:eu@gmail.com:eu@gmail.com', name: 'Pessoal', source: 'Google · eu@gmail.com', color: '#9fe1e7' },
      { id: 'google:eu@gmail.com:clientes', name: 'Clientes', source: 'Google · eu@gmail.com' },
      { id: 'google:eu@gmail.com:feriados#pt', name: 'Feriados no Brasil', source: 'Google · eu@gmail.com', color: '#16a765', defaultHidden: true },
    ])
  })
  it('reads events only from the calendars chosen, each under its own id, the person’s own no kept', async () => {
    asked.length = 0
    const from = Date.now(), to = Date.now() + 86_400_000
    const events = await make(google).calendar.events(from, to, [], ['google:eu@gmail.com:clientes'])
    expect(events.map(e => e.calendarId)).toEqual(['google:eu@gmail.com:eu@gmail.com'])
    expect(events[0]).toMatchObject({ declined: true, attendees: [{ name: 'Marina', email: 'm@x.com' }] })
    expect(asked.filter(u => u.includes('/events?')).map(u => decodeURIComponent(u.split('/calendars/')[1].split('/')[0]))).toEqual(['eu@gmail.com'])
    const withHolidays = await make(google, ['google:eu@gmail.com:feriados#pt']).calendar.events(from, to)
    expect(withHolidays.map(e => e.calendarId).sort()).toEqual(['google:eu@gmail.com:clientes', 'google:eu@gmail.com:eu@gmail.com', 'google:eu@gmail.com:feriados#pt'])
    expect(await make(google).calendar.events(from, to, [], ['google:eu@gmail.com'])).toEqual([])
  })
  it('offline or expired: says why, and the account can still be turned off as a whole', async () => {
    const down = make((async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch)
    expect(await down.calendar.calendars()).toEqual([{ id: 'google:eu@gmail.com', name: 'Google · eu@gmail.com', source: 'Google' }])
    expect(down.calendar.error()).toBe('offline')
    const unavailable: string[] = []
    expect(await down.calendar.events(Date.now(), Date.now() + 1000, unavailable)).toEqual([])
    expect(unavailable).toEqual(['Google'])
    const expired = make((async () => new Response('', { status: 401 })) as unknown as typeof fetch)
    await expired.calendar.calendars()
    expect(expired.calendar.error()).toBe('expired')
  })
})
