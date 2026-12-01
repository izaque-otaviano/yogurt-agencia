// Goma: transcript lines found by a search (Ctrl+K, Ask's picker), each opening its note on the Transcript tab at
// that line and playing from its start.
import type { LibrarySource, SnippetPart } from './types'

export type TranscriptHit = {
  meetingId: string; title: string; startedAt: number
  /** where the line starts in the recording */
  startMs: number
  track: 'me' | 'them'; speaker: string | null
  /** the line around the match, the matched words marked */
  parts: SnippetPart[]
}

/** at most this many lines per search: a palette, not a report */
export const TRANSCRIPT_HIT_LIMIT = 8

/**
 * The words of a query as an FTS5 expression: every word must be in the line, the last one also as the start of
 * a word (so results come while typing). Quotes and operators are dropped, so nothing typed is read as syntax.
 * null when there is too little to search for.
 */
export function transcriptLineQuery(q: string): string | null {
  const words = q.normalize('NFKC').toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 8)
  if (!words.length || words.join('').length < 2) return null
  return words.map((w, i) => `"${w}"${i === words.length - 1 ? '*' : ''}`).join(' ')
}

/** Where choosing a hit goes: its note, the Transcript tab, that line, playing from its start. */
export function transcriptJump(hit: Pick<TranscriptHit, 'meetingId' | 'title' | 'startedAt' | 'startMs'>): { source: LibrarySource; play: true } {
  // the line is found by its start time alone (an exact segment start), never by the snippet's words
  return { source: { n: 0, meetingId: hit.meetingId, title: hit.title, startedAt: hit.startedAt, atMs: Math.max(0, Math.round(hit.startMs)) }, play: true }
}

