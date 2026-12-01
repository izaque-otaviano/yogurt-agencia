import { existsSync, lstatSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Capture, CaptureOpts, Track, WarnCode } from './capture'
import { statsOf, type TrackStats } from '../shared/audioCheck'
import { createTrackMeter, type LiveLevels } from '../shared/liveLevels'

/** Goma: Ajustes → Gravação → Testar gravação. busy: a meeting is recording (or its files are being finished); running: a test is on already */
export type TestRecordingResult =
  | { ok: true; tracks: TrackStats[]; warnings: WarnCode[] }
  | { ok: false; reason: 'busy' | 'running' | 'cancelled' | 'failed' }

const PREFIX = 'goma-test-recording-'

/**
 * Records durationMs with the person's mic and call settings through the same recorder as a meeting, into a temp
 * folder that is never a meeting (nothing reaches the library), measures what came in with statsOf, and removes the
 * folder whatever happens. Only levels leave it while it runs.
 */
export function createTestRecording(d: {
  /** a meeting is recording, or its files are still being finished */
  busy: () => boolean
  start: (dir: string, o?: CaptureOpts) => Capture
  /** where temp folders go (the system's temp folder) */
  tempRoot: string
  mic: () => string | null
  level: (lv: LiveLevels) => void
  durationMs?: number
  now?: () => number
}) {
  const durationMs = d.durationMs ?? 10_000
  const now = d.now ?? Date.now
  let running: { capture: Capture; cancel: () => void } | null = null

  /**
   * Folders left by a quit or crash mid-test. The system's temp folder can be shared with other accounts (Linux's
   * /tmp), so only what a test makes is removed: a real folder (never a link someone left under the name) that is
   * this account's own. One that can't be removed doesn't keep the others.
   */
  const sweep = () => {
    let names: string[]
    try { names = readdirSync(d.tempRoot) } catch (e) { console.warn('TEST-RECORDING could not read the temp folder', e); return }
    const me = process.getuid?.()
    for (const f of names) {
      if (!f.startsWith(PREFIX)) continue
      try {
        const st = lstatSync(join(d.tempRoot, f))
        if (!st.isDirectory() || (me !== undefined && st.uid !== me)) continue
        rmSync(join(d.tempRoot, f), { recursive: true, force: true })
      } catch (e) { console.warn('TEST-RECORDING could not clear an old temp folder', e) }
    }
  }

  async function run(): Promise<TestRecordingResult> {
    if (running) return { ok: false, reason: 'running' }
    if (d.busy()) return { ok: false, reason: 'busy' }
    sweep()
    let dir: string
    try { dir = mkdtempSync(join(d.tempRoot, PREFIX)) } catch (e) { console.error('TEST-RECORDING no temp folder', e); return { ok: false, reason: 'failed' } }
    const acc: Record<Track, ReturnType<typeof statsOf>> = { me: statsOf(), them: statsOf() }
    const heard: Record<Track, boolean> = { me: false, them: false }
    const warnings = new Set<WarnCode>()
    const meter = createTrackMeter(now())
    let cancelled = false
    let capture: Capture
    try {
      const mic = d.mic()
      capture = d.start(dir, mic ? { mic } : undefined)
    } catch (e) {
      console.error('TEST-RECORDING could not start', e)
      rmSync(dir, { recursive: true, force: true })
      return { ok: false, reason: 'failed' }
    }
    let crashed = false
    const ended = new Promise<void>((resolve) => capture.on('ended', (e) => { crashed = e.crashed; resolve() }))
    capture.on('pcm', (track, _ms, samples) => {
      heard[track] = true
      acc[track].push(samples)
      const t = now()
      meter.push(track, samples, t)
      const lv = meter.sample(t)
      if (lv) d.level({ ...lv, silent: null })
    })
    capture.on('warn', (code) => warnings.add(code))
    let timer: NodeJS.Timeout | undefined
    let wake!: () => void
    const done = new Promise<void>((resolve) => { wake = resolve; timer = setTimeout(resolve, durationMs) })
    running = { capture, cancel: () => { cancelled = true; wake() } }
    console.info('TEST-RECORDING started')
    try {
      await Promise.race([done, ended])
      clearTimeout(timer)
      await capture.stop()
      d.level({ me: 0, them: 0, silent: null })
      if (cancelled) return { ok: false, reason: 'cancelled' }
      // a recorder that died before the end said nothing useful about the devices
      if (crashed && !heard.me && !heard.them) return { ok: false, reason: 'failed' }
      const files = existsSync(dir) ? readdirSync(dir) : []
      const fileOf = (track: Track) => files.find((f) => f.startsWith(`${track}.`) && !f.endsWith('.json')) ?? (heard[track] ? `${track}` : null)
      const tracks = (['me', 'them'] as const).map((track) => acc[track].done(track, fileOf(track)))
      console.info(`TEST-RECORDING ${tracks.map((s) => `${s.track} ${s.seconds.toFixed(1)}s peak ${s.peakDb} dB sound ${s.activePct}%`).join(' | ')}${warnings.size ? ` warnings ${[...warnings].join(',')}` : ''}`)
      return { ok: true, tracks, warnings: [...warnings] }
    } catch (e) {
      console.error('TEST-RECORDING failed', e)
      return { ok: false, reason: 'failed' }
    } finally {
      running = null
      try { rmSync(dir, { recursive: true, force: true }) } catch (e) { console.error('TEST-RECORDING could not remove its temp folder', e) }
    }
  }

  return {
    run,
    /** stops a test early (the person left, or a meeting starts); its result is "cancelled" */
    cancel() { running?.cancel() },
    get running() { return !!running },
  }
}
