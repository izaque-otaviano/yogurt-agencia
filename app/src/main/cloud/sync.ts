// Sync between computers, through the app's hidden folder in the person's Google Drive (drive.ts). Every file there
// is sealed with the account's data key (envelope.ts): Google sees names like gs1-m-<id>, sizes and dates, nothing else.
//
// Files: gs1-m-<meeting id> and gs1-f-<folder id> (one bundle each: {updatedAt, deleted, data}, gzipped then sealed),
// gs1-a-<meeting id>-<track>.<ext> (a recording, sealed as it is: already Opus or AAC), and gs1-index (each bundle's
// updatedAt, hash, deleted and Drive modifiedTime, so a pass downloads only what changed).
//
// A pass: pull (bring in what another computer changed), then push (send what changed here), then fetch recordings.
// Conflicts: the newer change of a meeting wins whole (last write wins by updatedAt); the losing summary, and the losing
// own notes, are kept in the meeting's earlier summaries. Never over a meeting recording or a note being typed in (it waits
// for the next pass). A deletion goes to the other computers as a tombstone: there the meeting goes to the Trash.
// Each item is recorded as done once it is, so a pass cut short goes on from where it was; doing one twice changes nothing.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { DatabaseSync } from 'node:sqlite'
import { TooLarge, type DriveFile } from './drive'
import { open, ready, seal } from './envelope'
import { applyTombstone, AUDIO_EXTS, AUDIO_MAX, AUDIO_TRACKS, audioName, cleanData, exportItem, hashOf, importItem, keepLoser, SYNC_ID, syncTables, type Data, type Kind, type MeetingData } from './syncData'

export type SyncDrive = {
  list(prefix?: string): Promise<DriveFile[]>
  /** max: the most bytes worth reading; a bigger file is refused (TooLarge) instead of filling the memory */
  download(id: string, max?: number): Promise<Uint8Array>
  save(name: string, bytes: Uint8Array, id?: string): Promise<{ id: string; modifiedTime: string }>
  remove(id: string): Promise<void>
}
export type SyncPrefs = { enabled: boolean; audio: boolean }
/** why a pass stopped: no internet, the Google access gone, a key that doesn't open the files, Drive full, anything else */
export type SyncError = 'offline' | 'expired' | 'key' | 'quota' | 'failed'
export type SyncStatus = {
  state: 'signed-out' | 'needs-key' | 'off' | 'idle' | 'syncing' | 'paused'
  enabled: boolean; audio: boolean
  lastSyncAt: number | null
  /** changes here not sent yet, and changes from elsewhere waiting for a meeting to be free */
  pending: number
  error: SyncError | null
  /** when the next try after an error is due */
  retryAt: number | null
  /** recordings left out for being over the size limit */
  audioSkipped: number
}

const PREFIX = 'gs1-'
const INDEX = `${PREFIX}index`
export { AUDIO_MAX }
/** the most a sealed bundle (or the index) may weigh in the Drive folder, and opened: a meeting's text is far below both */
export const BUNDLE_MAX = 32 * 1024 * 1024
export const BUNDLE_PLAIN_MAX = 128 * 1024 * 1024
/** what a sealed file adds to its content (envelope.ts: magic, nonce, tag), with room to spare */
const SEAL_ROOM = 256
/** a change dated further ahead than this (against this computer's clock) is not taken: it would win every conflict for ever */
const AHEAD_MAX = 24 * 60 * 60_000
export const PASS_EVERY = 5 * 60_000
const QUIET = 10_000
const BACKOFF = [30_000, 60_000, 120_000, 300_000, 600_000, 900_000]
const ID = SYNC_ID
const nameOf = (kind: Kind, id: string) => `${PREFIX}${kind}-${id}`

type Bundle = { v: 1; kind: Kind; id: string; updatedAt: number; deleted: boolean; data: Data | null }
type IndexEntry = { updatedAt: number; hash: string; deleted: boolean; mtime: string }
type Index = { v: 1; items: Record<string, IndexEntry> }
type Item = { base_hash: string; remote_at: number; file_id: string | null; remote_mtime: string | null }
type Row = Record<string, unknown>

