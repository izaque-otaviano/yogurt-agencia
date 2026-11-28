import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Meeting, type Store } from '../src/main/store'
import { hookNotes } from '../src/main/notes'
import { createQueue } from '../src/main/notes/queue'
import type { Llm } from '../src/main/notes/enhance'
import type { NoteView } from '../src/shared/types'
import { NOTE_VERSIONS_MAX } from '../src/shared/noteVersions'

const dirs: string[] = []
const stores: Store[] = []
afterEach(() => {
  stores.splice(0).forEach((s) => s.close())
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }))
})
function fresh() {
  const d = mkdtempSync(join(tmpdir(), 'yogurt-versions-'))
  dirs.push(d)
  const store = openStore(join(d, 'yogurt.db'))
  stores.push(store)
  const m = store.createMeeting({ title: 'Sync', startedAt: 1, endedAt: 2, eventId: null, app: null, attendees: [], state: 'stopped' })
  return { store, m }
}

describe('summary versions in the store', () => {
  it('keeps the summary written over, newest first, and never the person\'s own notes', () => {
    const { store, m } = fresh()
    store.setNotes(m.id, { mine: 'my words', enhanced: 'first' })
    store.setNotes(m.id, { enhanced: 'second' }, 'rewritten')
    store.setNotes(m.id, { enhanced: 'third', edited: true }, 'replaced')
    store.setNotes(m.id, { mine: 'my words, more' }, 'rewritten')
    expect(store.noteVersions(m.id).map((v) => [v.enhanced, v.reason])).toEqual([['second', 'replaced'], ['first', 'rewritten']])
    expect(store.notes(m.id)).toEqual({ mine: 'my words, more', enhanced: 'third', edited: true })
  })

  it('skips empty summaries, the same text again, and writes without a reason', () => {
    const { store, m } = fresh()
    store.setNotes(m.id, { enhanced: '  ' })
    store.setNotes(m.id, { enhanced: 'A' }, 'rewritten')
    expect(store.noteVersions(m.id)).toEqual([])
    store.setNotes(m.id, { enhanced: 'A' }, 'rewritten')
    expect(store.noteVersions(m.id)).toEqual([])
    store.setNotes(m.id, { enhanced: 'B' }, 'rewritten')
    store.setNotes(m.id, { enhanced: 'A' })
    expect(store.noteVersions(m.id).map((v) => v.enhanced)).toEqual(['A'])
    // A is back on screen and written over again: the newest version is that same text, so it is kept once
    store.setNotes(m.id, { enhanced: 'C' }, 'rewritten')
    expect(store.noteVersions(m.id).map((v) => v.enhanced)).toEqual(['A'])
    store.setNotes(m.id, { enhanced: 'D' }, 'rewritten')
    expect(store.noteVersions(m.id).map((v) => v.enhanced)).toEqual(['C', 'A'])
  })

  it('keeps the summary as written only at the first edit, not on every keystroke', () => {
    const { store, m } = fresh()
    store.setNotes(m.id, { enhanced: 'generated', edited: false })
    store.setNotes(m.id, { enhanced: 'generated!', edited: true }, 'edited')
    store.setNotes(m.id, { enhanced: 'generated!!', edited: true }, 'edited')
    expect(store.noteVersions(m.id).map((v) => [v.enhanced, v.reason, v.edited])).toEqual([['generated', 'edited', false]])
  })

  it('keeps at most the cap per meeting, dropping the oldest', () => {
    const { store, m } = fresh()
    const other = store.createMeeting({ title: 'Other', startedAt: 3, endedAt: 4, eventId: null, app: null, attendees: [], state: 'stopped' })
    store.setNotes(other.id, { enhanced: 'x' }); store.setNotes(other.id, { enhanced: 'y' }, 'rewritten')
    store.setNotes(m.id, { enhanced: 'v0' })
    for (let i = 1; i <= NOTE_VERSIONS_MAX + 5; i++) store.setNotes(m.id, { enhanced: `v${i}` }, 'rewritten')
    const kept = store.noteVersions(m.id)
    expect(kept).toHaveLength(NOTE_VERSIONS_MAX)
    expect(kept[0].enhanced).toBe(`v${NOTE_VERSIONS_MAX + 4}`)
    expect(kept.at(-1)!.enhanced).toBe('v5')
    expect(store.noteVersions(other.id).map((v) => v.enhanced)).toEqual(['x'])
  })

  it('restores a version, keeping the current summary first, and only for its own meeting', () => {
    const { store, m } = fresh()
    const other = store.createMeeting({ title: 'Other', startedAt: 3, endedAt: 4, eventId: null, app: null, attendees: [], state: 'stopped' })
    store.setNotes(m.id, { mine: 'mine stays', enhanced: 'old' })
    store.setNotes(m.id, { enhanced: 'new' }, 'rewritten')
    const [old] = store.noteVersions(m.id)
    expect(store.restoreNoteVersion(other.id, old.id)).toBe(false)
    expect(store.restoreNoteVersion(m.id, 9999)).toBe(false)
    expect(store.restoreNoteVersion(m.id, old.id)).toBe(true)
    expect(store.notes(m.id)).toEqual({ mine: 'mine stays', enhanced: 'old', edited: true })
    expect(store.noteVersions(m.id).map((v) => [v.enhanced, v.reason])).toEqual([['new', 'restored'], ['old', 'rewritten']])
  })

  it('goes with the meeting when it is deleted for good', () => {
    const { store, m } = fresh()
    store.setNotes(m.id, { enhanced: 'a' }); store.setNotes(m.id, { enhanced: 'b' }, 'rewritten')
    store.trashMeeting(m.id)
    expect(store.noteVersions(m.id)).toHaveLength(1)
    store.deleteMeeting(m.id)
    expect(store.db.prepare('SELECT count(*) AS n FROM note_versions').get()).toEqual({ n: 0 })
  })
})

