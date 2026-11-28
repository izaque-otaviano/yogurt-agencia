import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CalEvent } from '../src/main/calendar'
import { createMeetingReminders, dueReminders, isAllDay, reminderKey, reminderMinutes, remindable } from '../src/main/meetingReminders'

const MIN = 60_000
const T0 = new Date(2026, 10, 30, 9, 58).getTime()
const ev = (o: Partial<CalEvent> = {}): CalEvent => ({ id: 'e1', title: 'Pauta semanal', start: T0 + 2 * MIN, end: T0 + 32 * MIN, attendees: [], url: 'https://meet.google.com/abc-defg-hij', ...o })

describe('meeting reminders: which events', () => {
  it('1 minute by default; off, 5 and 10 as saved; anything else back to 1', () => {
    expect(reminderMinutes({})).toBe(1)
    expect(reminderMinutes({ meetingReminderMinutes: 0 })).toBe(0)
    expect(reminderMinutes({ meetingReminderMinutes: 10 })).toBe(10)
    expect(reminderMinutes({ meetingReminderMinutes: 7 })).toBe(1)
  })
  it('a call link or someone invited; never declined or all-day events', () => {
    expect(remindable(ev())).toBe(true)
    expect(remindable(ev({ url: null, attendees: [{ name: 'Marina', email: 'm@x.com' }] }))).toBe(true)
    expect(remindable(ev({ url: null }))).toBe(false)
    expect(remindable(ev({ declined: true }))).toBe(false)
    const midnight = new Date(2026, 10, 30).getTime()
    expect(isAllDay({ start: midnight, end: midnight + 86_400_000 })).toBe(true)
    expect(remindable(ev({ start: midnight, end: midnight + 86_400_000 }))).toBe(false)
    expect(isAllDay({ start: T0, end: T0 + 3 * 3_600_000 })).toBe(false)
  })
  it('only what starts within the lead time and hasn’t started yet, soonest first, each once', () => {
    const soon = ev({ id: 'a', start: T0 + 4 * MIN }), sooner = ev({ id: 'b', start: T0 + MIN }), later = ev({ id: 'c', start: T0 + 20 * MIN }), started = ev({ id: 'd', start: T0 - MIN })
    expect(dueReminders([soon, later, started, sooner], T0, 5, new Set()).map(e => e.id)).toEqual(['b', 'a'])
    expect(dueReminders([soon, sooner], T0, 5, new Set([reminderKey(sooner)])).map(e => e.id)).toEqual(['a'])
    // the same meeting from two calendars (one id) counts once
    expect(dueReminders([soon, { ...soon }], T0, 5, new Set())).toHaveLength(1)
    expect(dueReminders([soon], T0, 0, new Set())).toEqual([])
  })
  it('a moved meeting (new start) is a new reminder', () => {
    expect(reminderKey(ev())).not.toBe(reminderKey(ev({ start: T0 + 10 * MIN })))
  })
})

describe('meeting reminders: polling', () => {
  const setup = (events: () => CalEvent[], o: { minutes?: number; file?: string; recording?: (e: CalEvent) => boolean } = {}) => {
    let at = T0
    const shown: Array<{ id: string; lead: number }> = []
    const asked: Array<[number, number]> = []
    const r = createMeetingReminders({
      minutes: () => o.minutes ?? 1, now: () => at, memoryFile: o.file ?? null, recording: o.recording,
      events: async (from, to) => { asked.push([from, to]); return events().filter(e => e.end > from && e.start < to) },
      notify: (e, lead) => shown.push({ id: e.id, lead }),
    })
    return { r, shown, asked, advance: (ms: number) => { at += ms } }
  }
  it('announces once, inside the lead time, however many ticks', async () => {
    const { r, shown, advance } = setup(() => [ev({ start: T0 + 3 * MIN })])
    await r.tick()
    expect(shown).toEqual([])
    advance(2 * MIN)
    await r.tick(); await r.tick()
    advance(30_000)
    await r.tick()
    expect(shown).toEqual([{ id: 'e1', lead: MIN }])
  })
  it('reads only the stretch it needs from the calendar (hidden calendars are left out there)', async () => {
    const { r, asked } = setup(() => [], { minutes: 5 })
    await r.tick()
    expect(asked).toEqual([[T0, T0 + 5 * MIN + 30_000]])
  })
  it('after sleep: a meeting that started meanwhile is skipped, the next one still announced', async () => {
    const { r, shown, advance } = setup(() => [ev({ id: 'missed', start: T0 + MIN }), ev({ id: 'next', start: T0 + 45 * MIN, end: T0 + 75 * MIN })], { minutes: 5 })
    advance(41 * MIN)
    await r.tick()
    expect(shown.map(s => s.id)).toEqual(['next'])
  })
  it('two ticks at once never announce twice', async () => {
    const { r, shown } = setup(() => [ev({ start: T0 + 30_000 })])
    await Promise.all([r.tick(), r.tick()])
    expect(shown).toHaveLength(1)
  })
  it('a restart remembers what was announced', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'remind-')), 'reminders.json')
    const first = setup(() => [ev({ start: T0 + 30_000 })], { file })
    await first.r.tick()
    const second = setup(() => [ev({ start: T0 + 30_000 })], { file })
    await second.r.tick()
    expect(first.shown).toHaveLength(1)
    expect(second.shown).toHaveLength(0)
  })
  it('off: the calendar isn’t even read; recording that event: no notification', async () => {
    const off = setup(() => [ev({ start: T0 + 30_000 })], { minutes: 0 })
    await off.r.tick()
    expect(off.asked).toEqual([])
    const rec = setup(() => [ev({ start: T0 + 30_000 })], { recording: () => true })
    await rec.r.tick()
    expect(rec.shown).toEqual([])
  })
})
