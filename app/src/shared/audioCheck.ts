/** Goma: what was recorded on one track, measured from the saved file (16 kHz mono), and what it means in plain words */
export type TrackStats = { track: 'me' | 'them'; file: string | null; seconds: number; peakDb: number; activeDb: number; activePct: number; clippedPct: number }
export type TrackVerdict = 'missing' | 'empty' | 'silent' | 'quiet' | 'clipped' | 'ok'

const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -120)

/** Accumulates the track's samples as they stream in (100 ms windows) */
export function statsOf() {
  let n = 0, peak = 0, clipped = 0, windows = 0, active = 0, activeSq = 0, sq = 0, w = 0
  const WINDOW = 1600, ACTIVE = 0.00316 // -50 dBFS
  return {
    push(s: Float32Array) {
      for (let i = 0; i < s.length; i++) {
        const v = s[i], a = Math.abs(v)
        if (a > peak) peak = a
        if (a >= 0.999) clipped++
        sq += v * v; w++; n++
        if (w === WINDOW) { windows++; const rms = Math.sqrt(sq / WINDOW); if (rms > ACTIVE) { active++; activeSq += sq / WINDOW }; sq = 0; w = 0 }
      }
    },
    done(track: 'me' | 'them', file: string | null): TrackStats {
      return { track, file, seconds: n / 16000, peakDb: Math.round(db(peak)), activeDb: Math.round(db(Math.sqrt(active ? activeSq / active : 0))),
        activePct: windows ? Math.round((active / windows) * 100) : 0, clippedPct: n ? Math.round((clipped / n) * 1000) / 10 : 0 }
    },
  }
}

export function verdictOf(s: TrackStats): TrackVerdict {
  if (!s.file) return 'missing'
  if (s.seconds < 1) return 'empty'
  if (s.peakDb < -60 || s.activePct < 2) return 'silent'
  if (s.clippedPct > 1) return 'clipped'
  if (s.activeDb < -40) return 'quiet'
  return 'ok'
}
