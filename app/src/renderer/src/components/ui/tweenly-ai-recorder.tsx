/*
MIT License

Copyright (c) 2026 Manjunath Irukulla

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
/*
 * Goma: adapted from the Tweenly AI Recorder for this app.
 * - The app's own icons (components/Icons, lucide's shapes) and theme tokens (ink, muted, card, line, accent) instead of
 *   lucide-react and shadcn's; motion/react's own useReducedMotion.
 * - Goma records with its native helpers in the main process, not MediaRecorder: the note uses the controlled
 *   `RecorderPill` below, fed by the live levels main sends (audio:levels) and wired to the meeting's real
 *   pause/resume/stop. The standalone `AiRecorder` keeps the original behaviour (mic only, in the window) for demos.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform, type Transition } from 'motion/react'
import { Check, Mic, MicOff, Pause, Play, RotateCcw, Trash2 } from '../Icons'
import { cn } from '@/lib/utils'

export interface AiRecorderProps {
  /** Called after stop with the recorded audio and its duration. In simulate mode the blob is empty. */
  onRecordingComplete?: (blob: Blob, durationMs: number) => void
  /** Stop automatically after this many seconds. Default: undefined (no limit) */
  maxDuration?: number
  /** Fake the waveform and timer without touching the microphone. Useful for demos. Default: false */
  simulate?: boolean
  /** Color of the stop button, recording dot and played waveform (any CSS color). Default: the app's accent */
  accent?: string
  /** Height of the control in px. Default: 44 */
  size?: number
  /** Additional classes for the root element. Default: undefined */
  className?: string
}

type Phase = 'idle' | 'requesting' | 'recording' | 'paused' | 'recorded' | 'denied' | 'unavailable'
type Recording = { url: string | null; duration: number; peaks: number[] }

const PEAKS = 36
const SAMPLE_MS = 50
const BAR = 2.5
const BAR_GAP = 2
const spring: Transition = { type: 'spring', stiffness: 450, damping: 36 }
const ease = [0.22, 1, 0.36, 1] as const
const ACCENT = 'var(--accent)'

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const hash = (n: number, seed: number) => {
  const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453
  return x - Math.floor(x)
}
const noise = (x: number, seed = 0) => {
  const i = Math.floor(x)
  const f = x - i
  const u = f * f * (3 - 2 * f)
  return hash(i, seed) * (1 - u) + hash(i + 1, seed) * u
}
const speech = (t: number) => {
  const gate = clamp((noise(t * 0.45, 3) - 0.25) * 2.4)
  return clamp(0.06 + gate * (0.2 + noise(t * 5.2, 11) * 0.8))
}
const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const toPeaks = (levels: number[]) => {
  if (!levels.length) return Array.from({ length: PEAKS }, () => 0.1)
  const out: number[] = []
  for (let i = 0; i < PEAKS; i++) {
    const a = Math.floor((i / PEAKS) * levels.length)
    const b = Math.max(a + 1, Math.floor(((i + 1) / PEAKS) * levels.length))
    let m = 0
    for (let j = a; j < b && j < levels.length; j++) m = Math.max(m, levels[j])
    out.push(m)
  }
  const max = Math.max(...out, 0.05)
  return out.map((v) => clamp(0.12 + (v / max) * 0.88))
}

const iconButtonClass = 'grid shrink-0 place-items-center rounded-full text-muted transition-colors outline-none hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] disabled:cursor-default disabled:opacity-50'

function IconButton({ label, onClick, children, className, style, dim, reduced, testId, disabled }: {
  label: string; onClick: () => void; children: ReactNode; className?: string; style?: CSSProperties; dim: number; reduced: boolean; testId?: string; disabled?: boolean
}) {
  return (
    <motion.button type="button" aria-label={label} title={label} onClick={onClick} data-testid={testId} disabled={disabled}
      whileTap={reduced ? undefined : { scale: 0.9 }} transition={spring} className={cn(iconButtonClass, className)} style={{ width: dim, height: dim, ...style }}>
      {children}
    </motion.button>
  )
}

