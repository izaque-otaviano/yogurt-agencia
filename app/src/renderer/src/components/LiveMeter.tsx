import { useEffect, useState } from 'react'
import type { LiveLevels, LiveLevelsPacket, LiveTrack } from '../../../shared/liveLevels'
import { recordingCheckLabels } from '../recordingCheckLabels'
import { AudioLines, Mic, TriangleAlert } from './Icons'

const QUIET: LiveLevels = { me: 0, them: 0, silent: null }
/** no packet for this long: the bars fall back to zero (the recorder stopped sending) */
const STALE_MS = 800

/** The latest levels from main for the packets that match (one meeting, or the test recording) */
export function useLiveLevels(matches: (p: LiveLevelsPacket) => boolean, deps: unknown[]): LiveLevels {
  const [lv, setLv] = useState<LiveLevels>(QUIET)
  useEffect(() => {
    let stale: ReturnType<typeof setTimeout> | undefined
    setLv(QUIET)
    // a page without the bridge (tests, older preload) just shows quiet bars
    const off = window.yogurt.audio?.onLevels?.((p) => {
      if (!matches(p)) return
      setLv({ me: p.me, them: p.them, silent: p.silent })
      clearTimeout(stale)
      stale = setTimeout(() => setLv((v) => ({ ...v, me: 0, them: 0 })), STALE_MS)
    })
    return () => { off?.(); clearTimeout(stale) }
  }, deps)
  return lv
}

/** Two bars, your microphone and the call audio. compact: the note's recording bar (icons, names in the tooltip) */
export function TrackMeter({ levels, compact = false, testId = 'track-meter', mutedMic = false }: { levels: LiveLevels; compact?: boolean; testId?: string; mutedMic?: boolean }) {
  const l = recordingCheckLabels()
  const row = (track: LiveTrack) => {
    const value = track === 'me' && mutedMic ? 0 : levels[track]
    const Icon = track === 'me' ? Mic : AudioLines
    return <div key={track} className="track-meter-row" data-track={track} data-silent={levels.silent === track} title={l[track]}>
      {compact ? <Icon size={11} aria-hidden="true" className="track-meter-icon" /> : <span className="track-meter-name">{l[track]}</span>}
      <span className="track-meter-bar" role="meter" aria-label={l[track]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
        data-testid={`${testId}-${track}`} data-level={value.toFixed(2)}>
        <span className="track-meter-fill" style={{ transform: `scaleX(${Math.max(0.02, value)})` }} />
      </span>
    </div>
  }
  return <div data-testid={testId} className={`track-meter${compact ? ' track-meter-compact' : ''}`} role="group" aria-label={l.meter}>
    {row('me')}{row('them')}
  </div>
}

/** Over the note while recording: one side has been quiet for 20 s while the other talks */
export function SilentTrackChip({ track }: { track: LiveTrack }) {
  const l = recordingCheckLabels()
  return <div data-testid="silent-track" data-track={track} role="status" className="silent-track-chip pointer-events-auto">
    <TriangleAlert size={14} aria-hidden="true" className="shrink-0 text-danger" />
    <span><strong>{l.silent[track]}</strong> <span className="text-muted">{l.silentDetail}</span></span>
    <button data-testid="silent-track-fix" className="workspace-button shrink-0 no-drag" onClick={() => window.yogurt.nav.go('/settings/recording')}>{l.silentFix}</button>
  </div>
}
