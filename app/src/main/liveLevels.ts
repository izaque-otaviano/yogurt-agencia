import { onCaptureStart, onRecordingEvent, recordingPaused, type Capture } from './capture'
import { createTrackMeter, type LiveLevelsPacket, type TrackMeter } from '../shared/liveLevels'
import { micIsOff } from '../shared/types'

/**
 * Goma: the note's live meter. Each capture of the meeting being recorded (a restarted one too) is measured from its
 * PCM, the same frames live transcription reads, and only the levels go out, about 7 a second.
 */
export function hookLiveLevels(send: (p: LiveLevelsPacket) => void, now: () => number = Date.now) {
  let current: { meetingId: string; meter: TrackMeter; capture: Capture } | null = null
  onCaptureStart((c, meetingId) => {
    // a restart keeps the meeting's clocks: a crash is not a silence
    const meter = current?.meetingId === meetingId ? current.meter : createTrackMeter(now())
    current = { meetingId, meter, capture: c }
    c.on('pcm', (track, _ms, samples) => {
      if (current?.capture !== c || recordingPaused(meetingId)) return
      const t = now()
      meter.push(track, samples, t)
      const lv = meter.sample(t)
      if (lv) send({ source: 'meeting', meetingId, ...lv })
    })
    c.on('ended', () => { if (current?.capture === c) send({ source: 'meeting', meetingId, me: 0, them: 0, silent: null }) })
  })
  onRecordingEvent((e) => {
    if (!current) return
    if (e.t === 'mic-state' && e.meetingId === current.meetingId) current.meter.setMicOff(micIsOff(e.state), now())
    else if (e.t === 'paused' && e.meetingId === current.meetingId) {
      current.meter.restart(now())
      if (e.paused) send({ source: 'meeting', meetingId: current.meetingId, me: 0, them: 0, silent: null })
    }
  })
}
