import { describe, expect, it } from 'vitest'
import { BIG_STEP_MS, STEP_MS, TapeLink, liveHorizon, matchMs, mergeGap, runAt, stepTape, tapeMarks, tapeRuns, tapeTicks, tapeVoices, timeToX, voiceKey, voiceSlots, xToTime, type TapeLine } from '../src/renderer/src/meetingTape'

const line = (track: 'me' | 'them', startMs: number, endMs: number, speaker: string | null = null): TapeLine => ({ track, startMs, endMs, speaker })

describe('voices', () => {
  it('keys the mic as one voice and each name on the call as its own', () => {
    expect(voiceKey(line('me', 0, 1))).toBe('me')
    expect(voiceKey(line('them', 0, 1, ' Marina '))).toBe('them:Marina')
    expect(voiceKey(line('them', 0, 1))).toBe('them:')
  })
  it('gives the mic the primary voice and every other voice one of six slots', () => {
    const slots = voiceSlots(['them:Marina', 'me', 'them:Carlos', 'them:Marina'])
    expect(slots.get('me')).toBe('eu')
    expect([1, 2, 3, 4, 5, 6]).toContain(slots.get('them:Marina'))
    expect(slots.size).toBe(3)
  })
  it('keeps a name on the same colour from one meeting to the next', () => {
    const alone = voiceSlots(['them:Marina Souza']).get('them:Marina Souza')
    expect(voiceSlots(['me', 'them:Marina Souza', 'me']).get('them:Marina Souza')).toBe(alone)
    expect(voiceSlots(['them:marina souza']).get('them:marina souza')).toBe(alone)
  })
  it('tells six voices apart in one meeting, whatever their names ask for', () => {
    for (const names of [['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Fábio'], ['a', 'b', 'c', 'd', 'e', 'f'], ['Marina Souza', 'Carlos Lima', 'Helena Duarte', 'Rafael Monteiro', 'x', 'y']]) {
      const slots = voiceSlots(names.map(name => `them:${name}`))
      expect(new Set(slots.values()).size).toBe(6)
    }
  })
  it('does not move the voices already shown when a new one joins', () => {
    const before = voiceSlots(['them:Ana', 'them:Bia'])
    const after = voiceSlots(['them:Ana', 'them:Bia', 'them:Caio', 'them:Davi'])
    expect(after.get('them:Ana')).toBe(before.get('them:Ana'))
    expect(after.get('them:Bia')).toBe(before.get('them:Bia'))
  })
  it('repeats slots past six voices instead of failing', () => {
    const slots = voiceSlots(Array.from({ length: 9 }, (_, i) => `them:pessoa ${i}`))
    expect(slots.size).toBe(9)
    for (const voz of slots.values()) expect([1, 2, 3, 4, 5, 6]).toContain(voz)
  })
  it('lists voices in order of first appearance with their talk time', () => {
    const voices = tapeVoices([line('them', 0, 4000, 'Marina'), line('me', 5000, 6000), line('them', 7000, 9000, 'Marina'), line('them', 9000, 9500)])
    expect(voices.map(v => [v.key, v.talkMs])).toEqual([['them:Marina', 6000], ['me', 1000], ['them:', 500]])
    expect(voices[1].voz).toBe('eu')
    expect(voices[2].speaker).toBeNull()
  })
})

