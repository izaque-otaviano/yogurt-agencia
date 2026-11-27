// Google Calendar, read only: the events of every calendar the person shows, for the agenda and meeting names.
type Fetch = typeof fetch
const API = 'https://www.googleapis.com/calendar/v3'

export type GoogleEvent = {
  id: string; calendarId: string; calendarName: string; title: string; start: number; end: number; allDay: boolean
  attendees: Array<{ name: string; email: string | null }>; meetUrl: string | null
}

type Item = {
  id: string; status?: string; summary?: string; hangoutLink?: string
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }
  attendees?: Array<{ email?: string; displayName?: string; self?: boolean; responseStatus?: string; resource?: boolean }>
}

export async function googleEvents(token: () => Promise<string>, from: number, to: number, fetcher: Fetch = fetch): Promise<GoogleEvent[]> {
  const get = async <T>(url: string): Promise<T> => {
    const res = await fetcher(url, { headers: { authorization: `Bearer ${await token()}` } })
    if (!res.ok) throw new Error(`calendar: ${res.status}`)
    return res.json() as Promise<T>
  }
  const list = await get<{ items: Array<{ id: string; summary?: string; summaryOverride?: string; selected?: boolean; hidden?: boolean }> }>(`${API}/users/me/calendarList?minAccessRole=reader`)
  const calendars = list.items.filter(c => c.selected !== false && !c.hidden)
  const out: GoogleEvent[] = []
  for (const cal of calendars) {
    let page = ''
    do {
      const q = new URLSearchParams({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250', ...(page ? { pageToken: page } : {}) })
      const json = await get<{ items: Item[]; nextPageToken?: string }>(`${API}/calendars/${encodeURIComponent(cal.id)}/events?${q}`)
      for (const e of json.items) {
        if (e.status === 'cancelled' || !e.start || !e.end) continue
        const allDay = !e.start.dateTime
        out.push({
          id: e.id, calendarId: cal.id, calendarName: cal.summaryOverride ?? cal.summary ?? cal.id, title: e.summary ?? '',
          start: Date.parse(e.start.dateTime ?? `${e.start.date}T00:00:00`), end: Date.parse(e.end.dateTime ?? `${e.end.date}T00:00:00`), allDay,
          attendees: (e.attendees ?? []).filter(a => !a.resource && a.responseStatus !== 'declined')
            .map(a => ({ name: a.displayName ?? '', email: a.email ?? null })),
          meetUrl: e.hangoutLink ?? null,
        })
      }
      page = json.nextPageToken ?? ''
    } while (page)
  }
  return out.sort((a, b) => a.start - b.start)
}
