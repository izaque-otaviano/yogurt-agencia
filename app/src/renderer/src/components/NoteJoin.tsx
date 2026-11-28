import type { Meeting } from '../../../shared/types'
import { useJoinWindow } from '../useJoinWindow'
import { useNoteCalendar } from '../useNoteCalendar'
import { joinLabel } from '../noteLabels'
import { Video } from './Icons'

/** The linked calendar event's call link, as a pill: always in the header, and (when the call is on now) in the floating bar */
function useCallLink(m: Meeting) {
  const { details } = useNoteCalendar(m)
  const event = details?.result.events.find(e => e.id === m.eventId || (m.eventId && e.aliases?.includes(m.eventId)))
  const joinable = useJoinWindow(event?.start ?? m.startedAt, event?.end ?? m.endedAt)
  const url = event?.url?.trim() || undefined
  return { url, joinable: !!url && joinable }
}

/** mode "header": a quiet chip whenever the event has a link; "dock": the prominent button, only while the call is on */
export function JoinChip({ m, mode }: { m: Meeting; mode: 'header' | 'dock' }) {
  const { url, joinable } = useCallLink(m)
  if (!url || (mode === 'dock' && !joinable)) return null
  const label = joinLabel(url)
  return <a data-testid={mode === 'dock' ? 'note-join-dock' : 'note-join'} className={mode === 'dock' ? 'note-join-button' : 'note-chip note-join'} href={url} target="_blank" rel="noreferrer" title={label}>
    <Video size={14} aria-hidden="true" /><span>{label}</span>
  </a>
}