/**
 * The scrolling live waveform: one bar per 50 ms sample of `level()`, newest on the right, fading to the left.
 * paused: the bars stop scrolling and dim. Draws with the canvas's text color.
 */
function LiveWave({ level, recording, width, height, testId }: { level: (now: number) => number; recording: boolean; width: number; height: number; testId?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduced = !!useReducedMotion()
  const read = useRef(level)
  const rec = useRef(recording)
  useEffect(() => { read.current = level; rec.current = recording })
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let raf = 0, lastSample = performance.now(), W = 0, H = 0, fill = 'currentColor'
    const samples: number[] = []
    const resize = () => {
      const r = canvas.getBoundingClientRect()
      W = r.width; H = r.height
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      fill = getComputedStyle(canvas).color
    }
    resize()
    const tick = (now: number) => {
      const on = rec.current
      if (on) {
        while (now - lastSample >= SAMPLE_MS) {
          lastSample += SAMPLE_MS
          samples.push(clamp(read.current(lastSample)))
          if (samples.length > 160) samples.shift()
        }
      } else lastSample = now
      ctx.clearRect(0, 0, W, H)
      ctx.fillStyle = fill
      const step = BAR + BAR_GAP
      const shift = on && !reduced ? ((now - lastSample) / SAMPLE_MS) * step : 0
      const count = Math.ceil(W / step) + 1
      for (let i = 0; i < count; i++) {
        const v = samples[samples.length - 1 - i] ?? 0
        const x = W - BAR - i * step - shift + step
        if (x < -BAR) break
        const h = Math.max(BAR, v * H)
        ctx.globalAlpha = (on ? 0.85 : 0.35) * clamp(x / (W * 0.25))
        ctx.beginPath()
        if (ctx.roundRect) ctx.roundRect(x, (H - h) / 2, BAR, h, BAR / 2)
        else ctx.rect(x, (H - h) / 2, BAR, h)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [reduced])
  return <canvas ref={ref} data-testid={testId} aria-hidden="true" className="block" style={{ width, height, color: 'var(--accent)' }} />
}

function RecordingDot({ recording, accent }: { recording: boolean; accent: string }) {
  const reduced = !!useReducedMotion()
  return <motion.span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: accent }}
    animate={recording && !reduced ? { opacity: [1, 0.3, 1] } : { opacity: recording ? 1 : 0.35 }}
    transition={recording && !reduced ? { duration: 1.4, repeat: Infinity, ease: [0.76, 0, 0.24, 1] } : { duration: 0.25, ease }} />
}

/**
 * Goma: the recorder's look for a meeting that the app is recording. Nothing here records: the levels come from main,
 * and the buttons call the meeting's own pause/resume/stop. The timer and the extra controls (mic switch, meter) are
 * the note's own, passed in so they keep their behaviour.
 */
