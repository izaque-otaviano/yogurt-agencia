import { describe, expect, it } from 'vitest'
import { statsOf, verdictOf } from '../src/shared/audioCheck'

const tone = (seconds: number, amp: number) => Float32Array.from({ length: 16000 * seconds }, (_, i) => Math.sin(i / 8) * amp)
const measure = (samples: Float32Array, file: string | null = 'me.ogg') => { const s = statsOf(); for (let i = 0; i < samples.length; i += 4000) s.push(samples.subarray(i, i + 4000)); return s.done('me', file) }

describe('Goma audio check', () => {
  it('measures a normal voice level as fine', () => {
    const s = measure(tone(5, 0.3))
    expect(s.seconds).toBeCloseTo(5, 1); expect(s.activePct).toBe(100); expect(verdictOf(s)).toBe('ok')
  })
  it('calls a track with no sound silent, even with a long length', () => {
    const s = measure(new Float32Array(16000 * 30)); expect(s.activePct).toBe(0); expect(verdictOf(s)).toBe('silent')
  })
  it('tells a very quiet voice from a normal one', () => {
    expect(verdictOf(measure(tone(5, 0.01)))).toBe('quiet')
  })
  it('flags a distorted (clipped) track', () => {
    const loud = Float32Array.from({ length: 16000 * 3 }, (_, i) => (Math.sin(i / 8) > 0 ? 1 : -1))
    expect(verdictOf(measure(loud))).toBe('clipped')
  })
  it('reports a missing file and a track shorter than a second', () => {
    expect(verdictOf(measure(new Float32Array(0), null))).toBe('missing')
    expect(verdictOf(measure(tone(0.5, 0.3)))).toBe('empty')
  })
  it('counts the windows with sound, not the whole length', () => {
    const half = new Float32Array(16000 * 10); half.set(tone(5, 0.3), 0)
    const s = measure(half); expect(s.activePct).toBe(50); expect(verdictOf(s)).toBe('ok')
  })
})
