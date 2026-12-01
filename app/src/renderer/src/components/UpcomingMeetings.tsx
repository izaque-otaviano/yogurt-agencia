import { useEffect, useState, type ReactNode } from 'react'
import { avatarFor } from '@/lib/avatar'
import { shellIcon } from '@/components/ui/shell-symbols'
import type { CalEvent, CalendarStatus, MeetingCard } from '../../../shared/types'
import { dayLabel, daysAgo, timeOf } from '../dates'
import { useJoinWindow } from '../useJoinWindow'
import { fill, shellLabels } from '../shellLabels'
import { language } from '../../../shared/i18n'
import { peopleSummary, personName } from './People'

const Mic = shellIcon('fiber_manual_record'), Video = shellIcon('videocam'), Calendar = shellIcon('calendar_month'), Offline = shellIcon('wifi_off'), Warning = shellIcon('error')

export type Coming = { status: CalendarStatus; events: CalEvent[] } | 'error'
const MIN = 60_000
/** how many of today's events the line lists before it says how many more there are */
const TODAY_LIMIT = 8, TOMORROW_LIMIT = 3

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

/** The time now, read again every half minute: the "agora" marker and "em 12 min" stay true without a reload */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), every); return () => clearInterval(timer) }, [every])
  return now
}

/** 45 min, 1 h, 1 h 58 min */
export function lineDuration(ms: number): string {
  const L = shellLabels(), minutes = Math.max(1, Math.round(ms / MIN))
  if (minutes < 60) return fill(L.lineMin, { n: minutes })
  return minutes % 60 ? fill(L.lineHourMin, { h: Math.floor(minutes / 60), m: minutes % 60 }) : fill(L.lineHour, { h: minutes / 60 })
}
/** how much of its row a meeting's piece of tape fills: a quarter of an hour is short, an hour and a half or more is the whole row */
export const tapeLength = (ms: number) => Math.min(1, Math.max(.34, ms / (90 * MIN)))
/** what is still to come today (the header's sentence counts the same events the line lists) */
export const aheadToday = (coming: Coming | undefined, now: number, taken?: Set<string>) =>
  coming && coming !== 'error' && coming.status === 'granted' ? coming.events.filter(e => !e.declined && e.end > now && (daysAgo(e.start, now) === 0 || e.start <= now) && ![e.id, ...(e.aliases ?? [])].some(id => taken?.has(id))) : []

function Faces({ people }: { people: CalEvent['attendees'] }) {
  const names = people.map(p => p.name?.trim() || p.email || '').filter(Boolean)
  if (!names.length) return null
  const shown = names.slice(0, 3)
  return <span className="day-faces" title={names.map(personName).join(', ')} aria-hidden="true">
    {shown.map(n => <img key={n} src={avatarFor(n)} alt="" />)}
  </span>
}

function EventRow({ event, first, recording, now, me, onStart, onPrepare }: {
  event: CalEvent; first: boolean; recording?: MeetingCard; now: number; me: string
  onStart: (eventId: string, join?: string) => Promise<void>; onPrepare: (event: CalEvent) => Promise<void>
}) {
  const L = shellLabels()
  const joinable = useJoinWindow(event.start, event.end)
  const live = event.start <= now && event.end > now
  const mine = recording?.eventId === event.id
  const url = event.url?.trim()
  const [pending, setPending] = useState<'start' | 'prepare'>()
  const run = (kind: 'start' | 'prepare', f: () => Promise<void>) => { setPending(kind); void f().finally(() => setPending(undefined)) }
  const minutes = Math.ceil((event.start - now) / MIN)
  const title = event.title || L.lineEventFallback
  const length = lineDuration(event.end - event.start)
  const people = event.attendees.length ? peopleSummary(event.attendees, me) : ''
  const soon = !live && minutes > 0 && minutes <= 60
  // the first one is what the person came for: one filled button. The others keep recording one click away, quieter.
  const join = !!url && (joinable || live || (first && minutes <= 30))
  return <li className="day-event" data-testid="day-event" data-first={first} data-live={live} data-recording={mine} style={{ ['--len' as string]: tapeLength(event.end - event.start) }}>
    <time className="day-time" dateTime={new Date(event.start).toISOString()}>{timeOf(event.start)}</time>
    <span className="day-rail" aria-hidden="true"><span className="day-seg" /></span>
    <div className="day-event-body">
      <h3 className="day-event-title" title={title}>{title}</h3>
      <p className="day-event-meta">
        {live ? <span className="day-badge live">{L.lineLive}</span> : soon && <span className="day-badge">{fill(L.lineStartsIn, { n: minutes })}</span>}
        <Faces people={event.attendees} />
        <span className="day-event-people" title={event.attendees.map(p => personName(p.name)).join(', ') || undefined}>{people ? fill(L.lineWith, { d: length, p: people }) : length}</span>
      </p>
    </div>
    <div className="day-event-actions">
      {mine ? <span className="day-badge live">{recording.paused ? L.paused : L.recordingNow}</span> : <>
        {!recording && (first
          ? <button type="button" className="shell-btn primary" data-testid="day-event-record" disabled={!!pending} onClick={() => run('start', () => onStart(event.id, join ? url : undefined))}>
            {join ? <Video size={16} aria-hidden="true" /> : <Mic size={12} aria-hidden="true" />}{join ? L.joinAndRecord : L.record}</button>
          : <button type="button" className="shell-btn quiet day-event-record" data-testid="day-event-record" disabled={!!pending} aria-label={fill(L.lineRecordThis, { title })} title={join ? L.joinAndRecord : L.record}
            onClick={() => run('start', () => onStart(event.id, join ? url : undefined))}><Mic size={12} aria-hidden="true" />{join ? L.joinAndRecord : L.record}</button>)}
        {!live && <button type="button" className={`shell-btn${first ? ' quiet' : ''}`} data-testid="day-event-prepare" disabled={!!pending} onClick={() => run('prepare', () => onPrepare(event))}>{L.prepare}</button>}
      </>}
    </div>
  </li>
}

