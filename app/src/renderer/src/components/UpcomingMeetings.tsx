import { useEffect, useState } from 'react'
import { avatarFor } from '@/lib/avatar'
import { shellIcon } from '@/components/ui/shell-symbols'
import type { CalEvent, CalendarStatus, MeetingCard } from '../../../shared/types'
import { daysAgo, dayLabel } from '../dates'
import { eventTimeRange } from '../../../shared/dates'
import { useJoinWindow } from '../useJoinWindow'
import { pickNext } from '../../../shared/comingUp'
import { fill, shellLabels } from '../shellLabels'
import { language } from '../../../shared/i18n'
import { personName } from './People'

const Mic = shellIcon('fiber_manual_record'), Video = shellIcon('videocam'), Calendar = shellIcon('calendar_month'), Offline = shellIcon('wifi_off'), Warning = shellIcon('error')

export type Coming = { status: CalendarStatus; events: CalEvent[] } | 'error'

/** Whether the computer has a network right now, so the calendar can say it is stale instead of failing quietly */
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

function Faces({ people }: { people: CalEvent['attendees'] }) {
  const names = people.map(p => p.name?.trim() || p.email || '').filter(Boolean)
  if (!names.length) return null
  const shown = names.slice(0, 4)
  return <span className="upcoming-faces" title={names.map(personName).join(', ')}>
    {shown.map(n => <img key={n} src={avatarFor(n)} alt="" />)}
    {names.length > shown.length && <span className="upcoming-more">+{names.length - shown.length}</span>}
  </span>
}

function UpcomingCard({ event, recording, now, onStart, onPrepare }: {
  event: CalEvent; recording?: MeetingCard; now: number; near: boolean
  onStart: (eventId: string, join?: string) => Promise<void>; onPrepare: (event: CalEvent) => Promise<void>
}) {
  const L = shellLabels()
  const joinable = useJoinWindow(event.start, event.end)
  const live = event.start <= now && event.end > now
  const mine = recording?.eventId === event.id
  const url = event.url?.trim()
  const [pending, setPending] = useState<'start' | 'prepare'>()
  const run = (kind: 'start' | 'prepare', f: () => Promise<void>) => { setPending(kind); void f().finally(() => setPending(undefined)) }
  const minutes = Math.ceil((event.start - now) / 60_000)
  const when = daysAgo(event.start) === 0 ? '' : dayLabel(event.start) + ' · '
  return <article className="upcoming-card" data-testid="upcoming-card" data-live={live} data-recording={mine}>
    <div className="upcoming-when">
      <time dateTime={new Date(event.start).toISOString()}>{when}{eventTimeRange(event.start, event.end, language())}</time>
      {live ? <span className="upcoming-badge live">{L.now}</span> : minutes > 0 && minutes <= 15 ? <span className="upcoming-badge">{fill(L.startsIn, { n: minutes })}</span> : null}
    </div>
    <h3 className="upcoming-title" title={event.title}>{event.title || (language() === 'pt-BR' ? 'Reunião' : 'Meeting')}</h3>
    <div className="upcoming-people">
      <Faces people={event.attendees} />
      <span>{event.attendees.length ? fill(event.attendees.length === 1 ? (language() === 'pt-BR' ? '{n} convidado' : '{n} guest') : L.guests, { n: event.attendees.length }) : L.noGuests}</span>
    </div>
    <div className="upcoming-actions">
      {mine ? <span className="upcoming-badge live">{recording.paused ? L.paused : L.recordingNow}</span>
        : <>
          {!recording && joinable && url
            ? <button type="button" className="shell-btn primary" disabled={!!pending} onClick={() => run('start', () => onStart(event.id, url))}><Video size={16} aria-hidden="true" />{L.joinAndRecord}</button>
            : !recording && <button type="button" className={`shell-btn${live ? ' primary' : ' quiet'}`} disabled={!!pending} onClick={() => run('start', () => onStart(event.id))}><Mic size={14} aria-hidden="true" />{L.record}</button>}
          {!live && <button type="button" className="shell-btn" disabled={!!pending} onClick={() => run('prepare', () => onPrepare(event))}>{L.prepare}</button>}
        </>}
    </div>
  </article>
}

/**
 * Início: the meetings still to come today and tomorrow, as cards with time, guests and what to do about each
 * (join and record, record, prepare a note). Loading, empty, calendar off, error and offline each have their own state.
 */
export function UpcomingMeetings({ coming, recording, online, onStart, onPrepare, onRetry, onConnect }: {
  coming: Coming | undefined; recording?: MeetingCard; online: boolean
  onStart: (eventId: string, join?: string) => Promise<void>; onPrepare: (event: CalEvent) => Promise<void>; onRetry: () => void; onConnect: () => void
}) {
  const L = shellLabels()
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t) }, [])
  const heading = <h2 id="home-upcoming-heading" className="home-section-title">{L.upcoming}</h2>
  if (coming === undefined) return <section className="home-upcoming" aria-labelledby="home-upcoming-heading" aria-busy="true" data-testid="upcoming-loading">
    {heading}
    <div className="upcoming-grid">{[0, 1].map(n => <div key={n} className="upcoming-card upcoming-skeleton" aria-hidden="true"><span className="loading-bar" style={{ width: 90 }} /><span className="loading-bar" style={{ width: '70%', height: 14 }} /><span className="loading-bar" style={{ width: 120 }} /></div>)}</div>
  </section>
  const offline = !online && <p className="upcoming-note" role="status" data-testid="upcoming-offline"><Offline size={16} aria-hidden="true" />{L.offline}</p>
  if (coming === 'error' || coming.status === 'error') return <section className="home-upcoming" aria-labelledby="home-upcoming-heading" data-testid="upcoming-error">
    {heading}{offline}
    <div className="upcoming-empty" role="alert"><Warning size={20} aria-hidden="true" /><span>{L.upcomingError}</span><button type="button" className="shell-btn" onClick={onRetry}>{L.retry}</button></div>
  </section>
  if (coming.status !== 'granted') return <section className="home-upcoming" aria-labelledby="home-upcoming-heading" data-testid="upcoming-off">
    {heading}{offline}
    <div className="upcoming-empty"><Calendar size={20} aria-hidden="true" /><span>{coming.status === 'denied' ? L.calendarDenied : L.calendarOff}</span>
      <button type="button" className="shell-btn" onClick={onConnect}>{coming.status === 'denied' ? L.openSettings : L.connectCalendar}</button></div>
  </section>
  const events = coming.events.filter(e => !e.declined && e.end > now).slice(0, 6)
  const near = pickNext(events, now)
  return <section className="home-upcoming" aria-labelledby="home-upcoming-heading" data-testid="upcoming">
    {heading}{offline}
    {events.length ? <div className="upcoming-grid">{events.map(e => <UpcomingCard key={e.id} event={e} recording={recording} now={now} near={e.id === near} onStart={onStart} onPrepare={onPrepare} />)}</div>
      : <div className="upcoming-empty"><Calendar size={20} aria-hidden="true" /><span><b>{L.upcomingNone}</b><br />{L.upcomingNoneText}</span></div>}
  </section>
}
