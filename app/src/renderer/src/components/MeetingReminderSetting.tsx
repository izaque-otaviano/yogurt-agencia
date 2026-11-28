import { useEffect, useState } from 'react'
import { ChevronDown } from './Icons'
import { reminderLabels } from '../../../shared/reminderLabels'

/** Yogurt Agência: how long before a meeting its notification comes (Off, 1, 5 or 10 minutes) */
export function MeetingReminderSetting() {
  const [minutes, setMinutes] = useState<number>()
  useEffect(() => { void window.yogurt.settings.meetingReminder?.().then(setMinutes, () => setMinutes(1)) }, [])
  const l = reminderLabels()
  return <div className="settings-row" data-testid="meeting-reminder-setting">
    <div className="settings-row-copy">
      <label htmlFor="meeting-reminder" className="settings-label">{l.setting}</label>
      <p id="meeting-reminder-description" className="settings-description">{l.description}</p>
    </div>
    <span className="settings-select-wrap">
      <select id="meeting-reminder" data-testid="meeting-reminder" className="settings-select" aria-describedby="meeting-reminder-description"
        value={minutes ?? 1} disabled={minutes === undefined}
        onChange={(e) => { const n = Number(e.target.value); setMinutes(n); void window.yogurt.settings.setMeetingReminder(n).then(setMinutes) }}>
        {[0, 1, 5, 10].map((n) => <option key={n} value={n}>{n === 0 ? l.off : l.minutes.replace('{n}', String(n))}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  </div>
}
