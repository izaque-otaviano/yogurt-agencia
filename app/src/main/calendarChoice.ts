// Which calendars feed Yogurt (Settings → Calendars): hiddenCalendarIds turns one off; shownCalendarIds turns on one
// that is off by default (a Google calendar unticked at Google). google:<email> on its own, from older settings, is a
// whole Google account turned off: its calendars count as off until one of them is turned on again.
import type { CalendarSource } from './calendar'

type Choice = Pick<CalendarSource, 'id' | 'defaultHidden'>
/** the whole-account id a Google calendar belongs to (google:<email>), or null */
export const accountOf = (id: string): string | null => id.match(/^(google:[^:]+):./)?.[1] ?? null

export function calendarEnabled(c: Choice, hidden: readonly string[], shown: readonly string[]): boolean {
  if (hidden.includes(c.id)) return false
  const account = accountOf(c.id)
  if (account && hidden.includes(account)) return false
  return !c.defaultHidden || shown.includes(c.id)
}

/** The settings after turning one calendar on or off; the others look the same as before */
export function chooseCalendar(all: readonly Choice[], id: string, enabled: boolean, hidden: readonly string[], shown: readonly string[]): { hidden: string[]; shown: string[] } {
  const h = new Set(hidden), s = new Set(shown)
  const target = all.find(c => c.id === id)
  const account = accountOf(id)
  if (enabled && account && h.has(account)) {
    // the account was off as a whole: it opens up, and its other calendars stay off one by one
    h.delete(account)
    for (const c of all) if (c.id !== id && accountOf(c.id) === account) { h.add(c.id); s.delete(c.id) }
  }
  if (enabled) { h.delete(id); if (target?.defaultHidden) s.add(id) }
  else { h.add(id); s.delete(id) }
  return { hidden: [...h], shown: [...s] }
}
