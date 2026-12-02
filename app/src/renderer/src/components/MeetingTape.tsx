import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import type { WidgetView } from '../../../shared/types'
import { clock, echoRuns, transcriptSpeaker } from '../../../shared/transcript'
import { useLanguage } from '../i18n'
import { noteLabels } from '../noteLabels'
import { liveHorizon, mergeGap, runAt, stepTape, tapeMarks, tapeRuns, tapeTicks, tapeVoices, timeToX, voiceColor, xToTime, type TapeLine, type TapeLink } from '../meetingTape'

type Line = TapeLine & { meetingId: string; hidden?: boolean; echoConfident?: boolean }
const lineKey = (line: Pick<TapeLine, 'track' | 'startMs'>) => `${line.track}:${line.startMs}`

/** The meeting's lines for the tape (the mic's echo of the call left out, as in the transcript), live while it records */
export function useTapeLines(id: string): { lines: TapeLine[]; loaded: boolean } {
  const [state, setState] = useState<{ id: string; lines: Line[]; loaded: boolean }>({ id, lines: [], loaded: false })
  useEffect(() => {
    let active = true, epoch = 0
    setState({ id, lines: [], loaded: false })
    const load = () => {
      const request = ++epoch
      void window.yogurt.transcript.get(id, { hidden: true }).then(saved => {
        if (active && request === epoch) setState({ id, lines: saved, loaded: true })
      }, () => { if (active && request === epoch) setState(current => ({ ...current, loaded: true })) })
    }
    const offSegment = window.yogurt.transcript.onSegment(line => {
      if (line.meetingId !== id) return
      setState(current => current.lines.some(have => lineKey(have) === lineKey(line)) ? current
        : { ...current, lines: [...current.lines, line].sort((a, b) => a.startMs - b.startMs) })
    })
    const offSpeakers = window.yogurt.transcript.onSpeakers(changed => { if (changed === id) load() })
    const offReplaced = window.yogurt.transcript.onReplaced?.(changed => { if (changed === id) load() })
    load()
    return () => { active = false; offSegment(); offSpeakers(); offReplaced?.() }
  }, [id])
  const current = state.id === id ? state : undefined
  const lines = useMemo(() => echoRuns(current?.lines ?? []).filter(run => !run.echo).flatMap(run => run.lines).filter(line => line.endMs >= line.startMs), [current?.lines])
  return { lines, loaded: !!current?.loaded }
}

/** Time recorded so far, counted on from main's last snapshot once a second */
function useElapsed(view: WidgetView | null | undefined, on: boolean): number {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!on || !view || view.kind !== 'recording' || view.paused) return
    const timer = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(timer)
  }, [on, view])
  if (!on || !view) return 0
  return view.elapsedMs + (view.kind === 'recording' && !view.paused ? Math.max(0, Date.now() - view.at) : 0)
}

const HEIGHT = 34
/** the call's lane and the mic's lane inside the rail */
const LANE = { them: { y: 7, h: 12 }, me: { y: 22, h: 6 } } as const

/**
 * Goma 0.5: the meeting as a tape. The whole recording on one ribbon as wide as the reading column: a coloured run
 * for each stretch of talk (the call above, the mic below, one stable colour per voice), search matches as notches,
 * the playhead while it plays and a "now" marker while it records. Click or Enter plays from there; the arrows walk it.
 */