describe('runs', () => {
  it('joins lines of one voice that are closer than the gap', () => {
    const runs = tapeRuns([line('them', 0, 4000, 'Marina'), line('them', 5000, 9000, 'Marina'), line('them', 20000, 22000, 'Marina')], 2000)
    expect(runs).toEqual([{ key: 'them:Marina', track: 'them', startMs: 0, endMs: 9000 }, { key: 'them:Marina', track: 'them', startMs: 20000, endMs: 22000 }])
  })
  it('ends a run when another voice takes the same lane, and keeps the mic on its own lane', () => {
    const runs = tapeRuns([line('them', 0, 3000, 'Marina'), line('me', 1000, 8000), line('them', 3500, 5000, 'Carlos'), line('me', 8500, 9000), line('them', 5500, 6000, 'Marina')], 2000)
    expect(runs.map(r => [r.key, r.startMs, r.endMs])).toEqual([['them:Marina', 0, 3000], ['me', 1000, 9000], ['them:Carlos', 3500, 5000], ['them:Marina', 5500, 6000]])
  })
  it('sorts lines first and never draws a voice over the one before it on its lane', () => {
    const runs = tapeRuns([line('them', 4000, 7000, 'Carlos'), line('them', 0, 5000, 'Marina')], 1000)
    expect(runs.map(r => [r.key, r.startMs, r.endMs])).toEqual([['them:Marina', 0, 5000], ['them:Carlos', 5000, 7000]])
  })
  it('turns a two hour meeting of 400 lines into far fewer shapes', () => {
    const names = ['Marina', 'Carlos', 'Helena', 'Rafael']
    let seed = 7, t = 0
    const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
    let who = 0
    const lines: TapeLine[] = Array.from({ length: 400 }, () => {
      if (rand() < 0.45) who = Math.floor(rand() * 5)
      const start = t, end = t + 4000 + rand() * 14000
      t = end + rand() * 2400
      return who === 4 ? line('me', start, end) : line('them', start, end, names[who])
    })
    const runs = tapeRuns(lines, mergeGap(7_200_000, 720))
    expect(runs.length).toBeLessThan(260)
    expect(runs.length).toBeGreaterThan(20)
    const talk = (list: Array<{ startMs: number; endMs: number }>) => list.reduce((sum, r) => sum + r.endMs - r.startMs, 0)
    // merged runs cover what was said, plus the short pauses they bridge
    expect(talk(runs)).toBeGreaterThanOrEqual(talk(lines) - 1)
    for (const lane of ['me', 'them'] as const) {
      const own = runs.filter(r => r.track === lane)
      for (let i = 1; i < own.length; i++) expect(own[i].startMs).toBeGreaterThanOrEqual(own[i - 1].endMs)
    }
  })
  it('merges by pixels: three pixels of the ribbon, never less than 1.5 s', () => {
    expect(mergeGap(7_200_000, 720)).toBe(30_000)
    expect(mergeGap(60_000, 720)).toBe(1500)
    expect(mergeGap(60_000, 0)).toBe(1500)
  })
  it('finds who is talking at a moment, with slack for a click beside a short run', () => {
    const runs = tapeRuns([line('them', 0, 3000, 'Marina'), line('me', 2000, 6000), line('them', 10000, 11000, 'Carlos')], 500)
    expect(runAt(runs, 1000)?.key).toBe('them:Marina')
    expect(runAt(runs, 2500)?.key).toBe('them:Marina')
    expect(runAt(runs, 5000)?.key).toBe('me')
    expect(runAt(runs, 8000)).toBeUndefined()
    expect(runAt(runs, 9200, 1000)?.key).toBe('them:Carlos')
  })
})

describe('time and pixels', () => {
  it('maps a moment to its pixel and back', () => {
    expect(timeToX(3_600_000, 7_200_000, 700)).toBe(350)
    expect(xToTime(350, 7_200_000, 700)).toBe(3_600_000)
    expect(xToTime(timeToX(754_000, 7_103_000, 713), 7_103_000, 713)).toBeCloseTo(754_000, -1)
  })
  it('clamps outside the ribbon and survives an empty one', () => {
    expect(timeToX(-5, 1000, 100)).toBe(0)
    expect(timeToX(5000, 1000, 100)).toBe(100)
    expect(xToTime(-20, 1000, 100)).toBe(0)
    expect(xToTime(900, 1000, 100)).toBe(1000)
    expect(timeToX(10, 0, 100)).toBe(0)
    expect(xToTime(10, 1000, 0)).toBe(0)
  })
})