/** One quiet line on the tape: a calendar state, with at most one thing to do about it */
function LineNote({ testId, icon, tone, children, action, alert }: { testId: string; icon: ReactNode; tone?: 'warn' | 'error'; children: ReactNode; action?: { label: string; run: () => void }; alert?: boolean }) {
  return <li className="day-note" data-testid={testId} data-tone={tone} role={alert ? 'alert' : undefined}>
    <span className="day-time" aria-hidden="true" />
    <span className="day-rail" aria-hidden="true"><span className="day-note-icon">{icon}</span></span>
    <p className="day-note-text">{children}</p>
    {action && <button type="button" className="shell-btn" onClick={action.run}>{action.label}</button>}
  </li>
}

/**
 * The part of the day line from "agora" on: the marker, then the calendar's meetings still to come today (the first with the
 * filled Entrar e gravar; the others Preparar) and the first few of tomorrow. Loading, calendar off, access denied, error,
 * offline and "nothing more today" are each one quiet line on the same tape, never a box.
 */
export function DayAhead({ calendar, coming, taken, recording, online, me, prepared, onStart, onPrepare, onRetry, onConnect }: {
  /** this computer has a calendar at all (off: the line ends at "agora") */
  calendar: boolean; coming: Coming | undefined; recording?: MeetingCard; online: boolean; me: string
  /** today's notes dated after now (prepared for a meeting later today): they sit after the marker too */
  prepared?: ReactNode
  /** events that already have their recorded row on the line (the one being recorded, one stopped early): not listed twice */
  taken?: Set<string>
  onStart: (eventId: string, join?: string) => Promise<void>; onPrepare: (event: CalEvent) => Promise<void>; onRetry: () => void; onConnect: () => void
}) {
  const L = shellLabels()
  const now = useNow()
  const marker = <li className="day-now" data-testid="day-now" data-recording={!!recording}>
    <time className="day-time" dateTime={new Date(now).toISOString()}>{timeOf(now)}</time>
    <span className="day-rail" aria-hidden="true"><span className="day-now-dot" /></span>
    <span className="day-now-label">{recording ? (recording.paused ? L.paused : L.recordingNow) : L.lineNow}</span>
  </li>
  if (!calendar) return <>{marker}{prepared}</>
  const offline = !online && <LineNote testId="upcoming-offline" tone="warn" icon={<Offline size={14} />}>{L.offline}</LineNote>
  if (coming === undefined) return <>{marker}{prepared}{[0, 1].map(n => <li key={n} className="day-event day-skeleton" data-testid={n ? undefined : 'upcoming-loading'} aria-hidden="true">
    <span className="day-time"><span className="loading-bar" style={{ width: 34 }} /></span>
    <span className="day-rail"><span className="day-seg" /></span>
    <div className="day-event-body"><span className="loading-bar" style={{ width: n ? 150 : 210, height: 13 }} /><span className="loading-bar" style={{ width: 120 }} /></div>
  </li>)}</>
  if (coming === 'error' || coming.status === 'error') return <>{marker}{prepared}{offline}
    <LineNote testId="upcoming-error" tone="error" alert icon={<Warning size={14} />} action={{ label: L.retry, run: onRetry }}>{L.upcomingError}</LineNote></>
  if (coming.status !== 'granted') return <>{marker}{prepared}{offline}
    <LineNote testId="upcoming-off" icon={<Calendar size={14} />} action={{ label: coming.status === 'denied' ? L.openSettings : L.connectCalendar, run: onConnect }}>
      {coming.status === 'denied' ? L.calendarDenied : L.lineCalendarOff}</LineNote></>
  const events = coming.events.filter(e => !e.declined && e.end > now && ![e.id, ...(e.aliases ?? [])].some(id => taken?.has(id)))
  const today = events.filter(e => daysAgo(e.start, now) === 0 || e.start <= now)
  const later = events.filter(e => !today.includes(e)).slice(0, TOMORROW_LIMIT)
  const shown = today.slice(0, TODAY_LIMIT)
  const first = [...shown, ...later].find(e => recording?.eventId !== e.id)?.id
  const row = (e: CalEvent) => <EventRow key={e.id} event={e} first={e.id === first && !recording} recording={recording} now={now} me={me} onStart={onStart} onPrepare={onPrepare} />
  return <>{marker}{prepared}{offline}
    {shown.map(row)}
    {today.length > shown.length && <LineNote testId="upcoming-more" icon={<Calendar size={14} />}>{fill(L.lineMore, { n: today.length - shown.length })}</LineNote>}
    {!today.length && <LineNote testId="upcoming-none" icon={<Calendar size={14} />}>{L.lineNoMore}</LineNote>}
    {later.length > 0 && <li className="day-break" data-testid="day-tomorrow"><span className="day-time" aria-hidden="true" /><span className="day-rail" aria-hidden="true" /><span className="day-break-label">{dayLabel(later[0].start)}
      <span className="day-date">{new Date(later[0].start).toLocaleDateString(language(), { weekday: 'long', day: 'numeric', month: 'long' })}</span></span></li>}
    {later.map(row)}
  </>
}