class KeyError extends Error {}
/** a file that opened with the key but is not what it should be inside (not gzip, not JSON, or unzipping past the limit) */
class Unreadable extends Error {}
/** this one file can't be used (too large, or unreadable): it is left out and the pass goes on */
const unusable = (e: unknown) => e instanceof TooLarge || e instanceof Unreadable

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** the index as it must be: anything else in it (or instead of it) is as if it said nothing */
function cleanIndex(v: unknown): Index {
  const index: Index = { v: 1, items: Object.create(null) as Record<string, IndexEntry> }
  if (!isObj(v) || !isObj(v.items)) return index
  for (const [name, e] of Object.entries(v.items)) {
    if (!/^gs1-[mf]-/.test(name) || !ID.test(name.slice(6)) || !isObj(e)) continue
    if (!Number.isSafeInteger(e.updatedAt) || typeof e.hash !== 'string' || e.hash.length > 64 || typeof e.deleted !== 'boolean' || typeof e.mtime !== 'string' || e.mtime.length > 40) continue
    index.items[name] = { updatedAt: e.updatedAt as number, hash: e.hash, deleted: e.deleted, mtime: e.mtime }
  }
  return index
}

/** what stopped a pass, from what drive.ts or the account threw */
export function classify(e: unknown): SyncError {
  const m = e instanceof Error ? e.message : String(e)
  if (e instanceof KeyError || /^envelope:/.test(m)) return 'key'
  if ((e as { name?: string })?.name === 'SignInError' || /signed out|revoked|drive: 401/.test(m)) return 'expired'
  if (/storageQuotaExceeded|quota/i.test(m)) return 'quota'
  if (e instanceof TypeError || /fetch failed|network|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|abort|offline/i.test(m)) return 'offline'
  return 'failed'
}
export const backoffFor = (failures: number) => BACKOFF[Math.min(Math.max(failures, 1), BACKOFF.length) - 1]

