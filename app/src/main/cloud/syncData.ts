// What sync between computers reads and writes in the meetings database: one bundle per meeting (its row, notes,
// summary versions, transcript lines, folders it is in, audio it has in the Drive folder) and one per folder (its row
// and its project tasks). Plain data only: no API keys, settings, tokens, chats, screenshots or local job state.
//
// Changes are found by triggers (sync_dirty, like the iPhone's change log) and confirmed by a hash of the bundle, so a
// change that doesn't change the bundle (opening a note, say) and a bundle just brought in from Drive are never sent back.
import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { NOTE_VERSIONS_MAX } from '../../shared/noteVersions'

type Row = Record<string, unknown>
export type Kind = 'm' | 'f'

/** Columns only this computer means anything by: its jobs, its suggestions, when it last opened a note */
const LOCAL_MEETING_COLUMNS = new Set(['last_opened_at', 'prepared_event_end', 'transcription_state', 'transcription_was_pending',
  'transcription_again', 'transcription_pending', 'suggested_folder_id', 'suggestion_state', 'suggestion_confidence', 'suggestion_attempt'])

export type AudioRef = { track: 'me' | 'them'; ext: 'ogg' | 'm4a'; name: string; size: number; sha256: string }
export type MeetingData = {
  meeting: Row
  notes: { mine: string; enhanced: string | null; edited: number; written_with: string | null } | null
  versions: Array<{ enhanced: string; created_at: number; reason: string; edited: number }>
  segments: Array<{ track: string; start_ms: number; end_ms: number; text: string; speaker: string | null; hidden: number; echo_confident: number }>
  folders: Array<{ folder_id: string; added_at: number }>
  audio: AudioRef[]
}
export type FolderData = { folder: Row; tasks: Row[] }
export type Data = MeetingData | FolderData

/** Same text for the same data on every computer: keys sorted (column order differs with each database's history) */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter(k => (v as Row)[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonical((v as Row)[k])}`).join(',')}}`
  return JSON.stringify(v ?? null)
}
export const hashOf = (data: Data | null): string => (data ? createHash('sha256').update(canonical(data)).digest('hex') : 'deleted')

const now = `CAST(unixepoch('subsec') * 1000 AS INTEGER)`
/** what each table's changes mark: [table, kind, id column] */
const SOURCES: Array<[string, Kind, string]> = [
  ['meetings', 'm', 'id'], ['notes', 'm', 'meeting_id'], ['segments', 'm', 'meeting_id'], ['note_versions', 'm', 'meeting_id'],
  ['folder_meetings', 'm', 'meeting_id'], ['folders', 'f', 'id'], ['project_tasks', 'f', 'folder_id'],
]

