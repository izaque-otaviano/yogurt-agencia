import { useEffect, useRef, useState } from 'react'
import { sysLabels } from '../sysLabels'
import { verdictOf } from '../../../shared/audioCheck'
import type { TestRecordingResult } from '../../../main/testRecording'
import { recordingCheckLabels } from '../recordingCheckLabels'
import { TrackMeter, useLiveLevels } from './LiveMeter'
import { LoaderCircle } from './Icons'

const SECONDS = 10

/** A meeting is being recorded right now (the test would fight it for the recorder) */
function useMeetingRecording(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    void window.yogurt.widget.state().then((v) => setOn(v?.kind === 'recording'), () => {})
    return window.yogurt.widget.onState((v) => setOn(v?.kind === 'recording'))
  }, [])
  return on
}

/**
 * Goma: Testar gravação. Records 10 s with the current mic and call settings (main does it in a temp folder, never a
 * meeting), shows both levels live, then what each track measured and what to fix, in plain words.
 * onboarding: the first-run screen's buttons (Testar agora / Pular, then Continuar) instead of the settings row's.
 */
export function TestRecording({ onboarding }: { onboarding?: { onDone(): void } } = {}) {
  const l = recordingCheckLabels()
  const meeting = useMeetingRecording()
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle')
  const [result, setResult] = useState<TestRecordingResult>()
  const [left, setLeft] = useState(SECONDS)
  const levels = useLiveLevels((p) => p.source === 'test', [])
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false; void window.yogurt.audio.cancelTest() }, [])

  const start = () => {
    setPhase('running'); setResult(undefined); setLeft(SECONDS)
    const began = Date.now()
    const tick = setInterval(() => setLeft(Math.max(0, SECONDS - Math.floor((Date.now() - began) / 1000))), 250)
    window.yogurt.audio.test().then((r) => r, (): TestRecordingResult => ({ ok: false, reason: 'failed' })).then((r) => {
      clearInterval(tick)
      if (!mounted.current) return
      setResult(r); setPhase('done')
    })
  }

  const disabled = meeting && phase !== 'running'
  const ok = result?.ok ? result : undefined
  const allGood = ok && ok.tracks.every((s) => verdictOf(s) === 'ok')
  const startLabel = phase === 'done' ? l.again : l.start
  const primaryClass = onboarding ? 'ob-button primary no-drag' : 'workspace-button primary shrink-0'

  return (
    <div data-testid="test-recording" data-phase={phase} className={onboarding ? 'test-recording test-recording-onboarding' : 'test-recording'}>
      {!onboarding && <div className="test-recording-head">
        <div className="settings-row-copy">
          <p className="settings-label">{l.test}</p>
          <p className="settings-description">{meeting && phase !== 'running' ? l.busy : l.testDescription}</p>
        </div>
        {phase === 'running'
          ? <button data-testid="test-recording-cancel" className="workspace-button shrink-0" onClick={() => void window.yogurt.audio.cancelTest()}>{l.cancel}</button>
          : <button data-testid="test-recording-start" disabled={disabled} className={primaryClass} onClick={start}>{startLabel}</button>}
      </div>}
      {phase === 'running' && <>
        <p data-testid="test-recording-status" role="status" className="settings-description flex items-center gap-1.5">
          <LoaderCircle size={13} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          {l.recording.replace('{s}', String(left))} · {l.testHow}
        </p>
        <TrackMeter levels={levels} testId="test-meter" />
      </>}
      {phase === 'idle' && onboarding && <p className="settings-description">{l.testHow}</p>}
      {phase === 'done' && result && (!result.ok
        ? <p data-testid="test-recording-failed" role="alert" className="settings-description text-danger">{result.reason === 'busy' ? l.busy : result.reason === 'cancelled' ? l.cancelled : l.failed}</p>
        : <div className="grid gap-2" role="status">
          {allGood && <p data-testid="test-recording-good" className="settings-description">{l.allGood}</p>}
          <ul className="test-recording-results">
            {result.tracks.map((s) => {
              const v = verdictOf(s)
              return <li key={s.track} data-testid={`test-result-${s.track}`} data-verdict={v}>
                <strong>{l[s.track]}</strong>
                <span className={v === 'ok' ? '' : 'audio-check-bad'}>{l.verdict[s.track][v]}</span>
                {s.file && s.seconds >= 1 && <span className="test-recording-numbers">{sysLabels().soundMeasure(s.activePct, s.activeDb)}</span>}
              </li>
            })}
          </ul>
          {result.warnings.map((w) => l.warn[w]).filter(Boolean).map((w) => <p key={w} className="settings-description text-danger">{w}</p>)}
        </div>)}
      {onboarding && <div className="ob-actions">
        {phase === 'running'
          ? <button data-testid="test-recording-cancel" className="ob-button quiet no-drag" onClick={() => void window.yogurt.audio.cancelTest()}>{l.cancel}</button>
          : phase === 'done'
            ? <><button data-testid="test-recording-continue" className="ob-button primary no-drag" onClick={onboarding.onDone}>{l.continue}</button>
              <button data-testid="test-recording-start" disabled={disabled} className="text-action no-drag" onClick={start}>{l.again}</button></>
            : <><button data-testid="test-recording-start" disabled={disabled} className={primaryClass} onClick={start}>{l.start}</button>
              <button data-testid="test-recording-skip" className="text-action no-drag" onClick={onboarding.onDone}>{l.skip}</button></>}
      </div>}
    </div>
  )
}
