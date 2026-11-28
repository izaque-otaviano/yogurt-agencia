// Google Calendar, read only: the events of every calendar the person shows, for the agenda and meeting names.
type Fetch = typeof fetch
const API = 'https://www.googleapis.com/calendar/v3'

export type GoogleEvent = {
  id: string; calendarId: string; calendarName: string; title: string; start: number; end: number; allDay: boolean
  attendees: Array<{ name: string; email: string | null }>; meetUrl: string | null
  /** the person signed in said no */
  declined?: boolean
}

/** One calendar of the account, as Settings lists it: its name and colour at Google, and whether Google shows it */
export type GoogleCalendar = { id: string; name: string; color: string | null; selected: boolean; primary: boolean }

/** Why the calendar list couldn't be read, for a message in Settings */
export type GoogleListError = 'offline' | 'expired' | 'denied' | 'failed'
export class GoogleCalendarError extends Error {
  constructor(public kind: GoogleListError, public status: number | null) { super(`calendar: ${kind}${status ? ` (${status})` : ''}`) }
}

type ListItem = { id: string; summary?: string; summaryOverride?: string; selected?: boolean; hidden?: boolean; primary?: boolean; backgroundColor?: string; deleted?: boolean }

/** calendarList's items as calendars: the ones removed from the list at Google left out, primary first, then by name */
export function mapCalendarList(items: unknown): GoogleCalendar[] {
  if (!Array.isArray(items)) return []
  return (items as ListItem[]).flatMap((c) => {
    if (!c || typeof c.id !== 'string' || !c.id || c.hidden || c.deleted) return []
    const color = typeof c.backgroundColor === 'string' && /^#[0-9a-f]{6}$/i.test(c.backgroundColor) ? c.backgroundColor.toLowerCase() : null
    return [{ id: c.id, name: c.summaryOverride || c.summary || c.id, color, selected: c.selected !== false, primary: c.primary === true }]
  }).sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
}

const getter = (token: () => Promise<string>, fetcher: Fetch) => async <T>(url: string): Promise<T> => {
  let res: Response
  try { res = await fetcher(url, { headers: { authorization: `Bearer ${await token()}` } }) } catch (e) {
    if (e instanceof GoogleCalendarError) throw e
    // no answer at all: no internet (a token that couldn't refresh is the account's to say)
    throw e instanceof TypeError || (e instanceof Error && /fetch|network|ENOTFOUND|ECONN|ETIMEDOUT/i.test(e.message)) ? new GoogleCalendarError('offline', null) : e
  }
  if (!res.ok) throw new GoogleCalendarError(res.status === 401 ? 'expired' : res.status === 403 ? 'denied' : 'failed', res.status)
  return res.json() as Promise<T>
}

/** Every calendar on the account's list (minAccessRole reader), for Settings → Calendars */
export async function googleCalendarList(token: () => Promise<string>, fetcher: Fetch = fetch): Promise<GoogleCalendar[]> {
  const get = getter(token, fetcher)
  const out: unknown[] = []
  let page = ''
  do {
    const json = await get<{ items?: unknown[]; nextPageToken?: string }>(`${API}/users/me/calendarList?minAccessRole=reader${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`)
    out.push(...(json.items ?? []))
    page = json.nextPageToken ?? ''
  } while (page)
  return mapCalendarList(out)
}

type Item = {
  id: string; status?: string; summary?: string; hangoutLink?: string
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }
  attendees?: Array<{ email?: string; displayName?: string; self?: boolean; responseStatus?: string; resource?: boolean }>
}

/** The events of these calendars (by default the ones Google shows), between two times */
export async function googleEvents(token: () => Promise<string>, from: number, to: number, fetcher: Fetch = fetch, only?: GoogleCalendar[]): Promise<GoogleEvent[]> {
  const get = getter(token, fetcher)
  const calendars = only ?? (await googleCalendarList(token, fetcher)).filter(c => c.selected)
  const out: GoogleEvent[] = []
  for (const cal of calendars) {
    let page = ''
    do {
      const q = new URLSearchParams({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250', ...(page ? { pageToken: page } : {}) })
      const json = await get<{ items: Item[]; nextPageToken?: string }>(`${API}/calendars/${encodeURIComponent(cal.id)}/events?${q}`)
      for (const e of json.items) {
        if (e.status === 'cancelled' || !e.start || !e.end) continue
        const allDay = !e.start.dateTime
        const declined = (e.attendees ?? []).some(a => a.self && a.responseStatus === 'declined')
        out.push({
          id: e.id, calendarId: cal.id, calendarName: cal.name, title: e.summary ?? '',
          start: Date.parse(e.start.dateTime ?? `${e.start.date}T00:00:00`), end: Date.parse(e.end.dateTime ?? `${e.end.date}T00:00:00`), allDay,
          attendees: (e.attendees ?? []).filter(a => !a.resource && a.responseStatus !== 'declined' && !a.self)
            .map(a => ({ name: a.displayName ?? '', email: a.email ?? null })),
          meetUrl: e.hangoutLink ?? null,
          ...(declined ? { declined: true } : {}),
        })
      }
      page = json.nextPageToken ?? ''
    } while (page)
  }
  return out.sort((a, b) => a.start - b.start)
}
