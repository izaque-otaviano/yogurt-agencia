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
 * - Goma records with its native helpers in the main process, never in the window: only the controlled
 *   `RecorderPill` is kept, fed by the live levels main sends (audio:levels) and wired to the meeting's real
 *   pause/resume/stop. The original standalone recorder (getUserMedia + MediaRecorder in the page) was removed: the
 *   windows are never given the microphone (windowSecurity.ts), so it could only ever have failed.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { motion, useReducedMotion, type Transition } from 'motion/react'
import { Check, Mic, Pause } from '../Icons'
import { cn } from '@/lib/utils'

const SAMPLE_MS = 50
const BAR = 2.5
const BAR_GAP = 2
const spring: Transition = { type: 'spring', stiffness: 450, damping: 36 }
const ease = [0.22, 1, 0.36, 1] as const
const ACCENT = 'var(--accent)'

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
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

