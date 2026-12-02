// A saved recording transcribed by a cloud provider, after the meeting: each track is cut into pieces under the
// provider's upload limit (at a quiet moment near each cut), sent one by one, and its timed lines saved as each piece
// comes back. So a dropped connection or a quota stops it at a piece boundary with every earlier line kept, and the
// next try (Transcribe) starts after the last saved line (fromMs, from the saved transcript), with nothing re-recorded.
import type { Segment } from '../store'
import { tokenOverlap } from '../asr/echo'
import { isSilenceGuess, isSubtitleCredit } from '../asr/hallucination'
import { AiError, encodeWav, transcribe, type ProviderEndpoint } from './openaiCompat'
import { xaiTranscribe, estimateAudio } from './xai'
import type { XaiBudget } from './budget'

type Track = 'me' | 'them'
const RATE = 16000
/** at most ten minutes a piece, and always under the upload limit (16-bit mono WAV: 2 bytes a sample) */
export const pieceSamples = (maxUploadBytes: number, minutes = 10) => Math.min(minutes * 60 * RATE, Math.floor((maxUploadBytes - 44) / 2))
/** a cut moves back to the quietest 50 ms in the last 3 s of a piece, so a word isn't split in two */
const SEARCH = 3 * RATE, WINDOW = RATE / 20

export function quietCut(buf: Int16Array, end: number): number {
  let best = end, bestEnergy = Infinity
  for (let at = Math.max(WINDOW, end - SEARCH); at + WINDOW <= end; at += WINDOW / 2) {
    let e = 0
    for (let i = at; i < at + WINDOW; i++) e += buf[i] * buf[i]
    if (e < bestEnergy) { bestEnergy = e; best = at + WINDOW / 2 }
  }
  return best
}

/** Float32 PCM (16 kHz) in, pieces of Int16 out with where each starts in the recording, skipping what's before fromMs */
export async function* pieces(audio: AsyncIterable<Float32Array>, max: number, fromMs = 0): AsyncGenerator<{ startMs: number; samples: Int16Array }> {
  const skip = Math.round(fromMs * RATE / 1000)
  let seen = 0, buf = new Int16Array(max), used = 0, startSample = skip
  for await (const chunk of audio) {
    let from = 0
    if (seen + chunk.length <= skip) { seen += chunk.length; continue }
    if (seen < skip) from = skip - seen
    seen += chunk.length
    for (let i = from; i < chunk.length; i++) {
      const v = Math.max(-1, Math.min(1, chunk[i]))
      buf[used++] = v < 0 ? v * 0x8000 : v * 0x7fff
      if (used === max) {
        const cut = quietCut(buf, used)
        yield { startMs: Math.round(startSample * 1000 / RATE), samples: buf.slice(0, cut) }
        const overlap = Math.min(RATE / 2, cut, max - (used - cut) - 1)
        const rest = buf.slice(cut - overlap, used)
        buf = new Int16Array(max); buf.set(rest); used = rest.length; startSample += cut - overlap
      }
    }
  }
  if (used > RATE / 4) yield { startMs: Math.round(startSample * 1000 / RATE), samples: buf.slice(0, used) }
}

type Line = Omit<Segment, 'id'>

/** whisper's stock lines in Portuguese over silence; people do say them, so only dropped where the provider doubts it heard speech */
const PT_GUESSES = new Set(['obrigado', 'obrigada', 'obrigado pela atenção', 'tchau', 'legendas pela comunidade amara org', 'inscreva se no canal', 'e aí'])
const ptGuess = (text: string) => PT_GUESSES.has(text.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim())

/** Lines worth keeping: not one of whisper's guesses on silence or subtitle credits, not mostly no-speech */
const real = (text: string, noSpeech?: number) => !!text.trim() && !isSilenceGuess(text) && !isSubtitleCredit(text)
  && !(noSpeech !== undefined && (noSpeech > 0.85 || (noSpeech > 0.4 && ptGuess(text))))