export function createSync(d: {
  db: DatabaseSync
  account: () => { status: 'signed-out' | 'needs-key' | 'ready'; email?: string }
  drive: () => SyncDrive
  dataKey: () => Uint8Array | null
  meetingDir: (id: string) => string
  /** this meeting can't be written over now: it records, or its note is being typed in or written */
  busy: (id: string) => boolean
  /** something records right now: recordings wait (sealing a big file would hold up the app) */
  recording: () => boolean
  prefs: { get(): SyncPrefs; set(p: SyncPrefs): void }
  /** another computer's changes are in: the windows read again */
  changed: (c: { meetings: string[]; folders: boolean }) => void
  statusChanged?: (s: SyncStatus) => void
  now?: () => number
  audioMax?: number
}) {
  const now = d.now ?? Date.now
  const db = d.db
  const audioMax = d.audioMax ?? AUDIO_MAX
  syncTables(db)

  const meta = (key: string) => (db.prepare('SELECT value FROM sync_meta WHERE key = ?').get(key) as Row | undefined)?.value as string | undefined
  const setMeta = (key: string, value: string) => db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
  const item = (kind: Kind, id: string) => db.prepare('SELECT base_hash, remote_at, file_id, remote_mtime FROM sync_items WHERE kind = ? AND id = ?').get(kind, id) as Item | undefined
  const setItem = (kind: Kind, id: string, i: Item) => db.prepare(`INSERT INTO sync_items (kind, id, base_hash, remote_at, file_id, remote_mtime) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(kind, id) DO UPDATE SET base_hash = excluded.base_hash, remote_at = excluded.remote_at, file_id = excluded.file_id, remote_mtime = excluded.remote_mtime`)
    .run(kind, id, i.base_hash, i.remote_at, i.file_id, i.remote_mtime)
  const dirtyAt = (kind: Kind, id: string) => (db.prepare('SELECT at FROM sync_dirty WHERE kind = ? AND id = ?').get(kind, id) as Row | undefined)?.at as number | undefined
  /** done up to this change: one made since stays to send */
  const clearDirty = (kind: Kind, id: string, upTo = Number.MAX_SAFE_INTEGER) => db.prepare('DELETE FROM sync_dirty WHERE kind = ? AND id = ? AND at <= ?').run(kind, id, upTo)
  const recordingHere = (id: string) => (db.prepare('SELECT state FROM meetings WHERE id = ?').get(id) as Row | undefined)?.state === 'recording'
  const isBusy = (kind: Kind, id: string) => kind === 'm' && (recordingHere(id) || d.busy(id))

  /** a meeting that was never sent and isn't worth sending: a calendar note nobody wrote in, or one in the Trash */
  const notWorthSending = (data: Data | null) => {
    if (!data || !('meeting' in data)) return false
    const m = data.meeting
    return m.trashed_at != null || (m.state === 'prepared' && !data.notes?.mine.trim())
  }

  let failures = 0, error: SyncError | null = null, retryAt: number | null = null, deferred = 0, audioSkipped = 0
  let running: Promise<void> | null = null, again = false, syncing = false

  function pending(): number {
    const n = db.prepare(`SELECT COUNT(*) AS n FROM (SELECT kind, id FROM sync_dirty
      UNION SELECT 'm', m.id FROM meetings m WHERE m.trashed_at IS NULL AND NOT (m.state = 'prepared' AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.meeting_id = m.id AND trim(n.mine) != ''))
        AND NOT EXISTS (SELECT 1 FROM sync_items s WHERE s.kind = 'm' AND s.id = m.id)
      UNION SELECT 'f', f.id FROM folders f WHERE NOT EXISTS (SELECT 1 FROM sync_items s WHERE s.kind = 'f' AND s.id = f.id))`).get() as Row
    return Number(n.n) + deferred
  }

  function status(): SyncStatus {
    const p = d.prefs.get(), a = d.account()
    const last = meta('lastSyncAt')
    const base = { enabled: p.enabled, audio: p.audio, lastSyncAt: last ? Number(last) : null, error: null, retryAt: null, audioSkipped, pending: 0 }
    if (a.status === 'signed-out') return { ...base, state: 'signed-out' }
    if (a.status === 'needs-key' || !d.dataKey()) return { ...base, state: 'needs-key' }
    if (!p.enabled) return { ...base, state: 'off', pending: pending() }
    return { ...base, pending: pending(), error, retryAt, state: syncing ? 'syncing' : error ? 'paused' : 'idle' }
  }
  const tell = () => { try { d.statusChanged?.(status()) } catch (e) { console.warn('SYNC status not sent', e) } }

  const pack = (key: Uint8Array, name: string, b: Bundle) => seal(key, name, gzipSync(Buffer.from(JSON.stringify(b))))
  function unpack(key: Uint8Array, name: string, bytes: Uint8Array): unknown {
    let plain: Uint8Array
    try { plain = open(key, name, bytes) } catch { throw new KeyError(`envelope: ${name} could not be opened`) }
    // opened and authentic, but still never unzipped past what a bundle can be (a small file can unzip to gigabytes)
    try { return JSON.parse(gunzipSync(plain, { maxOutputLength: BUNDLE_PLAIN_MAX }).toString('utf8')) } catch { throw new Unreadable(`sync: ${name} is not readable`) }
  }
  /** a bundle or the index from the Drive folder, read only when it is no bigger than one can be */
  async function fetchSealed(drive: SyncDrive, f: DriveFile, max = BUNDLE_MAX): Promise<Uint8Array> {
    if (f.size > max) throw new TooLarge()
    const bytes = await drive.download(f.id, max)
    if (bytes.length > max) throw new TooLarge()
    return bytes
  }
  /** files refused in this run (too large, or not what a bundle is): not fetched again until they change */
  const refused = new Set<string>()
  const refuse = (f: DriveFile, why: string) => { refused.add(`${f.id}\0${f.modifiedTime}`); console.warn(`SYNC ${f.name} left out: ${why}`) }

  /** the newest file of each name (two computers creating one at once can leave two) */
  async function listing(drive: SyncDrive): Promise<Map<string, DriveFile>> {
    const files = new Map<string, DriveFile>()
    for (const f of await drive.list(PREFIX)) {
      const had = files.get(f.name)
      if (!had || had.modifiedTime < f.modifiedTime) files.set(f.name, f)
    }
    return files
  }

  async function readIndex(drive: SyncDrive, key: Uint8Array, files: Map<string, DriveFile>): Promise<Index> {
    const f = files.get(INDEX)
    if (!f) return { v: 1, items: {} }
    try { return cleanIndex(unpack(key, INDEX, await fetchSealed(drive, f))) } catch (e) {
      // an index too large to be one says nothing: every bundle is then read for itself (a wrong key still stops the pass)
      if (!unusable(e)) throw e
      console.warn('SYNC index left out: too large or unreadable')
      return cleanIndex(null)
    }
  }

  /** this pass's bundles into the index, read again first so another computer's entries since aren't lost */
  async function writeIndex(drive: SyncDrive, key: Uint8Array, entries: Record<string, IndexEntry>) {
    const f = (await drive.list(INDEX)).filter(x => x.name === INDEX).sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : -1))[0]
    let index = cleanIndex(null)
    if (f) try { index = cleanIndex(unpack(key, INDEX, await fetchSealed(drive, f))) } catch (e) { if (!unusable(e)) throw e }
    for (const [name, e] of Object.entries(entries)) if (!index.items[name] || index.items[name].updatedAt <= e.updatedAt) index.items[name] = e
    await drive.save(INDEX, seal(key, INDEX, gzipSync(Buffer.from(JSON.stringify(index)))), f?.id)
  }

  // ---- pull: what another computer changed
  async function pull(drive: SyncDrive, key: Uint8Array, files: Map<string, DriveFile>, index: Index) {
    const touched: string[] = []
    let folders = false
    const bundles = [...files.values()].map(f => ({ f, m: /^gs1-([mf])-(.+)$/.exec(f.name) })).filter(x => x.m && ID.test(x.m[2]))
    // folders first: a meeting's place in a folder needs the folder
    bundles.sort((a, b) => (a.m![1] === b.m![1] ? 0 : a.m![1] === 'f' ? -1 : 1))
    // what came in is announced even when the pass stops halfway
    try { for (const { f, m } of bundles) {
      const kind = m![1] as Kind, id = m![2]
      const st = item(kind, id)
      if (st && st.file_id === f.id && st.remote_mtime === f.modifiedTime) continue
      const entry = index.items[f.name]
      // the index describes this very file: nothing newer than what is here
      if (st && entry && entry.mtime === f.modifiedTime && entry.updatedAt <= st.remote_at) { setItem(kind, id, { ...st, file_id: f.id, remote_mtime: f.modifiedTime }); continue }
      if (!st && entry && entry.mtime === f.modifiedTime && entry.deleted && !exportItem(db, kind, id)) {
        setItem(kind, id, { base_hash: hashOf(null), remote_at: entry.updatedAt, file_id: f.id, remote_mtime: f.modifiedTime }); continue
      }
      if (refused.has(`${f.id}\0${f.modifiedTime}`)) continue
      if (isBusy(kind, id)) { deferred++; continue }
      let b: Bundle
      try { b = unpack(key, f.name, await fetchSealed(drive, f)) as Bundle } catch (e) {
        if (!unusable(e)) throw e
        refuse(f, 'too large or unreadable'); continue
      }
      if (!isObj(b) || b.kind !== kind || b.id !== id || !Number.isSafeInteger(b.updatedAt) || b.updatedAt < 0 || typeof b.deleted !== 'boolean') { refuse(f, 'not a bundle'); continue }
      if (b.updatedAt > Math.max(now(), Date.now()) + AHEAD_MAX) { refuse(f, 'dated in the future'); continue }
      // what it carries, checked whole before any of it is used: its own rows only, known tracks and formats, bounded sizes
      const remote = b.deleted ? null : cleanData(kind, id, b.data)
      if (!b.deleted && !remote) { refuse(f, 'its content is not a meeting or a folder'); continue }
      // it may have started recording, or been typed in, while the file came
      if (isBusy(kind, id)) { deferred++; continue }
      if (st && b.updatedAt <= st.remote_at) { setItem(kind, id, { ...st, file_id: f.id, remote_mtime: f.modifiedTime }); continue }
      const local = exportItem(db, kind, id)
      const changedHere = st ? hashOf(local) !== st.base_hash : local !== null
      const at = dirtyAt(kind, id) ?? 0
      if (changedHere && at > b.updatedAt) {
        // this computer's change is newer: it stays and goes up next; theirs is kept as an earlier summary
        if (kind === 'm' && local && remote) keepLoser(db, id, remote as MeetingData, local as MeetingData, now())
        setItem(kind, id, { base_hash: st?.base_hash ?? '', remote_at: b.updatedAt, file_id: f.id, remote_mtime: f.modifiedTime })
        if (dirtyAt(kind, id) === undefined) db.prepare('INSERT INTO sync_dirty (kind, id, at) VALUES (?, ?, ?)').run(kind, id, Math.max(at, b.updatedAt + 1))
        touched.push(id)
        continue
      }
      if (remote) {
        // a row the database won't take (a newer version's value, say): nothing of the bundle is kept, the pass goes on
        try { importItem(db, kind, remote, now()) } catch (e) { refuse(f, `not taken (${e instanceof Error ? e.message.slice(0, 120) : 'error'})`); continue }
      } else if (local) applyTombstone(db, kind, id, now())
      const base = hashOf(exportItem(db, kind, id))
      setItem(kind, id, { base_hash: base, remote_at: b.updatedAt, file_id: f.id, remote_mtime: f.modifiedTime })
      clearDirty(kind, id)
      // theirs won over a change here: this computer's summary and notes go into the earlier summaries (and up next)
      if (changedHere && kind === 'm') keepLoser(db, id, local as MeetingData | null, exportItem(db, 'm', id) as MeetingData | null, now())
      if (kind === 'f') folders = true
      else touched.push(id)
    } } finally {
      if (touched.length || folders) d.changed({ meetings: touched, folders })
    }
  }

  // ---- recordings
  const localTrack = (id: string, track: string, exts: string[]) => {
    for (const ext of exts) { const file = join(d.meetingDir(id), `${track}.${ext}`); if (existsSync(file)) return { file, ext } }
    return null
  }
  const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

  /** a meeting's recordings, sealed, up to the Drive folder (only the compressed ones, only up to the size limit) */
  async function pushAudio(drive: SyncDrive, key: Uint8Array, id: string, files: Map<string, DriveFile>) {
    for (const track of AUDIO_TRACKS) {
      const found = localTrack(id, track, [...AUDIO_EXTS])
      if (!found) continue
      const st = statSync(found.file)
      if (st.size > audioMax) { audioSkipped++; continue }
      const row = db.prepare('SELECT ext, size, sha256, local_mtime, local_size FROM sync_audio WHERE meeting_id = ? AND track = ?').get(id, track) as Row | undefined
      if (row && row.local_mtime === Math.floor(st.mtimeMs) && row.local_size === st.size) continue
      const bytes = new Uint8Array(readFileSync(found.file))
      const sha = sha256(bytes)
      const name = audioName(id, track, found.ext)
      if (row?.sha256 !== sha || row?.ext !== found.ext) await drive.save(name, seal(key, name, bytes), files.get(name)?.id)
      db.prepare(`INSERT INTO sync_audio (meeting_id, track, ext, name, size, sha256, local_mtime, local_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(meeting_id, track) DO UPDATE SET ext = excluded.ext, name = excluded.name, size = excluded.size, sha256 = excluded.sha256, local_mtime = excluded.local_mtime, local_size = excluded.local_size`)
        .run(id, track, found.ext, name, bytes.length, sha, Math.floor(st.mtimeMs), st.size)
    }
  }

  /** another computer's recordings this one doesn't have (never over a file here) */
  async function pullAudio(drive: SyncDrive, key: Uint8Array, files: Map<string, DriveFile>) {
    const rows = db.prepare(`SELECT a.* FROM sync_audio a JOIN meetings m ON m.id = a.meeting_id
      WHERE a.local_mtime IS NULL AND m.trashed_at IS NULL AND m.state != 'recording'`).all() as Row[]
    for (const r of rows) {
      if (d.recording()) return
      const id = String(r.meeting_id), track = String(r.track), ext = String(r.ext), name = String(r.name)
      // only this meeting's own recording file, by the one name it can have, into the one place it can go
      if (!ID.test(id) || !(AUDIO_TRACKS as readonly string[]).includes(track) || !(AUDIO_EXTS as readonly string[]).includes(ext) || name !== audioName(id, track, ext)) continue
      if (Number(r.size) > audioMax) { audioSkipped++; continue }
      const have = localTrack(id, track, ['ogg', 'm4a', 'wav'])
      if (have) continue
      const f = files.get(name)
      if (!f) continue
      // the size Drive gives, not the one the bundle claims: a file bigger than a recording may be is never read
      if (f.size > audioMax + SEAL_ROOM) { audioSkipped++; continue }
      let sealed: Uint8Array
      try { sealed = await fetchSealed(drive, f, audioMax + SEAL_ROOM) } catch (e) {
        if (!(e instanceof TooLarge)) throw e
        audioSkipped++; continue
      }
      let audio: Uint8Array
      try { audio = open(key, name, sealed) } catch { throw new KeyError(`envelope: ${name} could not be opened`) }
      // not the recording the bundle names (changed again there since): left for the next pass
      if (audio.length !== Number(r.size) || sha256(audio) !== String(r.sha256)) continue
      const dir = d.meetingDir(id)
      mkdirSync(dir, { recursive: true })
      const file = join(dir, `${track}.${ext}`), part = `${file}.sync-part`
      writeFileSync(part, audio)
      renameSync(part, file)
      const st = statSync(file)
      db.prepare('UPDATE sync_audio SET local_mtime = ?, local_size = ? WHERE meeting_id = ? AND track = ?').run(Math.floor(st.mtimeMs), st.size, id, track)
    }
  }

  /** recordings made before audio sync was on (or before sync at all) mark their meeting to go up again */
  function markUnsentAudio() {
    const rows = db.prepare(`SELECT m.id FROM meetings m JOIN sync_items s ON s.kind = 'm' AND s.id = m.id
      WHERE m.trashed_at IS NULL AND m.state IN ('stopped', 'done')`).all() as Row[]
    for (const r of rows) {
      const id = String(r.id)
      for (const track of ['me', 'them']) {
        const found = localTrack(id, track, ['ogg', 'm4a'])
        if (!found) continue
        const st = statSync(found.file)
        if (st.size > audioMax) continue
        const row = db.prepare('SELECT local_mtime, local_size FROM sync_audio WHERE meeting_id = ? AND track = ?').get(id, track) as Row | undefined
        if (!row || row.local_mtime !== Math.floor(st.mtimeMs) || row.local_size !== st.size) {
          if (dirtyAt('m', id) === undefined) db.prepare('INSERT INTO sync_dirty (kind, id, at) VALUES (?, ?, ?)').run('m', id, now())
          break
        }
      }
    }
  }

  // ---- push: what changed here
  async function push(drive: SyncDrive, key: Uint8Array, files: Map<string, DriveFile>, audio: boolean): Promise<Record<string, IndexEntry>> {
    const entries: Record<string, IndexEntry> = {}
    const candidates = db.prepare(`SELECT kind, id, at FROM sync_dirty
      UNION SELECT 'm', m.id, NULL FROM meetings m WHERE m.id NOT IN (SELECT id FROM sync_items WHERE kind = 'm') AND m.id NOT IN (SELECT id FROM sync_dirty WHERE kind = 'm')
        AND m.trashed_at IS NULL AND NOT (m.state = 'prepared' AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.meeting_id = m.id AND trim(n.mine) != ''))
      UNION SELECT 'f', id, NULL FROM folders WHERE id NOT IN (SELECT id FROM sync_items WHERE kind = 'f') AND id NOT IN (SELECT id FROM sync_dirty WHERE kind = 'f')`).all() as Row[]
    candidates.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'f' ? -1 : 1))
    for (const c of candidates) {
      const kind = c.kind as Kind, id = String(c.id), at = c.at == null ? undefined : Number(c.at)
      if (!ID.test(id)) { clearDirty(kind, id); continue }
      if (isBusy(kind, id)) { deferred++; continue }
      const st = item(kind, id)
      let data = exportItem(db, kind, id)
      if (!st && (data === null || notWorthSending(data))) { clearDirty(kind, id, at); continue }
      if (kind === 'm' && data && audio && !d.recording()) {
        await pushAudio(drive, key, id, files)
        data = exportItem(db, kind, id)
      }
      const hash = hashOf(data)
      if (st && hash === st.base_hash) { clearDirty(kind, id, at); continue }
      const updatedAt = Math.max(at ?? now(), (st?.remote_at ?? 0) + 1)
      const name = nameOf(kind, id)
      const sealed = pack(key, name, { v: 1, kind, id, updatedAt, deleted: data === null, data })
      const known = st?.file_id ?? files.get(name)?.id
      let saved: { id: string; modifiedTime: string }
      try { saved = await drive.save(name, sealed, known ?? undefined) } catch (e) {
        // the file went (another computer tidied it): made again
        if (!known || !/drive: 404/.test(String(e))) throw e
        saved = await drive.save(name, sealed)
      }
      setItem(kind, id, { base_hash: hash, remote_at: updatedAt, file_id: saved.id, remote_mtime: saved.modifiedTime })
      clearDirty(kind, id, at)
      entries[name] = { updatedAt, hash, deleted: data === null, mtime: saved.modifiedTime }
      // deleted for good here: its recordings leave the Drive folder too (the other computers keep theirs, in the Trash)
      if (data === null && kind === 'm') {
        for (const r of db.prepare('SELECT name FROM sync_audio WHERE meeting_id = ?').all(id) as Row[]) {
          const f = files.get(String(r.name))
          if (f) await drive.remove(f.id).catch(() => {})
        }
        db.prepare('DELETE FROM sync_audio WHERE meeting_id = ?').run(id)
      }
    }
    return entries
  }

  async function pass() {
    const p = d.prefs.get(), a = d.account(), key = d.dataKey()
    if (!p.enabled || a.status !== 'ready' || !key) { tell(); return }
    // another Google account: what was sent belongs to that one's folder; everything here goes up to this one
    if (a.email && meta('account') !== a.email.toLowerCase()) {
      db.exec('DELETE FROM sync_items; DELETE FROM sync_audio')
      setMeta('account', a.email.toLowerCase())
    }
    syncing = true; deferred = 0; audioSkipped = 0; tell()
    try {
      await ready()
      const drive = d.drive()
      const files = await listing(drive)
      const index = await readIndex(drive, key, files)
      await pull(drive, key, files, index)
      if (p.audio) markUnsentAudio()
      const entries = await push(drive, key, files, p.audio)
      if (Object.keys(entries).length) await writeIndex(drive, key, entries)
      if (p.audio && !d.recording()) await pullAudio(drive, key, await listing(drive))
      failures = 0; error = null; retryAt = null
      setMeta('lastSyncAt', String(now()))
    } catch (e) {
      failures++
      error = classify(e)
      retryAt = now() + backoffFor(failures)
      console.warn(`SYNC paused: ${error}`, e instanceof Error ? e.message : e)
    } finally {
      syncing = false
      tell()
    }
  }

  /** one pass at a time; asked again while one runs, another follows it */
  function run(): Promise<void> {
    if (running) { again = true; return running }
    running = (async () => { do { again = false; await pass() } while (again) })().finally(() => { running = null })
    return running
  }

  // ---- when: on start, every 5 minutes, a little after edits stop, and after an error with backoff
  let timer: ReturnType<typeof setTimeout> | undefined
  let poll: ReturnType<typeof setInterval> | undefined
  let lastPass = 0
  const schedule = () => {
    clearTimeout(timer)
    const due = retryAt ?? lastPass + PASS_EVERY
    timer = setTimeout(() => { void tick() }, Math.max(1000, due - now()))
    timer.unref?.()
  }
  const tick = async () => { lastPass = now(); await run(); schedule() }

  return {
    status,
    run,
    /** passes from now on, the first right away */
    start() {
      void tick()
      // edits: a pass once they have been quiet for a moment (unless waiting out an error)
      poll = setInterval(() => {
        if (running || (retryAt && retryAt > now())) return
        const last = (db.prepare('SELECT MAX(at) AS at FROM sync_dirty').get() as Row).at
        if (last != null && Number(last) < now() - QUIET && Number(last) > lastPass - QUIET) void tick()
      }, 30_000)
      poll.unref?.()
    },
    stop() { clearTimeout(timer); clearInterval(poll) },
    /** a meeting finished, the account changed, "Sync now": a pass soon, errors forgotten */
    soon() { retryAt = null; failures = Math.min(failures, 1); void tick() },
    setPrefs(p: Partial<SyncPrefs>) {
      d.prefs.set({ ...d.prefs.get(), ...p })
      if (p.enabled === false) { error = null; retryAt = null }
      tell()
      if (p.enabled || p.audio) void tick()
    },
  }
}
export type Sync = ReturnType<typeof createSync>