export function RecorderPill({ paused, level, timer, children, onTogglePause, onStop, pauseLabel, stopLabel, pausing, accent = ACCENT, dotColor, size = 40, waveTestId, className }: {
  /** Goma 0.5: the recording dot in the tape's "now" colour; the buttons keep `accent` */
  dotColor?: string
  paused: boolean
  /** 0..1, read every 50 ms */
  level: () => number
  timer: ReactNode
  /** extra controls between the waveform and the buttons (the mic switch, the per-track meter) */
  children?: ReactNode
  onTogglePause: () => void
  onStop: (e: React.MouseEvent) => void
  pauseLabel: string
  stopLabel: string
  pausing?: boolean
  accent?: string
  size?: number
  waveTestId?: string
  className?: string
}) {
  const reduced = !!useReducedMotion()
  const inner = Math.max(24, size - 10)
  const icon = Math.round(inner * 0.5)
  return (
    <motion.div layout transition={reduced ? { duration: 0 } : spring} data-recorder="tweenly"
      className={cn('relative flex items-center gap-1.5 overflow-hidden border border-line bg-card px-1.5 text-ink shadow-[var(--shadow-soft)]', className)}
      style={{ height: size, borderRadius: size / 2 }}>
      <div className="flex items-center gap-2 pl-1.5">
        <RecordingDot recording={!paused} accent={dotColor ?? accent} />
        <span className="min-w-9 text-xs font-medium tabular-nums">{timer}</span>
      </div>
      <LiveWave level={level} recording={!paused} width={112} height={Math.round(size * 0.5)} testId={waveTestId} />
      {children}
      <IconButton label={pauseLabel} onClick={onTogglePause} dim={inner} reduced={reduced} testId="note-pause" disabled={pausing}>
        {paused ? <Mic style={{ width: icon * 0.85, height: icon * 0.85 }} aria-hidden="true" /> : <Pause style={{ width: icon * 0.85, height: icon * 0.85 }} aria-hidden="true" />}
      </IconButton>
      <motion.button type="button" data-testid="note-stop" aria-label={stopLabel} title={stopLabel} onClick={onStop}
        whileTap={reduced ? undefined : { scale: 0.9 }} transition={spring}
        className={cn(iconButtonClass, 'text-white hover:bg-transparent hover:text-white hover:brightness-110')}
        style={{ width: inner, height: inner, backgroundColor: accent }}>
        <Check style={{ width: icon, height: icon }} strokeWidth={2.5} aria-hidden="true" />
      </motion.button>
    </motion.div>
  )
}

