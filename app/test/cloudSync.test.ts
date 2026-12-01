import { beforeAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { openStore, type Store } from '../src/main/store'
import { Drive } from '../src/main/cloud/drive'
import { newDataKey, open, ready } from '../src/main/cloud/envelope'
import { backoffFor, classify, createSync, type SyncDrive, type SyncPrefs } from '../src/main/cloud/sync'
import { CONFLICT_MINE_HEADING } from '../src/main/cloud/syncData'

beforeAll(async () => { await ready() })

/** The app's Drive folder, in memory, shared by every "computer" */
function fakeDrive() {
  const files = new Map<string, { name: string; bytes: Uint8Array; modifiedTime: string }>()
  let n = 0, clock = 0
  const state = { offline: false, saves: 0, downloads: 0 }
  const check = () => { if (state.offline) throw new TypeError('fetch failed') }
  const stamp = () => new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString()
  const drive: SyncDrive = {
    async list(prefix = '') { check(); return [...files].filter(([, f]) => f.name.startsWith(prefix)).map(([id, f]) => ({ id, name: f.name, size: f.bytes.length, modifiedTime: f.modifiedTime })) },
    async download(id) { check(); state.downloads++; const f = files.get(id); if (!f) throw new Error('drive: 404'); return f.bytes.slice() },
    async save(name, bytes, id) {
      check(); state.saves++
      if (id && !files.has(id)) throw new Error('drive: 404 not found')
      const fileId = id ?? `file${++n}`
      const modifiedTime = stamp()
      files.set(fileId, { name: id ? files.get(id)!.name : name, bytes: bytes.slice(), modifiedTime })
      return { id: fileId, modifiedTime }
    },
    async remove(id) { check(); files.delete(id) },
  }
  return { drive, files, state, byName: (name: string) => [...files.values()].find(f => f.name === name) }
}

type Computer = ReturnType<typeof computer>
function computer(shared: ReturnType<typeof fakeDrive>, key: Uint8Array | null, o: { audioMax?: number; prefs?: Partial<SyncPrefs> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sync-'))
  const store: Store = openStore(join(dir, 'goma.db'))
  let prefs: SyncPrefs = { enabled: true, audio: true, ...o.prefs }
  const busy = new Set<string>()
  const changes: Array<{ meetings: string[]; folders: boolean }> = []
  let clock = Date.UTC(2026, 5, 1)
  const sync = createSync({
    db: store.db, account: () => (key ? { status: 'ready', email: 'eu@gmail.com' } : { status: 'needs-key', email: 'eu@gmail.com' }),
    drive: () => shared.drive, dataKey: () => key, meetingDir: id => join(dir, 'meetings', id),
    busy: id => busy.has(id), recording: () => false,
    prefs: { get: () => prefs, set: p => { prefs = p } },
    changed: c => changes.push(c), now: () => (clock += 1000), audioMax: o.audioMax,
  })
  return { store, sync, busy, changes, dir, meetingDir: (id: string) => join(dir, 'meetings', id) }
}

const meeting = (c: Computer, title = 'Planejamento', extra: { folderId?: string } = {}) => c.store.createMeeting({
  title, startedAt: Date.UTC(2026, 4, 2, 13), endedAt: Date.UTC(2026, 4, 2, 14), eventId: null, app: 'Meet',
  attendees: [{ name: 'Ana', email: 'ana@cliente.com' }], state: 'done', ...extra,
})
/** this computer's change was made at this time (the trigger stamps the real clock; conflicts need a set order) */
const changedAt = (c: Computer, id: string, at: number) => c.store.db.prepare("UPDATE sync_dirty SET at = ? WHERE kind = 'm' AND id = ?").run(at, id)

describe('sync between computers', () => {
  it('a meeting, its notes, transcript, folder and tasks go up from one computer and come down on another', async () => {
    const cloud = fakeDrive(), key = newDataKey()
    const a = computer(cloud, key), b = computer(cloud, key)
    const folder = a.store.createFolder('Cliente X')
    const m = meeting(a, 'Planejamento', { folderId: folder.id })
    a.store.setNotes(m.id, { mine: 'minhas notas', enhanced: '## Resumo\n- aprovado' })
    a.store.setNotes(m.id, { enhanced: '## Resumo\n- aprovado v2' }, 'rewritten')
    a.store.addSegments([{ meetingId: m.id, track: 'them', startMs: 0, endMs: 900, text: 'vamos aprovar', speaker: null }])
    expect(a.store.saveProjectTask(folder.id, { title: 'Enviar proposta', owner: 'Ana', due: '2026-05-10', meetingId: null, atMs: null } as never)).toBe(true)
    expect(a.sync.status().pending).toBeGreaterThan(0)

    await a.sync.run()
    expect(a.sync.status()).toMatchObject({ state: 'idle', error: null, pending: 0 })
    expect(cloud.byName(`gs1-m-${m.id}`)).toBeTruthy()
    expect(cloud.byName(`gs1-f-${folder.id}`)).toBeTruthy()
    expect(cloud.byName('gs1-index')).toBeTruthy()

    await b.sync.run()
    expect(b.store.meeting(m.id)).toMatchObject({ title: 'Planejamento', attendees: [{ name: 'Ana', email: 'ana@cliente.com' }] })
    expect(b.store.notes(m.id)).toMatchObject({ mine: 'minhas notas', enhanced: '## Resumo\n- aprovado v2' })
    expect(b.store.noteVersions(m.id).map(v => v.enhanced)).toEqual(['## Resumo\n- aprovado'])
    expect(b.store.segments(m.id).map(s => s.text)).toEqual(['vamos aprovar'])
    expect(b.store.foldersOf(m.id).map(f => f.name)).toEqual(['Cliente X'])
    expect(b.store.projectTasks(folder.id).map(t => t.title)).toEqual(['Enviar proposta'])
    expect(b.store.search('aprovar', 10).map(h => h.meetingId)).toEqual([m.id])
    expect(b.changes.at(-1)).toMatchObject({ meetings: [m.id], folders: true })
    expect(b.sync.status().pending).toBe(0)

    // what came down isn't sent back up, and a pass with nothing new sends nothing
    const saves = cloud.state.saves
    await b.sync.run(); await a.sync.run()
    expect(cloud.state.saves).toBe(saves)

    // and an edit there comes back here
    b.store.setNotes(m.id, { mine: 'editado no outro' })
    await b.sync.run(); await a.sync.run()
    expect(a.store.notes(m.id).mine).toBe('editado no outro')
  })

  it('only sealed files reach Drive: nothing readable without the key, and a wrong key stops sync', async () => {
    const cloud = fakeDrive(), key = newDataKey()
    const a = computer(cloud, key)
    const m = meeting(a, 'Reunião secreta')
    a.store.setNotes(m.id, { mine: 'senha do cofre 1234' })
    await a.sync.run()
    for (const f of cloud.files.values()) {
      const text = Buffer.from(f.bytes).toString('latin1')
      for (const plain of ['Reunião secreta', 'secreta', 'cofre', 'ana@cliente.com']) expect(text).not.toContain(plain)
      expect(text.startsWith('YGA1')).toBe(true)
    }
    const bundle = cloud.byName(`gs1-m-${m.id}`)!
    expect(() => open(newDataKey(), bundle.name, bundle.bytes)).toThrow(/envelope/)
    // bound to its name: the bytes of one meeting can't be passed off as another's
    expect(() => open(key, 'gs1-m-outra', bundle.bytes)).toThrow(/envelope/)
    expect(JSON.parse(gunzipSync(open(key, bundle.name, bundle.bytes)).toString()).data.notes.mine).toBe('senha do cofre 1234')

    const stranger = computer(cloud, newDataKey())
    await stranger.sync.run()
    expect(stranger.sync.status()).toMatchObject({ state: 'paused', error: 'key' })
    expect(stranger.store.meeting(m.id)).toBeUndefined()
  })

  it('without the key on this computer, sync stays off and touches nothing', async () => {
    const cloud = fakeDrive()
    const c = computer(cloud, null)
    meeting(c)
    await c.sync.run()
    expect(c.sync.status().state).toBe('needs-key')
    expect(cloud.state.saves + cloud.state.downloads).toBe(0)
    const off = computer(cloud, newDataKey(), { prefs: { enabled: false } })
    meeting(off)
    await off.sync.run()
    expect(off.sync.status()).toMatchObject({ state: 'off', pending: 1 })
    expect(cloud.files.size).toBe(0)
  })

  it('the newer change wins a conflict, and the losing summary and notes are kept as earlier versions', async () => {
    const cloud = fakeDrive(), key = newDataKey()
    const a = computer(cloud, key), b = computer(cloud, key)
    const m = meeting(a)
    a.store.setNotes(m.id, { mine: 'base', enhanced: 'resumo base' })
    await a.sync.run(); await b.sync.run()

    // both change it before either syncs; B's change is the later one
    a.store.setNotes(m.id, { mine: 'notas de A', enhanced: 'resumo de A' })
    b.store.setNotes(m.id, { mine: 'notas de B', enhanced: 'resumo de B' })
    const t = Date.now() + 60_000
    changedAt(a, m.id, t); changedAt(b, m.id, t + 1000)
    await a.sync.run()
    await b.sync.run() // B pulls A's older change: B's stays, A's goes into B's versions; B's goes up
    expect(b.store.notes(m.id)).toMatchObject({ mine: 'notas de B', enhanced: 'resumo de B' })
    expect(b.store.noteVersions(m.id).map(v => v.enhanced)).toContain('resumo de A')
    await a.sync.run() // A pulls B's newer change: A's is kept as a version
    expect(a.store.notes(m.id)).toMatchObject({ mine: 'notas de B', enhanced: 'resumo de B' })
    const kept = a.store.noteVersions(m.id).map(v => v.enhanced)
    expect(kept).toContain('resumo de A')
    expect(kept).toContain(`${CONFLICT_MINE_HEADING}\n\nnotas de A`)
    // and after one more round both computers hold the same, nothing lost on either
    await b.sync.run(); await a.sync.run()
    expect(b.store.noteVersions(m.id).map(v => v.enhanced).sort()).toEqual(a.store.noteVersions(m.id).map(v => v.enhanced).sort())
  })

  it('a meeting deleted on one computer goes to the Trash on the other, not away for good', async () => {
    const cloud = fakeDrive(), key = newDataKey()
    const a = computer(cloud, key), b = computer(cloud, key)
    const m = meeting(a)
    a.store.setNotes(m.id, { mine: 'importante' })
    await a.sync.run(); await b.sync.run()
    a.store.trashMeeting(m.id)
    await a.sync.run(); await b.sync.run()
    expect(b.store.meeting(m.id)?.trashedAt).toBeTypeOf('number')
    b.store.restoreMeeting(m.id)
    await b.sync.run(); await a.sync.run()
    expect(a.store.meeting(m.id)?.trashedAt).toBeUndefined()

    a.store.deleteMeeting(m.id) // emptied from the Trash: a tombstone
    await a.sync.run()
    const bundle = cloud.byName(`gs1-m-${m.id}`)!
    expect(JSON.parse(gunzipSync(open(key, bundle.name, bundle.bytes)).toString())).toMatchObject({ deleted: true, data: null })
    await b.sync.run()
    expect(b.store.meeting(m.id)).toMatchObject({ trashedAt: expect.any(Number) })
    expect(b.store.notes(m.id).mine).toBe('importante')
    // a third computer never brings back a meeting it only knows as deleted
    const c = computer(cloud, key)
    await c.sync.run()
    expect(c.store.meeting(m.id)).toBeUndefined()
  })

  it('never writes over a meeting recording here or a note being typed in: it waits for the next pass', async () => {
    const cloud = fakeDrive(), key = newDataKey()
    const a = computer(cloud, key), b = computer(cloud, key)
    const m = meeting(a)
    await a.sync.run(); await b.sync.run()
    b.store.db.prepare("UPDATE meetings SET state = 'recording' WHERE id = ?").run(m.id)
    a.store.updateMeeting(m.id, { title: 'Novo título' })
    await a.sync.run(); await b.sync.run()
    expect(b.store.meeting(m.id)).toMatchObject({ title: 'Planejamento', state: 'recording' })
    expect(b.sync.status().pending).toBeGreaterThan(0)
    // nor sends it while it records
    expect(JSON.parse(gunzipSync(open(key, `gs1-m-${m.id}`, cloud.byName(`gs1-m-${m.id}`)!.bytes)).toString()).data.meeting.title).toBe('Novo título')

    b.store.db.prepare("UPDATE meetings SET state = 'done' WHERE id = ?").run(m.id)
    b.busy.add(m.id) // its note is open and being typed in
    await b.sync.run()
    expect(b.store.meeting(m.id)?.title).toBe('Planejamento')
    b.busy.delete(m.id)
    await b.sync.run()
    expect(b.store.meeting(m.id)?.title).toBe('Novo título')

    // a meeting recording here goes up only once it is finished
    const live = b.store.createMeeting({ title: 'Ao vivo', startedAt: Date.now(), endedAt: null, eventId: null, app: null, attendees: [], state: 'recording' })
    await b.sync.run()
    expect(cloud.byName(`gs1-m-${live.id}`)).toBeUndefined()
    b.store.updateMeeting(live.id, { state: 'done', endedAt: Date.now() })
    await b.sync.run()
    expect(cloud.byName(`gs1-m-${live.id}`)).toBeTruthy()
  })

  it('recordings go along sealed when audio sync is on, only up to the size limit, and never over a file there', async () => {
    const cloud = fakeDrive(), key = newDataKey()
    const a = computer(cloud, key, { audioMax: 1000 }), b = computer(cloud, key, { audioMax: 1000 })
    const m = meeting(a)
    mkdirSync(a.meetingDir(m.id), { recursive: true })
    const me = new Uint8Array(600).fill(7)
    writeFileSync(join(a.meetingDir(m.id), 'me.ogg'), me)
    writeFileSync(join(a.meetingDir(m.id), 'them.ogg'), new Uint8Array(1500).fill(9)) // over the limit
    writeFileSync(join(a.meetingDir(m.id), 'me.wav'), new Uint8Array(10)) // never: only compressed files go
    await a.sync.run()
    expect(cloud.byName(`gs1-a-${m.id}-me.ogg`)).toBeTruthy()
    expect(cloud.byName(`gs1-a-${m.id}-them.ogg`)).toBeUndefined()
    expect([...cloud.files.values()].some(f => f.name.endsWith('.wav'))).toBe(false)
    expect(a.sync.status().audioSkipped).toBe(1)
    expect(Buffer.from(cloud.byName(`gs1-a-${m.id}-me.ogg`)!.bytes).includes(Buffer.from(me))).toBe(false)

    await b.sync.run()
    expect(new Uint8Array(readFileSync(join(b.meetingDir(m.id), 'me.ogg')))).toEqual(me)
    expect(existsSync(join(b.meetingDir(m.id), 'them.ogg'))).toBe(false)

    // with audio sync off, only the notes go
    const lone = fakeDrive()
    const d = computer(lone, key, { prefs: { audio: false } })
    const o = meeting(d)
    mkdirSync(d.meetingDir(o.id), { recursive: true })
    writeFileSync(join(d.meetingDir(o.id), 'me.ogg'), me)
    await d.sync.run()
    expect([...lone.files.values()].map(f => f.name).sort()).toEqual([`gs1-index`, `gs1-m-${o.id}`])
    // turned on later: the recording goes up on the next pass
    d.sync.setPrefs({ audio: true })
    await d.sync.run()
    expect(lone.byName(`gs1-a-${o.id}-me.ogg`)).toBeTruthy()
  })

  it('offline: the pass pauses with the reason, tries again later and later, and picks up when back', async () => {
    const cloud = fakeDrive(), key = newDataKey()
    const a = computer(cloud, key)
    meeting(a)
    cloud.state.offline = true
    await a.sync.run()
    const first = a.sync.status()
    expect(first).toMatchObject({ state: 'paused', error: 'offline', pending: 1 })
    await a.sync.run()
    const second = a.sync.status()
    expect(second.retryAt! - (first.retryAt! - backoffFor(1))).toBeGreaterThanOrEqual(backoffFor(2))
    expect(backoffFor(1)).toBe(30_000); expect(backoffFor(2)).toBe(60_000); expect(backoffFor(99)).toBe(900_000)
    cloud.state.offline = false
    await a.sync.run()
    expect(a.sync.status()).toMatchObject({ state: 'idle', error: null, retryAt: null, pending: 0 })
    expect(a.sync.status().lastSyncAt).toBeTypeOf('number')
  })

  it('tells apart why a pass stopped', () => {
    expect(classify(new TypeError('fetch failed'))).toBe('offline')
    expect(classify(new Error('account: signed out'))).toBe('expired')
    expect(classify(new Error('drive: 401 invalid credentials'))).toBe('expired')
    expect(classify(new Error('drive: 403 {"reason":"storageQuotaExceeded"}'))).toBe('quota')
    expect(classify(new Error('drive: 500 boom'))).toBe('failed')
  })
})

describe('Drive uploads', () => {
  it('small files in one multipart request; big ones (recordings) in a resumable session on Google upload host', async () => {
    const seen: Array<{ url: string; method?: string }> = []
    const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      seen.push({ url, method: init?.method })
      if (url.includes('uploadType=resumable')) return new Response('', { headers: { location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=xyz' } })
      return Response.json({ id: 'f1', modifiedTime: '2026-01-01T00:00:00.000Z' })
    }) as typeof fetch
    const drive = new Drive(async () => 'token', fetcher)
    expect(await drive.save('gs1-m-x', new Uint8Array(10))).toEqual({ id: 'f1', modifiedTime: '2026-01-01T00:00:00.000Z' })
    expect(seen[0].url).toContain('uploadType=multipart')
    seen.length = 0
    expect((await drive.save('gs1-a-x-me.ogg', new Uint8Array(6 * 1024 * 1024), 'f1')).id).toBe('f1')
    expect(seen.map(s => s.method)).toEqual(['PATCH', 'PUT'])
    expect(seen[1].url).toBe('https://www.googleapis.com/upload/drive/v3/files?upload_id=xyz')
  })
})
