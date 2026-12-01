/**
 * Goma: how loud each track is right now, measured in main from the recorder's 16 kHz PCM (never the audio itself:
 * only these numbers reach the renderer), and whether one side has gone quiet while the other keeps talking.
 */
export type LiveTrack = 'me' | 'them'
/** levels 0..1 over -60..0 dBFS (the loudest 100 ms since the last packet); silent: the track that went quiet while the other has sound */
export type LiveLevels = { me: number; them: number; silent: LiveTrack | null }
/** where the packet comes from: the meeting being recorded, or Ajustes → Gravação → Testar gravação */
export type LiveLevelsPacket = LiveLevels & ({ source: 'meeting'; meetingId: string } | { source: 'test' })

const FLOOR_DB = -60
/** -50 dBFS, the same "has sound" line as the audio check (audioCheck.ts) */
export const SOUND_LEVEL = (-50 - FLOOR_DB) / -FLOOR_DB

/** RMS of a chunk as 0..1 over -60..0 dBFS */
export function levelOf(samples: Float32Array): number {
  if (!samples.length) return 0
  let sq = 0
  for (let i = 0; i < samples.length; i++) sq += samples[i] * samples[i]
  const rms = Math.sqrt(sq / samples.length)
  if (!(rms > 0)) return 0
  return Math.max(0, Math.min(1, (20 * Math.log10(rms) - FLOOR_DB) / -FLOOR_DB))
}

export type TrackMeterOpts = { everyMs?: number; silentMs?: number }

/**
 * Feed it each PCM chunk with push(); sample() hands back a packet at most every everyMs (about 7 a second), so the
 * renderer is never flooded. A track counts as silent once it has had no sound for silentMs while the other side had
 * sound in that time. A muted mic is never "silent" (the person chose it); pause and resume start the clocks over.
 */
export function createTrackMeter(now: number, o: TrackMeterOpts = {}) {
  const everyMs = o.everyMs ?? 150, silentMs = o.silentMs ?? 20_000
  const peak: Record<LiveTrack, number> = { me: 0, them: 0 }
  const lastSound: Record<LiveTrack, number> = { me: now, them: now }
  let last = -Infinity, micOff = false
  const silentAt = (t: number): LiveTrack | null => {
    for (const track of ['them', 'me'] as const) {
      const other = track === 'me' ? 'them' : 'me'
      if (track === 'me' && micOff) continue
      if (t - lastSound[track] > silentMs && t - lastSound[other] <= silentMs) return track
    }
    return null
  }
  return {
    push(track: LiveTrack, samples: Float32Array, t: number) {
      const lv = levelOf(samples)
      if (lv > peak[track]) peak[track] = lv
      if (lv >= SOUND_LEVEL) lastSound[track] = t
    },
    /** the packet due now, or undefined if the last one went out less than everyMs ago */
    sample(t: number): LiveLevels | undefined {
      if (micOff) lastSound.me = t
      if (t - last < everyMs) return undefined
      last = t
      const out = { me: micOff ? 0 : peak.me, them: peak.them, silent: silentAt(t) }
      peak.me = 0; peak.them = 0
      return out
    },
    setMicOff(off: boolean, t: number) { micOff = off; if (!off) lastSound.me = t },
    /** after a pause: nothing was heard on purpose, so neither side counts as silent yet */
    restart(t: number) { lastSound.me = t; lastSound.them = t; peak.me = 0; peak.them = 0 },
  }
}
export type TrackMeter = ReturnType<typeof createTrackMeter>