/** The mic hearing the other side through the speakers: the same words at the same time as a line of theirs */
export function echoOf(line: { startMs: number; endMs: number; text: string }, theirs: Array<{ startMs: number; endMs: number; text: string }>): boolean {
  return theirs.some(t => t.startMs < line.endMs + 1500 && line.startMs < t.endMs + 1500 && tokenOverlap(line.text, t.text) >= 0.6)
}

export type CloudTranscribeDeps = {
  provider: { endpoint: ProviderEndpoint; key: string; model: string; maxUploadBytes: number; providerId?: string; pieceMinutes?: number }
  /** saves lines as each piece comes back (the store, or the re-transcription draft) */
  save: (lines: Line[]) => void
  /** the other side's lines already saved, for the echo check on the mic track */
  saved: () => Array<{ track: Track; startMs: number; endMs: number; text: string; hidden?: boolean }>
  language?: string | null
  prompt?: string
  signal?: AbortSignal
  progress?: (ms: number) => void
  fetcher?: typeof fetch
  budget?: XaiBudget
}

/** true: every piece of every track came back. Throws AiError when the provider stops it (lines so far are saved) */
export async function cloudTranscribe(id: string, tracks: Partial<Record<Track, AsyncIterable<Float32Array>>>, fromMs: Partial<Record<Track, number>>, d: CloudTranscribeDeps): Promise<boolean> {
  const max = pieceSamples(d.provider.maxUploadBytes, d.provider.pieceMinutes)
  let done = 0
  // the other side first, so the mic's echo of it can be told apart
  for (const track of (['them', 'me'] as const).filter(t => tracks[t])) {
    for await (const piece of pieces(tracks[track]!, max, fromMs[track] ?? 0)) {
      if (d.signal?.aborted) return false
      const audio = { bytes: encodeWav(piece.samples, RATE), name: `${track}-${piece.startMs}.wav`, mime: 'audio/wav' }
      const xai = d.provider.providerId === 'xai'
      const reservation = xai ? d.budget?.reserve('transcription', estimateAudio(piece.samples.length / RATE)) : undefined
      let got: Awaited<ReturnType<typeof transcribe>> & { costUsd?: number | null; durationSeconds?: number }
      try {
        got = xai ? await xaiTranscribe(d.provider.endpoint, d.provider.key, d.provider.model, audio,
          { fetcher: d.fetcher, language: d.language, prompt: d.prompt, signal: d.signal })
          : await transcribe(d.provider.endpoint, d.provider.key, d.provider.model, audio,
            { fetcher: d.fetcher, language: d.language, prompt: d.prompt, signal: d.signal })
        if (reservation) d.budget?.settle(reservation, got.costUsd ?? (got.durationSeconds || piece.samples.length / RATE) / 3600 * 0.10)
      } catch (e) { if (reservation) d.budget?.release(reservation); throw e }
      const theirs = track === 'me' ? d.saved().filter(l => l.track === 'them' && !l.hidden) : []
      const pieceEnd = piece.startMs + Math.round(piece.samples.length * 1000 / RATE)
      const lastSavedEnd = Math.max(fromMs[track] ?? 0, ...d.saved().filter(l => l.track === track).map(l => l.endMs))
      const lines: Line[] = (got.segments.length ? got.segments : got.text ? [{ startMs: 0, endMs: pieceEnd - piece.startMs, text: got.text }] : [])
        .filter(s => real(s.text, 'noSpeech' in s ? s.noSpeech : undefined) && piece.startMs + s.endMs > lastSavedEnd)
        .map(s => {
          const startMs = piece.startMs + s.startMs, endMs = Math.min(pieceEnd, piece.startMs + Math.max(s.endMs, s.startMs + 1))
          const echo = track === 'me' && echoOf({ startMs, endMs, text: s.text }, theirs)
          return { meetingId: id, track, startMs, endMs, text: s.text, speaker: track === 'me' ? 'me' : ('speaker' in s ? s.speaker ?? null : null), ...(echo ? { hidden: true, echoConfident: true } : {}) }
        })
      // even a piece with nothing said is a step: an empty line list just moves on
      if (lines.length) d.save(lines)
      done += piece.samples.length
      d.progress?.(Math.round(done * 1000 / RATE))
    }
  }
  return true
}

export { AiError }
