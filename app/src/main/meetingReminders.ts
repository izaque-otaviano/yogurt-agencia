// Goma: a notification a few minutes before a meeting starts (Settings → General, "Remind me before meetings").
// Polled, never one long timer per event: each tick reads the calendar again (so a moved, cancelled or hidden event is
// never announced), and a Mac waking from sleep just catches up on the next tick, announcing only what hasn't started.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { CalEvent } from './calendar'
import type { Settings } from './settings'
import type { MeetingBrief } from '../shared/projectTasks'
import { briefLine, matchEventFolder, type FolderEvidence } from '../shared/reminderBrief'

export const REMINDER_MINUTES = [0, 1, 5, 10] as const
export type ReminderMinutes = typeof REMINDER_MINUTES[number]
/** 1 minute before unless changed; 0 is off */
export const reminderMinutes = (s: Pick<Settings, 'meetingReminderMinutes'>): ReminderMinutes =>
  (REMINDER_MINUTES as readonly number[]).includes(s.meetingReminderMinutes as number) ? s.meetingReminderMinutes as ReminderMinutes : 1

/** How often the calendar is read for reminders */
export const REMINDER_POLL_MS = 30_000
const DAY = 86_400_000

/** One event, one time: a moved event (new start) is a new reminder, the same one again never is */
export const reminderKey = (e: Pick<CalEvent, 'id' | 'start'>): string => `${e.id}|${e.start}`

/** A day or more from midnight to midnight: an all-day event (a holiday, someone's leave), never a call */
export function isAllDay(e: Pick<CalEvent, 'start' | 'end'>): boolean {
  if (e.end - e.start < DAY - 60 * 60_000) return false
  const s = new Date(e.start)
  return s.getHours() === 0 && s.getMinutes() === 0
}

/** A meeting worth a reminder: a call link or someone else invited, not declined, not all day */
export const remindable = (e: CalEvent): boolean =>
  !e.declined && !isAllDay(e) && (!!e.url?.trim() || e.attendees.length > 0)

/**
 * The events to announce now: starting within `minutes` (plus half a poll, so a tick just before is not too late),
 * not started yet, and not announced before. Soonest first.
 */
export function dueReminders(events: CalEvent[], at: number, minutes: number, seen: ReadonlySet<string>, pollMs = REMINDER_POLL_MS): CalEvent[] {
  if (minutes <= 0) return []
  const lead = minutes * 60_000 + pollMs / 2
  const keys = new Set<string>()
  return events.filter((e) => {
    const key = reminderKey(e)
    if (seen.has(key) || keys.has(key) || !remindable(e)) return false
    if (e.start <= at || e.start - at > lead) return false
    keys.add(key)
    return true
  }).sort((a, b) => a.start - b.start)
}

/** What was announced, kept on disk so a restart doesn't announce the same meeting again (pruned after a day) */
export function reminderMemory(file: string | null, now: () => number) {
  const seen = new Map<string, number>()
  if (file) {
    try {
      const raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown> : {}
      for (const [k, v] of Object.entries(raw)) if (typeof v === 'number') seen.set(k, v)
    } catch { /* unreadable: start over */ }
  }
  const save = () => {
    if (!file) return
    try { writeFileSync(file, JSON.stringify(Object.fromEntries(seen))) } catch (e) { console.warn('REMINDERS could not save', e) }
  }
  return {
    has: (key: string) => seen.has(key),
    keys: (): ReadonlySet<string> => new Set(seen.keys()),
    add(key: string, start: number) {
      seen.set(key, start)
      const cutoff = now() - DAY
      for (const [k, s] of seen) if (s < cutoff) seen.delete(k)
      save()
    },
  }
}

export function createMeetingReminders(d: {
  /** minutes before; 0 off */
  minutes: () => number
  /** the calendar between two times, hidden calendars already left out (calendar.ts upcoming) */
  events: (from: number, to: number) => Promise<CalEvent[]>
  now: () => number
  notify: (event: CalEvent, leadMs: number) => void
  /** an event already recording needs no reminder */
  recording?: (event: CalEvent) => boolean
  memoryFile?: string | null
  pollMs?: number
}) {
  const pollMs = d.pollMs ?? REMINDER_POLL_MS
  const memory = reminderMemory(d.memoryFile ?? null, d.now)
  let running: Promise<CalEvent[]> | null = null
  let timer: ReturnType<typeof setInterval> | undefined

  async function check(): Promise<CalEvent[]> {
    const minutes = d.minutes()
    if (minutes <= 0) return []
    const at = d.now()
    const events = await d.events(at, at + minutes * 60_000 + pollMs)
    const due = dueReminders(events, d.now(), minutes, memory.keys(), pollMs)
    for (const e of due) {
      memory.add(reminderKey(e), e.start)
      if (d.recording?.(e)) continue
      try { d.notify(e, e.start - d.now()) } catch (err) { console.warn('REMINDERS notify failed', err) }
    }
    return due
  }
  /** one check at a time: a slow calendar never makes two ticks announce the same event */
  const tick = () => (running ??= check().catch((e) => { console.warn('REMINDERS check failed', e); return [] }).finally(() => { running = null }))

  return {
    tick,
    start() {
      if (timer) return
      timer = setInterval(() => void tick(), pollMs)
      timer.unref?.()
      void tick()
    },
    stop() { if (timer) clearInterval(timer); timer = undefined },
  }
}

/**
 * Goma: the brief a reminder carries, when the event is about a client folder: the folder of its note when it
 * already has exactly one, else the one its people, their company or its title point to. null: no folder, or a
 * brief with nothing to say (the reminder then reads as before).
 */
export function reminderBrief(event: Pick<CalEvent, 'title' | 'start' | 'attendees' | 'ownEmail'>, d: {
  folders: () => FolderEvidence[]
  /** the folders of the note already prepared for this event, if any */
  noteFolders?: () => string[]
  brief: (folderId: string, before: number) => MeetingBrief
  ownEmails: () => string[]
  language: string
}): { folderId: string; line: string } | null {
  try {
    const folders = d.folders()
    if (!folders.length) return null
    const linked = d.noteFolders?.() ?? []
    const folderId = linked.length === 1 ? linked[0] : matchEventFolder(event, folders, [...d.ownEmails(), event.ownEmail])
    const folder = folderId ? folders.find(f => f.id === folderId) : undefined
    if (!folder) return null
    const line = briefLine(d.brief(folder.id, event.start), folder.name, d.language)
    return line ? { folderId: folder.id, line } : null
  } catch (e) {
    console.warn('REMINDERS brief failed', e)
    return null
  }
}