/** The original recorder: records the microphone in the window with MediaRecorder (demos; Goma's meetings use RecorderPill) */
export function AiRecorder({ onRecordingComplete, maxDuration, simulate = false, accent = ACCENT, size = 44, className }: AiRecorderProps) {
  const reduced = !!useReducedMotion()
  const [phase, setPhase] = useState<Phase>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [rec, setRec] = useState<Recording | null>(null)
  const [playing, setPlaying] = useState(false)
  const [posSec, setPosSec] = useState(0)
  const [announce, setAnnounce] = useState('')

  const audioRef = useRef<HTMLAudioElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const levelsRef = useRef<number[]>([])
  const baseRef = useRef(0)
  const segRef = useRef(0)
  const durationRef = useRef(0)
  const cancelRef = useRef(false)
  const urlRef = useRef<string | null>(null)
  const aliveRef = useRef(true)
  const simPosRef = useRef(0)
  const phaseRef = useRef<Phase>('idle')
  const live = useRef({ onRecordingComplete, maxDuration })
  const finishRef = useRef<(commit: boolean) => void>(() => {})
  const bufRef = useRef(new Uint8Array(512))

  const progress = useMotionValue(0)
  const clip = useTransform(progress, (p) => `inset(0 ${(1 - p) * 100}% 0 0)`)

  const inner = Math.max(24, size - 12)
  const icon = Math.round(inner * 0.5)
  const capturing = phase === 'recording' || phase === 'paused'

  useEffect(() => { live.current = { onRecordingComplete, maxDuration }; phaseRef.current = phase })

  const release = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    analyserRef.current = null
    void ctxRef.current?.close().catch(() => {})
    ctxRef.current = null
  }
  const elapsedNow = () => baseRef.current + (phaseRef.current === 'recording' ? performance.now() - segRef.current : 0)
  const begin = () => {
    levelsRef.current = []
    baseRef.current = 0
    segRef.current = performance.now()
    phaseRef.current = 'recording'
    setElapsed(0)
    setPhase('recording')
    setAnnounce('Gravação iniciada')
  }
  const finalize = (blob: Blob, duration: number) => {
    if (!aliveRef.current) return
    release()
    if (cancelRef.current) { setPhase('idle'); setAnnounce('Gravação descartada'); return }
    const url = blob.size ? URL.createObjectURL(blob) : null
    urlRef.current = url
    progress.set(0)
    simPosRef.current = 0
    setPosSec(0)
    setRec({ url, duration, peaks: toPeaks(levelsRef.current) })
    setPhase('recorded')
    setAnnounce(`Gravação salva, ${fmt(duration)}`)
    live.current.onRecordingComplete?.(blob, duration)
  }
  const finish = (commit: boolean) => {
    const duration = elapsedNow()
    durationRef.current = duration
    cancelRef.current = !commit
    phaseRef.current = 'idle'
    const r = recorderRef.current
    recorderRef.current = null
    if (r && r.state !== 'inactive') r.stop()
    else finalize(new Blob([], { type: 'audio/webm' }), duration)
  }
  useEffect(() => { finishRef.current = finish })

  const start = async () => {
    if (simulate) { begin(); return }
    setPhase('requesting')
    setAnnounce('Pedindo o microfone')
    let stream: MediaStream
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new DOMException('Recording unsupported', 'NotSupportedError')
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      if (!aliveRef.current) return
      const name = err instanceof DOMException ? err.name : ''
      const denied = name === 'NotAllowedError' || name === 'SecurityError'
      setPhase(denied ? 'denied' : 'unavailable')
      setAnnounce(denied ? 'Acesso ao microfone negado' : 'Nenhum microfone encontrado')
      return
    }
    if (!aliveRef.current) { stream.getTracks().forEach((t) => t.stop()); return }
    streamRef.current = stream
    try {
      const ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      analyser.smoothingTimeConstant = 0.5
      ctx.createMediaStreamSource(stream).connect(analyser)
      ctxRef.current = ctx
      analyserRef.current = analyser
    } catch { /* the waveform is optional; recording still works */ }
    const recorder = new MediaRecorder(stream)
    chunksRef.current = []
    recorder.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data) }
    recorder.onstop = () => { finalize(new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' }), durationRef.current) }
    recorderRef.current = recorder
    recorder.start(250)
    begin()
  }
  const pause = () => { baseRef.current += performance.now() - segRef.current; phaseRef.current = 'paused'; recorderRef.current?.pause(); setPhase('paused'); setAnnounce('Gravação pausada') }
  const resume = () => { segRef.current = performance.now(); phaseRef.current = 'recording'; recorderRef.current?.resume(); setPhase('recording'); setAnnounce('Gravação retomada') }
  const remove = () => {
    audioRef.current?.pause()
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = null
    setPlaying(false); setRec(null); setPhase('idle'); setAnnounce('Gravação apagada')
  }

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      const r = recorderRef.current
      recorderRef.current = null
      if (r && r.state !== 'inactive') { r.onstop = null; r.stop() }
      streamRef.current?.getTracks().forEach((t) => t.stop())
      void ctxRef.current?.close().catch(() => {})
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
  }, [])

  // the level read by the waveform, and the timer and the time limit while recording
  const level = (now: number) => {
    const an = analyserRef.current, buf = bufRef.current
    let v = simulate ? speech(now / 1000) : 0
    if (an) {
      an.getByteTimeDomainData(buf)
      let sum = 0
      for (let i = 0; i < an.fftSize && i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x }
      v = clamp(Math.sqrt(sum / Math.min(an.fftSize, buf.length)) * 4.5)
    }
    if (phaseRef.current === 'recording') levelsRef.current.push(v)
    return v
  }
  useEffect(() => {
    if (!capturing) return
    let raf = 0, shown = -1
    const tick = (now: number) => {
      if (phaseRef.current === 'recording') {
        const ms = baseRef.current + now - segRef.current
        const sec = Math.floor(ms / 1000)
        if (sec !== shown) { shown = sec; setElapsed(ms) }
        const max = live.current.maxDuration
        if (max && ms >= max * 1000) { finishRef.current(true); return }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [capturing])

  useEffect(() => {
    if (!playing || !rec) return
    let raf = 0, last = performance.now(), shown = -1
    const tick = (now: number) => {
      const a = audioRef.current
      let ms: number
      if (rec.url && a) ms = a.currentTime * 1000
      else { simPosRef.current += now - last; ms = simPosRef.current }
      last = now
      const frac = clamp(ms / rec.duration)
      progress.set(frac)
      const sec = Math.floor((frac * rec.duration) / 1000)
      if (sec !== shown) { shown = sec; setPosSec(sec) }
      if (frac >= 1 || (rec.url && a?.ended)) { setPlaying(false); return }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, rec, progress])

  const seek = (frac: number) => {
    if (!rec) return
    const f = clamp(frac)
    progress.set(f)
    simPosRef.current = f * rec.duration
    setPosSec(Math.floor((f * rec.duration) / 1000))
    const a = audioRef.current
    if (rec.url && a) a.currentTime = (f * rec.duration) / 1000
  }
  const togglePlay = () => {
    if (!rec) return
    const a = audioRef.current
    if (playing) { a?.pause(); setPlaying(false); return }
    if (progress.get() >= 0.999) seek(0)
    if (rec.url && a) a.play().catch(() => setPlaying(false))
    setPlaying(true)
  }
  const seekFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    seek((e.clientX - r.left) / r.width)
  }

  const group = capturing ? 'rec' : phase === 'recorded' ? 'play' : phase === 'denied' || phase === 'unavailable' ? 'blocked' : 'idle'
  const fade: Transition = reduced ? { duration: 0 } : { duration: 0.25, ease }
  const contentMotion = { initial: { opacity: 0, filter: 'blur(4px)' }, animate: { opacity: 1, filter: 'blur(0px)' }, exit: { opacity: 0, filter: 'blur(4px)' }, transition: fade }

  return (
    <div className={cn('inline-flex', className)}>
      <span className="sr-only" role="status" aria-live="polite">{announce}</span>
      <motion.div layout transition={reduced ? { duration: 0 } : spring}
        className={cn('relative flex items-center overflow-hidden border border-line bg-card text-ink shadow-[var(--shadow-soft)]', group === 'idle' ? 'p-0' : 'px-1.5')}
        style={{ height: size, borderRadius: size / 2, minWidth: size }}>
        <AnimatePresence mode="popLayout" initial={false}>
          {group === 'idle' && (
            <motion.button key="idle" type="button" layout="position" {...contentMotion} onClick={() => void start()} disabled={phase === 'requesting'}
              aria-label="Começar a gravar" title="Começar a gravar" whileTap={reduced ? undefined : { scale: 0.92 }}
              className={cn(iconButtonClass, 'text-ink disabled:cursor-wait')} style={{ width: size - 2, height: size - 2 }}>
              <motion.span animate={phase === 'requesting' && !reduced ? { opacity: [1, 0.35, 1] } : { opacity: 1 }}
                transition={phase === 'requesting' ? { duration: 1.2, repeat: Infinity, ease: [0.76, 0, 0.24, 1] } : fade}>
                <Mic style={{ width: icon, height: icon }} aria-hidden="true" />
              </motion.span>
            </motion.button>
          )}
          {group === 'blocked' && (
            <motion.div key="blocked" layout="position" {...contentMotion} className="flex items-center gap-2 pr-1">
              <span className="grid shrink-0 place-items-center text-muted" style={{ width: inner, height: inner }}><MicOff style={{ width: icon, height: icon }} aria-hidden="true" /></span>
              <span className="text-xs whitespace-nowrap text-muted">{phase === 'denied' ? 'Acesso ao microfone negado' : 'Nenhum microfone encontrado'}</span>
              <IconButton label="Tentar de novo" onClick={() => void start()} dim={inner} reduced={reduced}><RotateCcw style={{ width: icon * 0.85, height: icon * 0.85 }} aria-hidden="true" /></IconButton>
            </motion.div>
          )}
          {group === 'rec' && (
            <motion.div key="rec" layout="position" {...contentMotion} className="flex items-center gap-1.5">
              <IconButton label="Descartar gravação" onClick={() => finish(false)} dim={inner} reduced={reduced}><Trash2 style={{ width: icon * 0.85, height: icon * 0.85 }} aria-hidden="true" /></IconButton>
              <div className="flex items-center gap-2 pl-0.5">
                <RecordingDot recording={phase === 'recording'} accent={accent} />
                <span role="timer" aria-label={`Tempo de gravação ${fmt(elapsed)}`} className="w-9 text-xs font-medium tabular-nums">{fmt(elapsed)}</span>
              </div>
              <LiveWave level={level} recording={phase === 'recording'} width={128} height={Math.round(size * 0.5)} />
              {phase === 'recording'
                ? <IconButton label="Pausar gravação" onClick={pause} dim={inner} reduced={reduced}><Pause style={{ width: icon * 0.85, height: icon * 0.85 }} aria-hidden="true" /></IconButton>
                : <IconButton label="Retomar gravação" onClick={resume} dim={inner} reduced={reduced}><Mic style={{ width: icon * 0.85, height: icon * 0.85 }} aria-hidden="true" /></IconButton>}
              <IconButton label="Parar e salvar" onClick={() => finish(true)} dim={inner} reduced={reduced} className="text-white hover:bg-transparent hover:text-white hover:brightness-110" style={{ backgroundColor: accent }}>
                <Check style={{ width: icon, height: icon }} strokeWidth={2.5} aria-hidden="true" />
              </IconButton>
            </motion.div>
          )}
          {group === 'play' && rec && (
            <motion.div key="play" layout="position" {...contentMotion} className="flex items-center gap-1.5">
              {rec.url && <audio ref={audioRef} src={rec.url} preload="metadata" onEnded={() => setPlaying(false)} className="hidden" />}
              <IconButton label={playing ? 'Pausar' : 'Ouvir gravação'} onClick={togglePlay} dim={inner} reduced={reduced} className="bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] text-ink">
                {playing ? <Pause style={{ width: icon * 0.8, height: icon * 0.8 }} fill="currentColor" aria-hidden="true" /> : <Play style={{ width: icon * 0.8, height: icon * 0.8 }} fill="currentColor" className="translate-x-px" aria-hidden="true" />}
              </IconButton>
              <div role="slider" tabIndex={0} aria-label="Posição" aria-valuemin={0} aria-valuemax={Math.round(rec.duration / 1000)} aria-valuenow={posSec}
                aria-valuetext={`${fmt(posSec * 1000)} de ${fmt(rec.duration)}`}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekFromPointer(e) }}
                onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) seekFromPointer(e) }}
                onKeyDown={(e) => {
                  const p = progress.get()
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') seek(p + 0.05)
                  else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') seek(p - 0.05)
                  else if (e.key === 'Home') seek(0)
                  else if (e.key === 'End') seek(1)
                  else if (e.key === ' ' || e.key === 'Enter') togglePlay()
                  else return
                  e.preventDefault()
                }}
                className="relative flex cursor-pointer touch-none items-center rounded-md px-1 outline-none select-none focus-visible:outline-2 focus-visible:outline-[var(--focus)]" style={{ height: size * 0.6 }}>
                <Bars peaks={rec.peaks} height={size * 0.5} className="text-ink/25" />
                <motion.div className="absolute inset-y-0 left-1 flex items-center" style={{ clipPath: clip, color: accent }} aria-hidden="true"><Bars peaks={rec.peaks} height={size * 0.5} /></motion.div>
              </div>
              <span className="w-9 text-right text-xs tabular-nums text-muted">{fmt(playing || posSec > 0 ? posSec * 1000 : rec.duration)}</span>
              <IconButton label="Apagar gravação" onClick={remove} dim={inner} reduced={reduced}><Trash2 style={{ width: icon * 0.85, height: icon * 0.85 }} aria-hidden="true" /></IconButton>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}

function Bars({ peaks, height, className }: { peaks: number[]; height: number; className?: string }) {
  return (
    <div className={cn('flex items-center', className)} style={{ height, gap: BAR_GAP }} aria-hidden="true">
      {peaks.map((p, i) => <span key={i} className="shrink-0 rounded-full bg-current" style={{ width: BAR, height: Math.max(BAR, p * height) }} />)}
    </div>
  )
}

export default AiRecorder
