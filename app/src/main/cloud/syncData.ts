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

// ---- what comes from the Drive folder is checked before it touches the database. The files are sealed, so only a
// computer that holds the account's key can write one; a broken or hostile one (another computer of the account gone
// wrong, an older or newer version) must still never reach another meeting's rows, a path, or more memory than a
// meeting can need. Anything that doesn't fit is refused whole (the pass goes on with the other files).

/** meeting, folder and task ids are UUIDs (randomUUID, or the phone's): nothing else is ever a file name or a row */
export const SYNC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const AUDIO_TRACKS = ['me', 'them'] as const
export const AUDIO_EXTS = ['ogg', 'm4a'] as const
/** a recording's file in the Drive folder: only ever this name, made here from checked parts */
export const audioName = (id: string, track: string, ext: string) => `gs1-a-${id}-${track}.${ext}`
/** the biggest recording that syncs */
export const AUDIO_MAX = 200 * 1024 * 1024
export const LIMITS = { text: 2_000_000, field: 100_000, line: 20_000, segments: 200_000, folders: 500, tasks: 5_000, columns: 80 }
const MEETING_STATES = new Set(['prepared', 'recording', 'stopped', 'done'])
const TASK_STATUSES = new Set(['open', 'doing', 'waiting', 'done'])
const SHA256 = /^[0-9a-f]{64}$/
const COLUMN = /^[a-z][a-z0-9_]{0,63}$/

const isObj = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const int = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v)
/** a time or a length: a finite number (older lines can carry fractions of a millisecond) */
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER
const flag = (v: unknown): number => (v === 1 || v === true ? 1 : 0)
const jsonArray = (v: unknown) => { try { return typeof v === 'string' && Array.isArray(JSON.parse(v)) } catch { return false } }

/** a database row from a bundle: plain columns with text, number or null in them; null when it is anything else */
function cleanRow(v: unknown, drop: ReadonlySet<string>): Row | null {
  if (!isObj(v)) return null
  const keys = Object.keys(v)
  if (keys.length > LIMITS.columns) return null
  const out: Row = {}
  for (const k of keys) {
    const x = v[k]
    if (!COLUMN.test(k) || drop.has(k)) continue
    if (x !== null && !str(x, LIMITS.field) && !(typeof x === 'number' && Number.isFinite(x))) return null
    out[k] = x
  }
  return out
}

/** Another computer's meeting as this one may take it, under the id its file is named for; null when it doesn't fit */
export function cleanMeeting(id: string, v: unknown): MeetingData | null {
  if (!SYNC_ID.test(id) || !isObj(v)) return null
  const meeting = cleanRow(v.meeting, LOCAL_MEETING_COLUMNS)
  if (!meeting || !str(meeting.title, 2_000) || !num(meeting.started_at) || !MEETING_STATES.has(meeting.state as string)) return null
  if (meeting.trashed_at != null && !num(meeting.trashed_at)) return null
  // the app reads these as lists: text that isn't one would break every screen that shows the meeting
  if (!jsonArray(meeting.attendees ?? '[]')) return null
  for (const c of ['dismissed_attendees', 'speaker_order']) if (meeting[c] != null && !jsonArray(meeting[c])) return null
  // the row is this file's meeting, whatever the bundle says inside
  meeting.id = id
  let notes: MeetingData['notes'] = null
  if (v.notes != null) {
    const n = v.notes
    if (!isObj(n) || !str(n.mine, LIMITS.text) || !(n.enhanced == null || str(n.enhanced, LIMITS.text)) || !(n.written_with == null || str(n.written_with, 200))) return null
    notes = { mine: n.mine, enhanced: n.enhanced ?? null, edited: flag(n.edited), written_with: n.written_with ?? null }
  }
  if (!Array.isArray(v.versions) || !Array.isArray(v.segments) || !Array.isArray(v.folders) || !Array.isArray(v.audio)) return null
  if (v.segments.length > LIMITS.segments || v.folders.length > LIMITS.folders || v.versions.length > NOTE_VERSIONS_MAX * 10) return null
  const versions: MeetingData['versions'] = []
  for (const x of v.versions as unknown[]) {
    if (!isObj(x) || !str(x.enhanced, LIMITS.text) || !num(x.created_at) || !str(x.reason, 40)) return null
    versions.push({ enhanced: x.enhanced, created_at: x.created_at, reason: x.reason, edited: flag(x.edited) })
  }
  const segments: MeetingData['segments'] = []
  for (const x of v.segments as unknown[]) {
    if (!isObj(x) || !(AUDIO_TRACKS as readonly unknown[]).includes(x.track) || !num(x.start_ms) || !num(x.end_ms) || x.start_ms < 0 || x.end_ms < 0
      || !str(x.text, LIMITS.line) || !(x.speaker == null || str(x.speaker, 500))) return null
    segments.push({ track: x.track as string, start_ms: x.start_ms, end_ms: x.end_ms, text: x.text, speaker: x.speaker ?? null, hidden: flag(x.hidden), echo_confident: flag(x.echo_confident) })
  }
  const folders: MeetingData['folders'] = []
  for (const x of v.folders as unknown[]) {
    if (!isObj(x) || !str(x.folder_id, 64) || !SYNC_ID.test(x.folder_id) || !num(x.added_at)) return null
    folders.push({ folder_id: x.folder_id, added_at: x.added_at })
  }
  // recordings: one per track, compressed formats only, the size that syncs; the file's name is made here, never read
  const audio: AudioRef[] = []
  for (const x of v.audio as unknown[]) {
    if (!isObj(x)) return null
    const track = AUDIO_TRACKS.find(t => t === x.track), ext = AUDIO_EXTS.find(e => e === x.ext)
    if (!track || !ext || audio.some(a => a.track === track) || !int(x.size) || x.size < 0 || x.size > AUDIO_MAX || typeof x.sha256 !== 'string' || !SHA256.test(x.sha256)) return null
    if (x.name !== audioName(id, track, ext)) return null
    audio.push({ track, ext, name: audioName(id, track, ext), size: x.size, sha256: x.sha256 })
  }
  return { meeting, notes, versions, segments, folders, audio }
}

