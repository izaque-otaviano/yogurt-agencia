// Goma 0.5 — the "Fita da reunião" (docs/design/goma-v5.md): the pure part. A meeting is recorded time: its lines
// become coloured runs on a ribbon, one stable colour per voice, with a time ↔ pixel mapping the keyboard can walk.

/** A transcript line, as much of it as the tape needs */
export type TapeLine = { track: 'me' | 'them'; startMs: number; endMs: number; speaker?: string | null }
/** `--voz-eu` for the mic, `--voz-1..6` for the people on the call */
export type Voz = 'eu' | 1 | 2 | 3 | 4 | 5 | 6
export const VOICE_SLOTS = 6
export type TapeVoice = { key: string; voz: Voz; track: 'me' | 'them'; speaker: string | null; talkMs: number }
export type TapeRun = { key: string; track: 'me' | 'them'; startMs: number; endMs: number }
export type TapeMark = { ms: number; count: number; current: boolean }

/** One voice: the mic, or a named (or unnamed) speaker on the call's side */
export const voiceKey = (line: Pick<TapeLine, 'track' | 'speaker'>): string => line.track === 'me' ? 'me' : `them:${line.speaker?.trim() ?? ''}`
export const voiceColor = (voz: Voz | undefined): string => voz === undefined ? 'var(--fita-sem-voz)' : `var(--voz-${voz})`

/** FNV-1a, so a name asks for the same colour in every meeting */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}

/**
 * A colour for each voice, in order of first appearance. The name picks its slot (the same person keeps their colour
 * from one meeting to the next); two names wanting the same slot in one meeting are told apart: the later one takes
 * the next free slot. Past six voices the slots repeat, and the legend's names carry the difference.
 */
export function voiceSlots(keys: Iterable<string>): Map<string, Voz> {
  const slots = new Map<string, Voz>(), taken = new Set<number>()
  for (const key of keys) {
    if (slots.has(key)) continue
    if (key === 'me') { slots.set(key, 'eu'); continue }
    let slot = hash(key.toLocaleLowerCase()) % VOICE_SLOTS
    if (taken.size < VOICE_SLOTS) while (taken.has(slot)) slot = (slot + 1) % VOICE_SLOTS
    taken.add(slot)
    slots.set(key, (slot + 1) as Voz)
  }
  return slots
}

/** The meeting's voices in order of first appearance, with how long each one talked */
export function tapeVoices(lines: readonly TapeLine[]): TapeVoice[] {
  const slots = voiceSlots(lines.map(voiceKey)), voices = new Map<string, TapeVoice>()
  for (const line of lines) {
    const key = voiceKey(line)
    let voice = voices.get(key)
    if (!voice) voices.set(key, voice = { key, voz: slots.get(key)!, track: line.track, speaker: line.track === 'me' ? null : line.speaker?.trim() || null, talkMs: 0 })
    voice.talkMs += Math.max(0, line.endMs - line.startMs)
  }
  return [...voices.values()]
}

/** Pauses shorter than this join two lines of one voice into one run: three pixels of the ribbon, at least 1.5 s */
export const mergeGap = (durationMs: number, widthPx: number): number => Math.max(1500, widthPx > 0 ? (durationMs / widthPx) * 3 : 0)

/**
 * Lines merged into runs: lines of one voice in a row, closer than `gapMs`, are one shape. The mic and the call are
 * two lanes (they overlap when people talk over each other), so a run only ends when another voice takes its lane.
 */