/** The sync tables and the triggers that mark what changed (made on every launch, so changes are noted with sync off too) */
export function syncTables(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS sync_dirty (kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, id));
    CREATE TABLE IF NOT EXISTS sync_items (kind TEXT NOT NULL, id TEXT NOT NULL, base_hash TEXT NOT NULL, remote_at INTEGER NOT NULL,
      file_id TEXT, remote_mtime TEXT, PRIMARY KEY (kind, id));
    CREATE TABLE IF NOT EXISTS sync_audio (meeting_id TEXT NOT NULL, track TEXT NOT NULL, ext TEXT NOT NULL, name TEXT NOT NULL,
      size INTEGER NOT NULL, sha256 TEXT NOT NULL, local_mtime INTEGER, local_size INTEGER, PRIMARY KEY (meeting_id, track));
    CREATE TABLE IF NOT EXISTS sync_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`)
  // delete then insert, not OR REPLACE: an outer INSERT OR IGNORE would otherwise turn the trigger's write into an ignore
  const mark = (kind: Kind, id: string) => `DELETE FROM sync_dirty WHERE kind = '${kind}' AND id = ${id}; INSERT INTO sync_dirty (kind, id, at) VALUES ('${kind}', ${id}, ${now});`
  // made again on every launch: the meetings trigger names the columns that sync (opening a note marks nothing), and a
  // column a later version adds is in it from then on
  for (const [table, kind, col] of SOURCES) {
    const synced = table === 'meetings' ? ` OF ${columns(db, 'meetings').filter(c => !LOCAL_MEETING_COLUMNS.has(c)).join(', ')}` : ''
    db.exec(`DROP TRIGGER IF EXISTS sync_${table}_ai; DROP TRIGGER IF EXISTS sync_${table}_ad; DROP TRIGGER IF EXISTS sync_${table}_au;
      CREATE TRIGGER sync_${table}_ai AFTER INSERT ON ${table} BEGIN ${mark(kind, `new.${col}`)} END;
      CREATE TRIGGER sync_${table}_ad AFTER DELETE ON ${table} BEGIN ${mark(kind, `old.${col}`)} END;
      CREATE TRIGGER sync_${table}_au AFTER UPDATE${synced} ON ${table} BEGIN ${mark(kind, `new.${col}`)} END;`)
  }
}

const columns = (db: DatabaseSync, table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).map(r => String(r.name))

export function exportMeeting(db: DatabaseSync, id: string): MeetingData | null {
  const row = db.prepare('SELECT * FROM meetings WHERE id = ?').get(id) as Row | undefined
  if (!row) return null
  const meeting: Row = {}
  for (const [k, v] of Object.entries(row)) if (!LOCAL_MEETING_COLUMNS.has(k)) meeting[k] = v
  const n = db.prepare('SELECT mine, enhanced, edited, written_with FROM notes WHERE meeting_id = ?').get(id) as Row | undefined
  return {
    meeting,
    notes: n ? { mine: String(n.mine), enhanced: n.enhanced == null ? null : String(n.enhanced), edited: Number(n.edited), written_with: n.written_with == null ? null : String(n.written_with) } : null,
    versions: (db.prepare('SELECT enhanced, created_at, reason, edited FROM note_versions WHERE meeting_id = ? ORDER BY id').all(id) as Row[])
      .map(r => ({ enhanced: String(r.enhanced), created_at: Number(r.created_at), reason: String(r.reason), edited: Number(r.edited) })),
    segments: (db.prepare('SELECT track, start_ms, end_ms, text, speaker, hidden, echo_confident FROM segments WHERE meeting_id = ? ORDER BY start_ms, id').all(id) as Row[])
      .map(r => ({ track: String(r.track), start_ms: Number(r.start_ms), end_ms: Number(r.end_ms), text: String(r.text), speaker: r.speaker == null ? null : String(r.speaker), hidden: Number(r.hidden), echo_confident: Number(r.echo_confident) })),
    folders: (db.prepare('SELECT folder_id, added_at FROM folder_meetings WHERE meeting_id = ? ORDER BY folder_id').all(id) as Row[])
      .map(r => ({ folder_id: String(r.folder_id), added_at: Number(r.added_at) })),
    audio: (db.prepare('SELECT track, ext, name, size, sha256 FROM sync_audio WHERE meeting_id = ? ORDER BY track').all(id) as Row[])
      .map(r => ({ track: r.track as AudioRef['track'], ext: r.ext as AudioRef['ext'], name: String(r.name), size: Number(r.size), sha256: String(r.sha256) })),
  }
}

export function exportFolder(db: DatabaseSync, id: string): FolderData | null {
  const folder = db.prepare('SELECT * FROM folders WHERE id = ?').get(id) as Row | undefined
  if (!folder) return null
  // a task's screenshot stays on the computer that took it
  const tasks = (db.prepare('SELECT * FROM project_tasks WHERE folder_id = ? ORDER BY id').all(id) as Row[]).map(({ snapshot_id: _s, ...t }) => t)
  return { folder: { ...folder }, tasks }
}

export const exportItem = (db: DatabaseSync, kind: Kind, id: string): Data | null => (kind === 'm' ? exportMeeting(db, id) : exportFolder(db, id))

/** INSERT … ON CONFLICT DO UPDATE with only the columns this database has (an older or newer computer may differ) */
function upsert(db: DatabaseSync, table: string, key: string[], row: Row) {
  const have = new Set(columns(db, table))
  const cols = Object.keys(row).filter(c => have.has(c))
  const set = cols.filter(c => !key.includes(c)).map(c => `${c} = excluded.${c}`).join(', ')
  db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT(${key.join(', ')}) ${set ? `DO UPDATE SET ${set}` : 'DO NOTHING'}`)
    .run(...cols.map(c => row[c] as null))
}

/** In a transaction of its own unless one is open */
function atomically<T>(db: DatabaseSync, write: () => T): T {
  db.exec('SAVEPOINT sync_apply')
  try { const r = write(); db.exec('RELEASE sync_apply'); return r } catch (e) { db.exec('ROLLBACK TO sync_apply; RELEASE sync_apply'); throw e }
}

/** Another computer's meeting in place of this one's. Summary versions are merged, never dropped */
export function importMeeting(db: DatabaseSync, d: MeetingData) {
  const id = String(d.meeting.id)
  atomically(db, () => {
    // a meeting stopped there but not yet written up: here it is finished, so this computer doesn't write its notes too
    const meeting = { ...d.meeting, state: d.meeting.state === 'stopped' || d.meeting.state === 'recording' ? 'done' : d.meeting.state }
    upsert(db, 'meetings', ['id'], meeting)
    if (d.notes) upsert(db, 'notes', ['meeting_id'], { meeting_id: id, ...d.notes })
    else db.prepare('DELETE FROM notes WHERE meeting_id = ?').run(id)
    // the transcript as there; a hidden line goes out of search the way addSegments does it
    db.prepare('DELETE FROM segments WHERE meeting_id = ?').run(id)
    const ins = db.prepare('INSERT INTO segments (meeting_id, track, start_ms, end_ms, text, speaker, hidden, echo_confident) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    for (const s of d.segments) {
      const r = ins.run(id, s.track, s.start_ms, s.end_ms, s.text, s.speaker, s.hidden, s.echo_confident)
      if (s.hidden) db.prepare("INSERT INTO segments_fts(segments_fts, rowid, text) VALUES ('delete', ?, ?)").run(r.lastInsertRowid, s.text)
    }
    const known = db.prepare('SELECT 1 FROM folders WHERE id = ?')
    db.prepare('DELETE FROM folder_meetings WHERE meeting_id = ?').run(id)
    for (const f of d.folders) if (known.get(f.folder_id)) db.prepare('INSERT OR IGNORE INTO folder_meetings (folder_id, meeting_id, added_at) VALUES (?, ?, ?)').run(f.folder_id, id, f.added_at)
    mergeVersions(db, id, d.versions)
    for (const a of d.audio) {
      const had = db.prepare('SELECT sha256 FROM sync_audio WHERE meeting_id = ? AND track = ?').get(id, a.track) as Row | undefined
      if (had?.sha256 === a.sha256) continue
      // a recording there: fetched later (sync.ts), never over a file this computer has
      db.prepare(`INSERT INTO sync_audio (meeting_id, track, ext, name, size, sha256, local_mtime, local_size) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)
        ON CONFLICT(meeting_id, track) DO UPDATE SET ext = excluded.ext, name = excluded.name, size = excluded.size, sha256 = excluded.sha256, local_mtime = NULL, local_size = NULL`)
        .run(id, a.track, a.ext, a.name, a.size, a.sha256)
    }
  })
}

