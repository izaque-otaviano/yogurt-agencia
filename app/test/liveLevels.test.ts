import { describe, expect, it } from 'vitest'
import { createTrackMeter, levelOf, SOUND_LEVEL } from '../src/shared/liveLevels'

/** a 100 ms chunk of a steady tone at this RMS level in dBFS */
const tone = (db: number) => { const a = Math.pow(10, db / 20) * Math.SQRT2; return Float32Array.from({ length: 1600 }, (_, i) => a * Math.sin(i / 3)) }
const silence = () => new Float32Array(1600)

describe('levelOf', () => {
  it('maps RMS to 0..1 over -60..0 dBFS', () => {
    expect(levelOf(silence())).toBe(0)
    expect(levelOf(new Float32Array(0))).toBe(0)
    expect(levelOf(tone(-30))).toBeCloseTo(0.5, 1)
    expect(levelOf(tone(-6))).toBeCloseTo(0.9, 1)
    expect(levelOf(tone(-80))).toBe(0)
    expect(levelOf(Float32Array.from({ length: 10 }, () => 1))).toBe(1)
  })
  it('counts -50 dBFS as sound, like the audio check', () => {
    expect(levelOf(tone(-45))).toBeGreaterThan(SOUND_LEVEL)
    expect(levelOf(tone(-55))).toBeLessThan(SOUND_LEVEL)
  })
})

describe('track meter', () => {
  it('sends at most one packet every 150 ms, with the loudest chunk since the last one', () => {
    const m = createTrackMeter(0)
    m.push('me', tone(-30), 0)
    expect(m.sample(0)).toMatchObject({ me: expect.closeTo(0.5, 1), them: 0 })
    m.push('me', tone(-6), 50); m.push('me', tone(-40), 100)
    expect(m.sample(50)).toBeUndefined()
    expect(m.sample(100)).toBeUndefined()
    const p = m.sample(150)!
    expect(p.me).toBeCloseTo(0.9, 1)
    // the peak starts over after each packet
    expect(m.sample(300)!.me).toBe(0)
  })

  it('about 7 packets a second when chunks arrive every 100 ms per track', () => {
    const m = createTrackMeter(0)
    let sent = 0
    for (let t = 0; t < 10_000; t += 50) { m.push(t % 100 ? 'them' : 'me', tone(-20), t); if (m.sample(t)) sent++ }
    expect(sent).toBeGreaterThanOrEqual(45)
    expect(sent).toBeLessThanOrEqual(70)
  })

  it('warns about the call once it has been silent for over 20 s while the mic has sound', () => {
    const m = createTrackMeter(0)
    let last
    for (let t = 0; t <= 20_000; t += 100) { m.push('me', tone(-20), t); m.push('them', silence(), t); last = m.sample(t) ?? last }
    expect(last?.silent).toBeNull()
    for (let t = 20_100; t <= 21_000; t += 100) { m.push('me', tone(-20), t); m.push('them', silence(), t); last = m.sample(t) ?? last }
    expect(last?.silent).toBe('them')
    // sound from the call clears it at once
    m.push('them', tone(-20), 21_200)
    expect(m.sample(21_200)?.silent).toBeNull()
  })

  it('warns about the mic when only the call has sound', () => {
    const m = createTrackMeter(0)
    let last
    for (let t = 0; t <= 25_000; t += 100) { m.push('them', tone(-25), t); m.push('me', tone(-70), t); last = m.sample(t) ?? last }
    expect(last?.silent).toBe('me')
  })

  it('says nothing when both sides are quiet (nobody is talking yet)', () => {
    const m = createTrackMeter(0)
    let last
    for (let t = 0; t <= 40_000; t += 100) { m.push('me', silence(), t); m.push('them', silence(), t); last = m.sample(t) ?? last }
    expect(last?.silent).toBeNull()
  })

  it('never calls a muted mic silent, and gives it 20 s again once unmuted', () => {
    const m = createTrackMeter(0)
    m.setMicOff(true, 0)
    let last
    for (let t = 0; t <= 30_000; t += 100) { m.push('them', tone(-20), t); last = m.sample(t) ?? last }
    expect(last).toMatchObject({ me: 0, silent: null })
    m.setMicOff(false, 30_000)
    for (let t = 30_100; t <= 45_000; t += 100) { m.push('them', tone(-20), t); m.push('me', silence(), t); last = m.sample(t) ?? last }
    expect(last?.silent).toBeNull()
    for (let t = 45_100; t <= 51_000; t += 100) { m.push('them', tone(-20), t); m.push('me', silence(), t); last = m.sample(t) ?? last }
    expect(last?.silent).toBe('me')
  })

  it('restarts the silence clocks after a pause', () => {
    const m = createTrackMeter(0)
    for (let t = 0; t <= 15_000; t += 100) { m.push('me', tone(-20), t); m.push('them', silence(), t); m.sample(t) }
    m.restart(60_000)
    m.push('me', tone(-20), 60_100); m.push('them', silence(), 60_100)
    expect(m.sample(60_100)?.silent).toBeNull()
  })
})
