import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from '../src/main/store'
import { transcriptLineQuery } from '../src/shared/transcriptSearch'

describe('transcript search: nothing typed is read as query syntax', () => {
  const odd = ['"', '""" OR 1', 'a" OR "b', 'NEAR(a b)', 'text: x', 'a* b^ -c', '(((', "'; DROP TABLE segments; --", 'col:a AND NOT b', '\u0000\u0000ab', '%_\\', 'a'.repeat(200)]
  it('every query becomes quoted words only', () => {
    for (const q of odd) {
      const fts = transcriptLineQuery(q)
      if (fts !== null) expect(fts, q).toMatch(/^(?:"[\p{L}\p{N}]+" )*"[\p{L}\p{N}]+"\*$/u)
    }
    expect(transcriptLineQuery('a b c d e f g h i j k')!.split(' ')).toHaveLength(8)
  })
  it('odd queries never throw, and results are capped whatever limit is asked', () => {
    const store = openStore(join(mkdtempSync(join(tmpdir(), 'goma-search-')), 'goma.db'))
    const m = store.createMeeting({ title: 'Reunião', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'done' })
    store.addSegments(Array.from({ length: 120 }, (_, i) => ({ meetingId: m.id, track: 'them' as const, startMs: i * 1000, endMs: i * 1000 + 900, text: `aprovado or near drop ${i}`, speaker: null })))
    for (const q of odd) expect(() => store.transcriptLines(q, 8, "x' OR '1'='1"), q).not.toThrow()
    // words that are FTS operators are searched for as words
    expect(store.transcriptLines('"drop" OR NEAR(aprovado').length).toBeGreaterThan(0)
    expect(store.transcriptLines('aprovado', 1_000_000)).toHaveLength(50)
    expect(store.transcriptLines('aprovado', 8, "x' OR '1'='1")).toEqual([])
    expect(store.transcriptLines('aprovado')).toHaveLength(8)
  })
})