/** Another computer's folder and its tasks as this one may take them; null when it doesn't fit */
export function cleanFolder(id: string, v: unknown): FolderData | null {
  if (!SYNC_ID.test(id) || !isObj(v)) return null
  const folder = cleanRow(v.folder, new Set())
  if (!folder || !str(folder.name, 2_000) || !num(folder.created_at)) return null
  folder.id = id
  if (!Array.isArray(v.tasks) || v.tasks.length > LIMITS.tasks) return null
  const tasks: Row[] = []
  for (const x of v.tasks as unknown[]) {
    // a task's screenshot is this computer's own (exportFolder leaves it out): never taken from afar
    const t = cleanRow(x, new Set(['snapshot_id']))
    if (!t || !str(t.id, 64) || !SYNC_ID.test(t.id) || tasks.some(o => o.id === t.id)) return null
    if (!str(t.title, LIMITS.line) || (t.status != null && !TASK_STATUSES.has(t.status as string))) return null
    tasks.push({ ...t, folder_id: id })
  }
  return { folder, tasks }
}

export const cleanData = (kind: Kind, id: string, v: unknown): Data | null => (kind === 'm' ? cleanMeeting(id, v) : cleanFolder(id, v))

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
export function importMeeting(db: DatabaseSync, d: MeetingData, at = Date.now()) {
  const id = String(d.meeting.id)
  atomically(db, () => {
    // a meeting stopped there but not yet written up: here it is finished, so this computer doesn't write its notes too
    const meeting: Row = { ...d.meeting, state: d.meeting.state === 'stopped' || d.meeting.state === 'recording' ? 'done' : d.meeting.state }
    // in the Trash there: here its 30 days start when it arrives (or went on from when it was moved here), never from a
    // date the bundle names, so nothing from afar can make the Trash empty a meeting for good at once
    if (meeting.trashed_at != null) {
      const here = (db.prepare('SELECT trashed_at FROM meetings WHERE id = ?').get(id) as Row | undefined)?.trashed_at
      meeting.trashed_at = here ?? at
    }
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
    const owner = db.prepare('SELECT folder_id FROM project_tasks WHERE id = ?')
    for (const { snapshot_id: _s, ...t } of d.tasks) {
      // a task id that is another folder's task here: left alone (a folder's bundle changes only its own tasks)
      const at = (owner.get(String(t.id)) as Row | undefined)?.folder_id
      if (at !== undefined && at !== id) continue
      upsert(db, 'project_tasks', ['id'], { ...t, folder_id: id })
    }
  })
}

/** A deletion from another computer: a meeting goes to the Trash (never deleted for good from afar); a folder goes.
 * `at` is this computer's clock: the Trash keeps a meeting 30 days from when it got here. */
export function applyTombstone(db: DatabaseSync, kind: Kind, id: string, at: number) {
  if (kind === 'm') db.prepare("UPDATE meetings SET trashed_at = ? WHERE id = ? AND trashed_at IS NULL AND state != 'recording'").run(at, id)
  else db.prepare('DELETE FROM folders WHERE id = ?').run(id)
}

export const importItem = (db: DatabaseSync, kind: Kind, data: Data, at = Date.now()) => (kind === 'm' ? importMeeting(db, data as MeetingData, at) : importFolder(db, data as FolderData))
