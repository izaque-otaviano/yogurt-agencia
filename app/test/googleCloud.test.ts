import { describe, expect, it } from 'vitest'
import { Drive } from '../src/main/cloud/drive'
import { googleEvents } from '../src/main/cloud/googleCalendar'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('Drive app folder', () => {
  it('lists every page, sends the token and retries a 503 once', async () => {
    const seen: string[] = []
    let failed = false
    const fetcher = (async (url: string, init?: RequestInit) => {
      seen.push(String(url)); expect((init?.headers as Record<string, string>).authorization).toBe('Bearer tk')
      if (!failed) { failed = true; return new Response('busy', { status: 503 }) }
      return String(url).includes('pageToken=p2') ? json({ files: [{ id: '2', name: 'changes/b', size: '5', modifiedTime: 't' }] })
        : json({ nextPageToken: 'p2', files: [{ id: '1', name: 'changes/a', size: '3', modifiedTime: 't' }, { id: '9', name: 'xchanges/', modifiedTime: 't' }] })
    }) as unknown as typeof fetch
    const files = await new Drive(async () => 'tk', fetcher).list('changes/')
    expect(files.map(f => f.id)).toEqual(['1', '2'])
    expect(seen[0]).toContain('spaces=appDataFolder')
  })
  it('creates new files inside appDataFolder', async () => {
    let body = ''
    const fetcher = (async (_url: string, init?: RequestInit) => { body = await new Response(init?.body).text(); return json({ id: 'new' }) }) as unknown as typeof fetch
    expect(await new Drive(async () => 'tk', fetcher).upload('keyring', new Uint8Array([1, 2]))).toBe('new')
    expect(body).toContain('"parents":["appDataFolder"]')
  })
})

describe('Google Calendar', () => {
  it('reads shown calendars, skips cancelled and declined, keeps Meet links', async () => {
    const fetcher = (async (url: string) => String(url).includes('calendarList')
      ? json({ items: [{ id: 'eu@gmail.com', summary: 'Pessoal' }, { id: 'h', summary: 'Feriados', selected: false }] })
      : json({ items: [
        { id: 'e1', summary: 'Apresentação do cardápio', hangoutLink: 'https://meet.google.com/abc', start: { dateTime: '2026-11-27T18:00:00Z' }, end: { dateTime: '2026-11-27T19:00:00Z' },
          attendees: [{ email: 'marina@estudionorte.com.br', displayName: 'Marina' }, { email: 'x@y', responseStatus: 'declined' }, { email: 'sala@r', resource: true }] },
        { id: 'e2', status: 'cancelled', start: { dateTime: '2026-11-27T20:00:00Z' }, end: { dateTime: '2026-11-27T21:00:00Z' } },
      ] })) as unknown as typeof fetch
    const events = await googleEvents(async () => 'tk', 0, 1, fetcher)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ title: 'Apresentação do cardápio', calendarName: 'Pessoal', meetUrl: 'https://meet.google.com/abc', attendees: [{ name: 'Marina', email: 'marina@estudionorte.com.br' }] })
  })
})