export function MeetingTape({ id, lines, durationMs, audio, recording, paused = false, recorder, link, onSeek }: {
  id: string
  lines: TapeLine[]
  /** the finished recording's length; while it records the tape reads the recorder instead */
  durationMs: number
  /** there is a recording to listen to (or to wait for) */
  audio: boolean
  recording: boolean
  paused?: boolean
  recorder?: WidgetView | null
  link: TapeLink
  /** play from this moment (when there is audio) and show its line in the transcript */
  onSeek: (ms: number) => void
}) {
  useLanguage()
  const label = noteLabels()
  const helpId = useId()
  const rail = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [rtl, setRtl] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [solo, setSolo] = useState<string | null>(null)
  const { timeMs, playing, matches, current } = useSyncExternalStore(link.subscribe, link.get)
  const elapsed = useElapsed(recorder, recording)
  const shown = lines.length > 0 || audio || recording

  useEffect(() => { setSolo(null); setCursor(null); setHover(null) }, [id])
  // the player moved: the keyboard's own cursor gives way to it
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => { if (pending.current === undefined) setCursor(null) }, [timeMs])
  useEffect(() => () => clearTimeout(pending.current), [])
  useLayoutEffect(() => {
    const el = rail.current
    if (!el) return
    const measure = () => { setWidth(el.clientWidth); setRtl(getComputedStyle(el).direction === 'rtl') }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [shown])

  const lastEnd = lines.length ? lines.reduce((end, line) => Math.max(end, line.endMs), 0) : 0
  /** the recorded time; while it records, "now" */
  const total = recording ? Math.max(elapsed, lastEnd) : Math.max(durationMs, lastEnd)
  /** the time the full ribbon stands for: a horizon ahead of now while it records */
  const span = recording ? liveHorizon(total) : total
  const voices = useMemo(() => {
    const list = tapeVoices(lines)
    return [...list.filter(voice => voice.track === 'me'), ...list.filter(voice => voice.track !== 'me')]
  }, [lines])
  const runs = useMemo(() => tapeRuns(lines, mergeGap(span, width)), [lines, span, width])
  const marks = useMemo(() => tapeMarks(matches, current, span, width), [matches, current, span, width])
  const ticks = useMemo(() => tapeTicks(span), [span])
  if (!shown || total <= 0 && !recording) return null

  const voiceOf = new Map(voices.map(voice => [voice.key, voice]))
  const nameOf = (key: string) => { const voice = voiceOf.get(key); return voice ? transcriptSpeaker(voice) : '' }
  const x = (ms: number) => { const at = timeToX(ms, span, width); return rtl ? width - at : at }
  const slack = width > 0 ? (span / width) * 3 : 0
  const value = Math.min(total, cursor ?? timeMs ?? (recording ? total : 0))
  const speakerAt = (ms: number) => { const run = runAt(runs.filter(r => !solo || r.key === solo), ms, slack); return run ? nameOf(run.key) : '' }
  const valueText = [label.tapeOf(clock(value), clock(total)), speakerAt(value) || (lines.length ? label.tapeSilence : '')].filter(Boolean).join(', ')
  const state = recording ? 'live' : lines.length ? 'ready' : 'neutral'

  const msAt = (e: PointerEvent | React.MouseEvent) => {
    const box = rail.current!.getBoundingClientRect()
    const at = e.clientX - box.left
    return Math.min(total, xToTime(rtl ? box.width - at : at, span, box.width))
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clearTimeout(pending.current); pending.current = undefined; onSeek(value); return }
    const to = stepTape(value, e.key, e.shiftKey, total, rtl)
    if (to === null) return
    e.preventDefault()
    // while it plays the arrows move the sound itself; otherwise they move a cursor that Enter plays from
    // (a held key walks the cursor, and the sound follows once it rests)
    setCursor(to)
    clearTimeout(pending.current); pending.current = undefined
    if (playing) pending.current = setTimeout(() => { pending.current = undefined; onSeek(Math.min(to, Math.max(0, total - 500))) }, 160)
  }
  const hoverMark = hover === null ? undefined : marks.find(mark => Math.abs(x(mark.ms) - x(hover)) <= 4)
  const hoverName = hover === null ? '' : speakerAt(hover)
  const hoverVoice = hover === null ? undefined : runAt(runs.filter(r => !solo || r.key === solo), hover, slack)
  const tipX = hover === null ? 0 : Math.min(Math.max(x(hover), 8), Math.max(8, width - 8))

  return (
    <div className="fita" data-testid="meeting-tape" data-state={state} data-paused={paused || undefined} data-solo={solo ? '' : undefined}>
      <div ref={rail} className="fita-trilho" data-testid="meeting-tape-track" role="slider" tabIndex={0}
        aria-label={label.tape} aria-describedby={helpId} aria-valuemin={0} aria-valuemax={Math.round(total / 1000)} aria-valuenow={Math.round(value / 1000)} aria-valuetext={valueText}
        style={{ height: HEIGHT }} onKeyDown={onKeyDown} onBlur={() => { if (pending.current === undefined) setCursor(null) }}
        onPointerMove={e => setHover(msAt(e))} onPointerLeave={() => setHover(null)}
        onClick={e => { const ms = msAt(e); setCursor(null); onSeek(ms) }}>
        {width > 0 && <svg className="fita-desenho" width={width} height={HEIGHT} aria-hidden="true" focusable="false">
          {recording && <rect className="fita-gravado" x={rtl ? x(total) : 0} y={0} width={Math.max(0, Math.abs(x(total) - x(0)))} height={HEIGHT} />}
          {ticks.map(ms => <line key={ms} className="fita-marca-tempo" x1={Math.round(x(ms)) + 0.5} x2={Math.round(x(ms)) + 0.5} y1={HEIGHT - 5} y2={HEIGHT} />)}
          {runs.map(run => {
            const lane = LANE[run.track], a = x(run.startMs), b = x(run.endMs)
            const left = Math.round(Math.min(a, b)), w = Math.max(2, Math.round(Math.abs(b - a)) - 1)
            return <rect key={`${run.track}:${run.startMs}`} data-testid="meeting-tape-run" data-voice={run.key} data-dim={solo && solo !== run.key ? '' : undefined}
              className="fita-fala" x={left} y={lane.y} width={w} height={lane.h} rx={Math.min(3, w / 2, lane.h / 2)} fill={voiceColor(voiceOf.get(run.key)?.voz)} />
          })}
          {marks.map(mark => <rect key={mark.ms} data-testid="meeting-tape-mark" data-current={mark.current || undefined} className="fita-achado"
            x={Math.round(x(mark.ms)) - 1} y={0} width={mark.current ? 3 : 2} height={mark.current ? HEIGHT : 5} rx={1} />)}
        </svg>}
        {timeMs !== null && !recording && <span className="fita-agulha" data-testid="meeting-tape-playhead" data-moving={playing || undefined} style={{ left: x(Math.min(timeMs, total)) }} aria-hidden="true" />}
        {recording && <span className="fita-agora" data-testid="meeting-tape-now" style={{ left: x(total) }} aria-hidden="true" />}
        {cursor !== null && <span className="fita-cursor" data-testid="meeting-tape-cursor" style={{ left: x(cursor) }} aria-hidden="true" />}
        {hover !== null && <>
          <span className="fita-mira" style={{ left: x(hover) }} aria-hidden="true" />
          <span className="fita-dica" data-testid="meeting-tape-tip" aria-hidden="true" style={{ left: tipX, '--fita-dica-voz': hoverVoice ? voiceColor(voiceOf.get(hoverVoice.key)?.voz) : 'transparent' } as CSSProperties}
            data-edge={tipX < 90 ? 'start' : tipX > width - 90 ? 'end' : undefined}>
            {hoverName && <><i className="fita-ponto" aria-hidden="true" /><strong>{hoverName}</strong></>}
            <time>{clock(hover)}</time>
            {hoverMark && <span className="fita-dica-achado">{label.tapeMatches(hoverMark.count)}</span>}
          </span>
        </>}
      </div>
      <p id={helpId} className="sr-only">{label.tapeHelp}</p>
      <div className="fita-pe">
        {voices.length > 0 && <ul className="fita-vozes" aria-label={label.tapeVoices}>
          {voices.map(voice => {
            const name = transcriptSpeaker(voice), on = solo === voice.key
            return <li key={voice.key}>
              <button type="button" data-testid="meeting-tape-voice" data-voice={voice.key} className="fita-voz" aria-pressed={on} data-dim={solo && !on ? '' : undefined}
                title={`${label.tapeTalk(name, Math.round(voice.talkMs / 60_000))}. ${on ? label.tapeAll : label.tapeOnly(name)}`}
                style={{ '--voz': voiceColor(voice.voz) } as CSSProperties} onClick={() => setSolo(on ? null : voice.key)}>
                <i className="fita-ponto" data-track={voice.track} aria-hidden="true" /><span>{name}</span>
              </button>
            </li>
          })}
        </ul>}
        <span className="fita-tempo" data-testid="meeting-tape-time" aria-hidden="true">
          {recording ? <><i className="fita-ponto-agora" aria-hidden="true" />{paused ? label.paused : label.tapeNow} {clock(total)}</>
            : timeMs !== null || cursor !== null ? label.tapeOf(clock(value), clock(total))
              : <>{!lines.length && <span className="fita-tempo-nota">{label.noTranscript}</span>}{clock(total)}</>}
        </span>
      </div>
    </div>
  )
}