/** Both computers' earlier summaries, each once, oldest first, at most NOTE_VERSIONS_MAX */
export function mergeVersions(db: DatabaseSync, id: string, theirs: MeetingData['versions']) {
  const ours = (db.prepare('SELECT enhanced, created_at, reason, edited FROM note_versions WHERE meeting_id = ? ORDER BY id').all(id) as Row[])
    .map(r => ({ enhanced: String(r.enhanced), created_at: Number(r.created_at), reason: String(r.reason), edited: Number(r.edited) }))
  const seen = new Set<string>(), all: typeof ours = []
  for (const v of [...ours, ...theirs].sort((a, b) => a.created_at - b.created_at)) {
    const k = `${v.created_at}\0${v.enhanced}`
    if (!seen.has(k)) { seen.add(k); all.push(v) }
  }
  const keep = all.slice(-NOTE_VERSIONS_MAX)
  if (canonical(keep) === canonical(ours)) return
  db.prepare('DELETE FROM note_versions WHERE meeting_id = ?').run(id)
  const ins = db.prepare('INSERT INTO note_versions (meeting_id, enhanced, created_at, reason, edited) VALUES (?, ?, ?, ?, ?)')
  for (const v of keep) ins.run(id, v.enhanced, v.created_at, v.reason, v.edited)
}

/**
 * What lost a conflict, kept as an earlier summary so nothing is lost: the losing summary, and the losing own notes
 * (under a heading) when they differ from the winner's.
 */
export function keepLoser(db: DatabaseSync, id: string, loser: MeetingData | null, winner: MeetingData | null, at: number): boolean {
  if (!loser?.notes || !db.prepare('SELECT 1 FROM meetings WHERE id = ?').get(id)) return false
  const kept: MeetingData['versions'] = []
  const enhanced = loser.notes.enhanced?.trim() ? loser.notes.enhanced : null
  if (enhanced && enhanced !== winner?.notes?.enhanced) kept.push({ enhanced, created_at: at, reason: 'replaced', edited: loser.notes.edited })
  const mine = loser.notes.mine.trim()
  if (mine && mine !== winner?.notes?.mine.trim()) kept.push({ enhanced: `${CONFLICT_MINE_HEADING}\n\n${loser.notes.mine}`, created_at: at + kept.length, reason: 'replaced', edited: 1 })
  if (kept.length) mergeVersions(db, id, kept)
  return kept.length > 0
}
/** Heading of the own notes kept from the computer that lost a conflict (in the summary's versions) */
export const CONFLICT_MINE_HEADING = '## Minhas notas (versão de outro computador)'

export function importFolder(db: DatabaseSync, d: FolderData) {
  const id = String(d.folder.id)
  atomically(db, () => {
    upsert(db, 'folders', ['id'], d.folder)
    const ids = new Set(d.tasks.map(t => String(t.id)))
    for (const r of db.prepare('SELECT id FROM project_tasks WHERE folder_id = ?').all(id) as Row[]) if (!ids.has(String(r.id))) db.prepare('DELETE FROM project_tasks WHERE id = ?').run(String(r.id))
    for (const t of d.tasks) upsert(db, 'project_tasks', ['id'], { ...t, folder_id: id })
  })
}

/** A deletion from another computer: a meeting goes to the Trash (never deleted for good from afar); a folder goes */
export function applyTombstone(db: DatabaseSync, kind: Kind, id: string, at: number) {
  if (kind === 'm') db.prepare("UPDATE meetings SET trashed_at = ? WHERE id = ? AND trashed_at IS NULL AND state != 'recording'").run(at, id)
  else db.prepare('DELETE FROM folders WHERE id = ?').run(id)
}

export const importItem = (db: DatabaseSync, kind: Kind, data: Data) => (kind === 'm' ? importMeeting(db, data as MeetingData) : importFolder(db, data as FolderData))