describe('keyboard', () => {
  const total = 600_000
  it('moves 5 s with the arrows and 30 s with Shift', () => {
    expect(stepTape(60_000, 'ArrowRight', false, total)).toBe(60_000 + STEP_MS)
    expect(stepTape(60_000, 'ArrowLeft', false, total)).toBe(60_000 - STEP_MS)
    expect(stepTape(60_000, 'ArrowRight', true, total)).toBe(60_000 + BIG_STEP_MS)
    expect(stepTape(60_000, 'ArrowLeft', true, total)).toBe(30_000)
    expect(stepTape(60_000, 'ArrowUp', false, total)).toBe(65_000)
    expect(stepTape(60_000, 'PageDown', false, total)).toBe(30_000)
  })
  it('goes to the ends with Home and End and never past them', () => {
    expect(stepTape(60_000, 'Home', false, total)).toBe(0)
    expect(stepTape(60_000, 'End', false, total)).toBe(total)
    expect(stepTape(2000, 'ArrowLeft', false, total)).toBe(0)
    expect(stepTape(total - 1000, 'ArrowRight', true, total)).toBe(total)
  })
  it('mirrors the horizontal arrows in right-to-left and leaves other keys alone', () => {
    expect(stepTape(60_000, 'ArrowRight', false, total, true)).toBe(55_000)
    expect(stepTape(60_000, 'ArrowLeft', false, total, true)).toBe(65_000)
    expect(stepTape(60_000, 'Enter', false, total)).toBeNull()
    expect(stepTape(60_000, 'a', false, total)).toBeNull()
  })
})

describe('search marks', () => {
  it('reads the line start from a match key', () => {
    expect(matchMs('them:754000')).toBe(754_000)
    expect(matchMs('me:0')).toBe(0)
    expect(matchMs('nonsense')).toBeNull()
  })
  it('puts one mark per match and flags the current one', () => {
    const marks = tapeMarks([{ key: 'them:60000' }, { key: 'me:300000' }, { key: 'them:540000' }], 1, 600_000, 600)
    expect(marks).toEqual([{ ms: 60_000, count: 1, current: false }, { ms: 300_000, count: 1, current: true }, { ms: 540_000, count: 1, current: false }])
  })
  it('folds matches that land on the same pixels into one counted mark', () => {
    const marks = tapeMarks([{ key: 'them:60000' }, { key: 'them:60000' }, { key: 'me:61000' }, { key: 'them:400000' }], 2, 600_000, 600)
    expect(marks).toEqual([{ ms: 60_000, count: 3, current: true }, { ms: 400_000, count: 1, current: false }])
  })
  it('orders marks by time and skips keys it cannot read', () => {
    expect(tapeMarks([{ key: 'them:90000' }, { key: 'x' }, { key: 'me:10000' }], -1, 100_000, 500).map(m => m.ms)).toEqual([10_000, 90_000])
    expect(tapeMarks([], 0, 100_000, 500)).toEqual([])
  })
})

describe('the live ribbon', () => {
  it('draws to a round horizon ahead of now', () => {
    expect(liveHorizon(0)).toBe(120_000)
    expect(liveHorizon(100_000)).toBe(120_000)
    expect(liveHorizon(115_000)).toBe(300_000)
    expect(liveHorizon(50 * 60_000)).toBe(60 * 60_000)
    expect(liveHorizon(9 * 3_600_000)).toBe(10 * 3_600_000)
    for (const elapsed of [1, 59_000, 1_234_567, 7_000_000]) expect(liveHorizon(elapsed)).toBeGreaterThan(elapsed)
  })
  it('ticks round moments, a handful at most, never at the ends', () => {
    expect(tapeTicks(7_103_000)).toEqual([900_000, 1_800_000, 2_700_000, 3_600_000, 4_500_000, 5_400_000, 6_300_000])
    expect(tapeTicks(120_000)).toEqual([60_000])
    expect(tapeTicks(40_000)).toEqual([])
    for (const total of [5 * 60_000, 47 * 60_000, 3 * 3_600_000]) { const ticks = tapeTicks(total); expect(ticks.length).toBeLessThanOrEqual(8); expect(ticks.every(ms => ms > 0 && ms < total)).toBe(true) }
  })
})

describe('the link to the player and the search', () => {
  it('tells its listeners only when something changed', () => {
    const link = new TapeLink()
    let calls = 0
    const off = link.subscribe(() => calls++)
    link.set({ timeMs: 1000 }); link.set({ timeMs: 1000 }); link.set({ playing: true }); link.set({ matches: [], current: -1 })
    expect(calls).toBe(2)
    expect(link.get()).toMatchObject({ timeMs: 1000, playing: true })
    link.set({ matches: [{ key: 'me:1' }], current: 0 })
    expect(calls).toBe(3)
    off(); link.set({ timeMs: 5 })
    expect(calls).toBe(3)
  })
})
