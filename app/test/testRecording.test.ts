import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Capture, encodeFrame, type CaptureOpts, type CaptureProc } from '../src/main/capture'
import { createTestRecording } from '../src/main/testRecording'
import type { LiveLevels } from '../src/shared/liveLevels'

const roots: string[] = []
afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }) })
const root = () => { const r = mkdtempSync(join(tmpdir(), 'goma-tr-test-')); roots.push(r); return r }

const tone = (n: number, a: number) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(i / 3))

/** a stand-in recorder: streams 100 ms chunks of each track while on; on stop writes me.ogg / them.ogg into its folder */
function fakeHelper(o: { me?: number; them?: number; crash?: boolean; warn?: 'no-system-audio' } = {}) {
  const starts: Array<{ dir: string; opts?: CaptureOpts }> = []
  const start = (dir: string, opts?: CaptureOpts) => {
    starts.push({ dir, opts })
    const ev = new EventEmitter(), stdin = new PassThrough(), stdout = new PassThrough()
    let ended = false
    const end = (code: number | null) => { if (ended) return; ended = true; clearInterval(timer); ev.emit('exit', code, null) }
    let ms = 0
    const timer = setInterval(() => {
      for (const track of ['me', 'them'] as const) {
        const a = o[track]
        if (a === undefined) continue
        stdout.write(encodeFrame({ t: 'pcm', track, ms, samples: tone(1600, a) }))
      }
      ms += 100
    }, 5)
    if (o.warn) setImmediate(() => stdout.write(encodeFrame({ t: 'warn', code: o.warn! })))
    if (o.crash) setTimeout(() => end(1), 2)
    stdin.on('data', (d: Buffer) => {
      if (!d.toString().includes('stop')) return
      for (const track of ['me', 'them'] as const) if (o[track] !== undefined) writeFileSync(join(dir, `${track}.ogg`), 'x')
      setImmediate(() => end(0))
    })
    const proc: CaptureProc = { stdin, stdout, on: (e, fn) => { ev.on(e, fn); return proc }, kill: () => { end(null); return true } }
    return new Capture(proc)
  }
  return { start, starts }
}

describe('test recording', () => {
  it('records into a temp folder, measures each track, and removes the folder', async () => {
    const tempRoot = root(), helper = fakeHelper({ me: 0.1, them: 0.05 }), levels: LiveLevels[] = []
    const test = createTestRecording({ busy: () => false, start: helper.start, tempRoot, mic: () => 'usb-mic', level: (lv) => levels.push(lv), durationMs: 120 })
    const r = await test.run()
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.tracks.map((s) => s.track)).toEqual(['me', 'them'])
    expect(r.tracks[0]).toMatchObject({ file: 'me.ogg' })
    expect(r.tracks[0].seconds).toBeGreaterThan(0)
    expect(r.tracks[0].activePct).toBeGreaterThan(90)
    // the chosen mic, a temp folder (never a meeting's), gone afterwards
    expect(helper.starts[0].opts).toEqual({ mic: 'usb-mic' })
    expect(helper.starts[0].dir.startsWith(join(tempRoot, 'goma-test-recording-'))).toBe(true)
    expect(existsSync(helper.starts[0].dir)).toBe(false)
    expect(readdirSync(tempRoot)).toEqual([])
    // live levels went out while it ran, and a zero at the end
    expect(levels.some((lv) => lv.me > 0.5)).toBe(true)
    expect(levels.at(-1)).toEqual({ me: 0, them: 0, silent: null })
    expect(test.running).toBe(false)
  })

  it('reports a track that never came in as missing, and the helper warnings', async () => {
    const helper = fakeHelper({ me: 0.1, warn: 'no-system-audio' })
    const test = createTestRecording({ busy: () => false, start: helper.start, tempRoot: root(), mic: () => null, level: () => {}, durationMs: 80 })
    const r = await test.run()
    expect(r.ok && r.tracks[1]).toMatchObject({ track: 'them', file: null })
    expect(r.ok && r.warnings).toEqual(['no-system-audio'])
    expect(helper.starts[0].opts).toBeUndefined()
  })

  it('refuses while a meeting is recording, without starting the recorder', async () => {
    const tempRoot = root(), helper = fakeHelper({ me: 0.1 })
    const test = createTestRecording({ busy: () => true, start: helper.start, tempRoot, mic: () => null, level: () => {}, durationMs: 50 })
    expect(await test.run()).toEqual({ ok: false, reason: 'busy' })
    expect(helper.starts).toHaveLength(0)
    expect(readdirSync(tempRoot)).toEqual([])
  })

  it('runs one test at a time', async () => {
    const helper = fakeHelper({ me: 0.1 })
    const test = createTestRecording({ busy: () => false, start: helper.start, tempRoot: root(), mic: () => null, level: () => {}, durationMs: 60 })
    const first = test.run()
    expect(test.running).toBe(true)
    expect(await test.run()).toEqual({ ok: false, reason: 'running' })
    expect((await first).ok).toBe(true)
  })

  it('a cancel (a meeting starting) stops it early and still removes the folder', async () => {
    const tempRoot = root(), helper = fakeHelper({ me: 0.1, them: 0.1 })
    const test = createTestRecording({ busy: () => false, start: helper.start, tempRoot, mic: () => null, level: () => {}, durationMs: 10_000 })
    const p = test.run()
    setTimeout(() => test.cancel(), 30)
    const began = Date.now()
    expect(await p).toEqual({ ok: false, reason: 'cancelled' })
    expect(Date.now() - began).toBeLessThan(2000)
    expect(readdirSync(tempRoot)).toEqual([])
  })

  it('a recorder that dies before hearing anything is a failure, folder removed', async () => {
    const tempRoot = root(), helper = fakeHelper({ crash: true })
    const test = createTestRecording({ busy: () => false, start: helper.start, tempRoot, mic: () => null, level: () => {}, durationMs: 5000 })
    expect(await test.run()).toEqual({ ok: false, reason: 'failed' })
    expect(readdirSync(tempRoot)).toEqual([])
  })

  it('clears folders a quit left behind, and leaves other temp files alone', async () => {
    const tempRoot = root()
    mkdirSync(join(tempRoot, 'goma-test-recording-old')); writeFileSync(join(tempRoot, 'goma-test-recording-old', 'me.ogg'), 'x')
    writeFileSync(join(tempRoot, 'unrelated.txt'), 'x')
    const test = createTestRecording({ busy: () => false, start: fakeHelper({ me: 0.1 }).start, tempRoot, mic: () => null, level: () => {}, durationMs: 30 })
    await test.run()
    expect(readdirSync(tempRoot)).toEqual(['unrelated.txt'])
  })
})