export function tapeRuns(lines: readonly TapeLine[], gapMs: number): TapeRun[] {
  const runs: TapeRun[] = [], open: Partial<Record<'me' | 'them', TapeRun>> = {}
  for (const line of [...lines].sort((a, b) => a.startMs - b.startMs)) {
    const key = voiceKey(line), end = Math.max(line.endMs, line.startMs), last = open[line.track]
    if (last && last.key === key && line.startMs - last.endMs <= gapMs) { last.endMs = Math.max(last.endMs, end); continue }
    // a line that starts before the lane's last voice finished (a correction, a crossed word) never draws over it
    const startMs = last ? Math.max(line.startMs, Math.min(last.endMs, end)) : line.startMs
    const run = { key, track: line.track, startMs, endMs: Math.max(end, startMs) }
    runs.push(run); open[line.track] = run
  }
  return runs
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** Where a moment sits on a ribbon `widthPx` wide */
export const timeToX = (ms: number, durationMs: number, widthPx: number): number => durationMs > 0 ? clamp(ms / durationMs, 0, 1) * widthPx : 0
/** The moment under a pixel of the ribbon, in whole milliseconds */
export const xToTime = (x: number, durationMs: number, widthPx: number): number => widthPx > 0 ? Math.round(clamp(x / widthPx, 0, 1) * durationMs) : 0

export const STEP_MS = 5_000
export const BIG_STEP_MS = 30_000
/** The slider's keys: arrows move 5 s (30 s with Shift, or Page Up/Down), Home and End the ends. null: not a tape key */
export function stepTape(ms: number, key: string, shift: boolean, durationMs: number, rtl = false): number | null {
  const step = shift ? BIG_STEP_MS : STEP_MS, forward = rtl ? -1 : 1
  const to = key === 'ArrowRight' ? ms + step * forward : key === 'ArrowLeft' ? ms - step * forward
    : key === 'ArrowUp' ? ms + step : key === 'ArrowDown' ? ms - step
    : key === 'PageUp' ? ms + BIG_STEP_MS : key === 'PageDown' ? ms - BIG_STEP_MS
    : key === 'Home' ? 0 : key === 'End' ? durationMs : null
  return to === null ? null : clamp(to, 0, Math.max(0, durationMs))
}

/** The run being spoken at `ms`; a moment of silence takes the nearest run within `slackMs`. The call's lane wins a tie. */
export function runAt(runs: readonly TapeRun[], ms: number, slackMs = 0): TapeRun | undefined {
  let best: TapeRun | undefined, bestDistance = Infinity
  for (const run of runs) {
    const distance = ms < run.startMs ? run.startMs - ms : ms > run.endMs ? ms - run.endMs : 0
    if (distance > slackMs) continue
    if (distance < bestDistance || (distance === bestDistance && run.track === 'them' && best?.track === 'me')) { best = run; bestDistance = distance }
  }
  return best
}

/** A match's line start, from its row key ("them:754000") */
export const matchMs = (key: string): number | null => {
  const ms = Number(key.slice(key.lastIndexOf(':') + 1))
  return key.includes(':') && Number.isFinite(ms) ? ms : null
}

/**
 * Search matches as marks on the ribbon: matches that would land on the same few pixels are one mark (with a count),
 * and the mark that holds the current match says so.
 */
export function tapeMarks(matches: ReadonlyArray<{ key: string }>, current: number, durationMs: number, widthPx: number, minPx = 4): TapeMark[] {
  const marks: TapeMark[] = []
  const times = matches.map((match, index) => ({ ms: matchMs(match.key), index })).filter((x): x is { ms: number; index: number } => x.ms !== null).sort((a, b) => a.ms - b.ms)
  for (const { ms, index } of times) {
    const last = marks.at(-1)
    if (last && timeToX(ms, durationMs, widthPx) - timeToX(last.ms, durationMs, widthPx) < minPx) { last.count++; last.current ||= index === current }
    else marks.push({ ms, count: 1, current: index === current })
  }
  return marks
}

const HORIZONS_MIN = [2, 5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 360, 480]
/** While it records the ribbon is drawn to a round horizon ahead of "now", so the tape visibly grows into it */
export function liveHorizon(elapsedMs: number): number {
  const need = elapsedMs / 0.9
  for (const minutes of HORIZONS_MIN) if (minutes * 60_000 >= need) return minutes * 60_000
  return Math.ceil(need / 3_600_000) * 3_600_000
}

const TICKS_MIN = [1, 2, 5, 10, 15, 30, 60, 120]
/** Round moments to tick on the ribbon (never the ends), at most `most` of them */
export function tapeTicks(durationMs: number, most = 7): number[] {
  const step = (TICKS_MIN.find(minutes => durationMs / (minutes * 60_000) <= most + 1) ?? 240) * 60_000
  const ticks: number[] = []
  for (let ms = step; ms < durationMs - step * 0.2; ms += step) ticks.push(ms)
  return ticks
}

/** What the tape shows of the player and the transcript search, without re-rendering the note on every tick */
export type TapeState = { timeMs: number | null; playing: boolean; matches: ReadonlyArray<{ key: string }>; current: number }
export class TapeLink {
  private state: TapeState = { timeMs: null, playing: false, matches: [], current: -1 }
  private listeners = new Set<() => void>()
  get = (): TapeState => this.state
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  set(patch: Partial<TapeState>): void {
    const next = { ...this.state, ...patch }
    if (!next.matches.length && !this.state.matches.length) next.matches = this.state.matches
    if ((Object.keys(next) as Array<keyof TapeState>).every(key => next[key] === this.state[key])) return
    this.state = next
    for (const listener of this.listeners) listener()
  }
}