describe('summary versions through the notes', () => {
  function setup() {
    const { store, m } = fresh()
    store.addSegments([{ meetingId: m.id, track: 'them', startMs: 0, endMs: 1000, text: 'We ship Tuesday.', speaker: 'Priya' }])
    store.setNotes(m.id, { mine: '- ship tuesday' })
    let reply = '## Plan\n- First take'
    const llm: Llm = { contextSize: 32_000, count: async (xs) => xs.map((x) => x.length), chat: async (_p, onToken) => { onToken(reply); return reply } }
    const sent: NoteView[] = []
    const notes = hookNotes({
      store, queue: createQueue({ recording: () => false, smallMac: false }), model: { llm: async () => llm },
      transcribed: async () => {}, language: () => 'english', onStop: (_fn: (m: Meeting) => void) => {}, send: (v) => sent.push(v), changed: () => {},
    })
    return { store, m, notes, sent, say: (r: string) => { reply = r } }
  }

  it('Write again keeps the summary it replaces; the person\'s notes stay', async () => {
    const s = setup()
    await s.notes.writeAgain(s.m.id)
    expect(s.store.noteVersions(s.m.id)).toEqual([])
    const first = s.store.notes(s.m.id).enhanced!
    s.say('## Plan\n- Second take')
    await s.notes.writeAgain(s.m.id, 'shorter')
    expect(s.store.noteVersions(s.m.id).map((v) => [v.enhanced, v.reason])).toEqual([[first, 'rewritten']])
    expect(s.store.notes(s.m.id).mine).toBe('- ship tuesday')
  })

  it('an AI app replacing the summary keeps the old one; replacing my notes keeps nothing', () => {
    const s = setup()
    s.store.setNotes(s.m.id, { enhanced: 'written' })
    expect(s.notes.replace(s.m.id, 'mine', 'new mine')).toBe('saved')
    expect(s.store.noteVersions(s.m.id)).toEqual([])
    expect(s.notes.replace(s.m.id, 'enhanced', 'from app')).toBe('saved')
    expect(s.store.noteVersions(s.m.id).map((v) => [v.enhanced, v.reason])).toEqual([['written', 'replaced']])
  })

  it('restores through the notes, telling the open note what it replaced', () => {
    const s = setup()
    s.store.setNotes(s.m.id, { enhanced: 'one' }); s.store.setNotes(s.m.id, { enhanced: 'two' }, 'rewritten')
    const [v] = s.notes.versions(s.m.id)
    expect(s.notes.restoreVersion(s.m.id, v.id)).toBe('restored')
    expect(s.sent.at(-1)).toMatchObject({ enhanced: 'one', edited: true, rewrittenFrom: 'two' })
    expect(s.notes.restoreVersion(s.m.id, 12345)).toBe('missing')
    expect(s.notes.restoreVersion('nope', v.id)).toBe('missing')
  })

  it('refuses while an edit of the summary is not saved yet', () => {
    const s = setup()
    s.store.setNotes(s.m.id, { enhanced: 'one' }); s.store.setNotes(s.m.id, { enhanced: 'two' }, 'rewritten')
    const [v] = s.notes.versions(s.m.id)
    s.notes.setEnhanced(s.m.id, 'x'.repeat(2_000_001))
    expect(s.notes.restoreVersion(s.m.id, v.id)).toBe('busy')
  })
})
