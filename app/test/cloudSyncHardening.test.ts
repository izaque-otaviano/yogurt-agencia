import { beforeAll, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { openStore, type Store } from '../src/main/store'
import { Drive, TooLarge } from '../src/main/cloud/drive'
import { newDataKey, ready, seal } from '../src/main/cloud/envelope'
import { BUNDLE_MAX, BUNDLE_PLAIN_MAX, createSync, type SyncDrive } from '../src/main/cloud/sync'
import { audioName, cleanFolder, cleanMeeting, exportMeeting } from '../src/main/cloud/syncData'
import { trashCutoff } from '../src/shared/trash'

beforeAll(async () => { await ready() })

// What a bundle from the Drive folder may do. The files are sealed, so these come from "a computer that has the key
// and went wrong": sync must still keep to the meeting the file is named for, and to the meetings folder.

function fakeDrive() {
  const files = new Map<string, { name: string; bytes: Uint8Array; modifiedTime: string; size?: number }>()
  let n = 0, clock = 0
  const state = { downloads: [] as string[] }
  const stamp = () => new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString()
  const drive: SyncDrive = {
    async list(prefix = '') { return [...files].filter(([, f]) => f.name.startsWith(prefix)).map(([id, f]) => ({ id, name: f.name, size: f.size ?? f.bytes.length, modifiedTime: f.modifiedTime })) },
    async download(id) { const f = files.get(id); if (!f) throw new Error('drive: 404'); state.downloads.push(f.name); return f.bytes.slice() },
    async save(name, bytes, id) {
      const fileId = id ?? `file${++n}`, modifiedTime = stamp()
      files.set(fileId, { name: id ? files.get(id)!.name : name, bytes: bytes.slice(), modifiedTime })
      return { id: fileId, modifiedTime }
    },
    async remove(id) { files.delete(id) },
  }
  /** a file put in the folder by hand (another computer's, forged) */
  const plant = (name: string, bytes: Uint8Array, size?: number) => { files.set(`planted${++n}`, { name, bytes, modifiedTime: stamp(), size }) }
  return { drive, files, state, plant }
}

function computer(cloud: ReturnType<typeof fakeDrive>, key: Uint8Array) {
  const dir = mkdtempSync(join(tmpdir(), 'sync-hard-'))
  const store: Store = openStore(join(dir, 'goma.db'))
  const sync = createSync({
    db: store.db, account: () => ({ status: 'ready', email: 'eu@gmail.com' }),
    drive: () => cloud.drive, dataKey: () => key, meetingDir: id => join(dir, 'meetings', id),
    busy: () => false, recording: () => false,
    prefs: { get: () => ({ enabled: true, audio: true }), set: () => {} },
    changed: () => {},
  })
  return { store, sync, dir }
}
type Computer = ReturnType<typeof computer>

const meeting = (c: Computer, title = 'Planejamento') => c.store.createMeeting({
  title, startedAt: Date.UTC(2026, 4, 2, 13), endedAt: Date.UTC(2026, 4, 2, 14), eventId: null, app: 'Meet', attendees: [], state: 'done',
})
const row = (id: string, extra: Record<string, unknown> = {}) => ({ id, title: 'Forjada', started_at: 1, ended_at: 2, attendees: '[]', state: 'done', ...extra })
const data = (id: string, extra: Record<string, unknown> = {}) => ({ meeting: row(id), notes: null, versions: [], segments: [], folders: [], audio: [], ...extra })
/** a bundle sealed under the account's key, as another computer would send it */
const bundle = (key: Uint8Array, kind: 'm' | 'f', id: string, d: unknown, o: { updatedAt?: number; deleted?: boolean; name?: string } = {}) => {
  const name = o.name ?? `gs1-${kind}-${id}`
  return [name, seal(key, name, gzipSync(Buffer.from(JSON.stringify({ v: 1, kind, id, updatedAt: o.updatedAt ?? Date.now(), deleted: o.deleted ?? false, data: d }))))] as const
}

describe('sync: what a bundle from the Drive folder may do', () => {
  it('a bundle changes only the meeting its file is named for, never the one it names inside', async () => {
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    const mine = meeting(c, 'Minha reunião')
    c.store.setNotes(mine.id, { mine: 'só minhas' })
    await c.sync.run()
    const other = randomUUID()
    cloud.plant(...bundle(key, 'm', other, data(mine.id, { notes: { mine: 'trocadas', enhanced: null, edited: 0, written_with: null } })))
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null })
    expect(c.store.meeting(mine.id)?.title).toBe('Minha reunião')
    expect(c.store.notes(mine.id).mine).toBe('só minhas')
    // what it carried went under the id of its own file
    expect(c.store.meeting(other)?.title).toBe('Forjada')
  })

  it('ids that are not UUIDs are never read, and never become a path', async () => {
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    for (const id of ['..', '../../fora', 'abc', '__proto__', `${randomUUID()}/x`]) cloud.plant(...bundle(key, 'm', id, data(id)))
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null })
    expect(cloud.state.downloads).toEqual([])
    expect(c.store.db.prepare('SELECT COUNT(*) AS n FROM meetings').get()).toMatchObject({ n: 0 })
    expect(existsSync(join(c.dir, 'meetings'))).toBe(false)
  })

  it('a recording is only taken by its own name, track and format, and never written outside the meeting folder', async () => {
    const id = randomUUID()
    const sha = 'a'.repeat(64)
    const ok = { track: 'me', ext: 'ogg', name: audioName(id, 'me', 'ogg'), size: 10, sha256: sha }
    expect(cleanMeeting(id, data(id, { audio: [ok] }))?.audio).toEqual([ok])
    for (const bad of [
      { ...ok, track: '../../../x' }, { ...ok, ext: 'exe' }, { ...ok, ext: 'ogg/../../x' }, { ...ok, name: 'gs1-index' },
      { ...ok, name: audioName(randomUUID(), 'me', 'ogg') }, { ...ok, size: 201 * 1024 * 1024 }, { ...ok, size: -1 }, { ...ok, sha256: 'x' },
    ]) expect(cleanMeeting(id, data(id, { audio: [bad] })), JSON.stringify(bad)).toBeNull()
    expect(cleanMeeting(id, data(id, { audio: [ok, ok] }))).toBeNull()

    // end to end: a forged bundle pointing its recording somewhere else brings nothing in
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    cloud.plant(...bundle(key, 'm', id, data(id, { audio: [{ ...ok, track: '../../escapou' }] })))
    cloud.plant('gs1-a-x', seal(key, 'gs1-a-x', new Uint8Array(10)))
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null })
    expect(c.store.meeting(id)).toBeUndefined()
    expect(readdirSync(c.dir).sort()).toEqual(readdirSync(c.dir).filter(f => f.startsWith('goma.db')).sort())
  })

  it('a recording bigger in the Drive folder than the bundle says is never downloaded', async () => {
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    const id = randomUUID(), name = audioName(id, 'me', 'ogg')
    cloud.plant(...bundle(key, 'm', id, data(id, { audio: [{ track: 'me', ext: 'ogg', name, size: 10, sha256: 'a'.repeat(64) }] })))
    cloud.plant(name, seal(key, name, new Uint8Array(10)), 5 * 1024 * 1024 * 1024)
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null, audioSkipped: 1 })
    expect(cloud.state.downloads).not.toContain(name)
    expect(existsSync(join(c.dir, 'meetings', id, 'me.ogg'))).toBe(false)
  })

  it('a file too large, or one that unzips past the limit, is left out and the rest still syncs', async () => {
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    const huge = randomUUID(), bomb = randomUUID(), good = randomUUID()
    cloud.plant(`gs1-m-${huge}`, new Uint8Array(8), BUNDLE_MAX + 1)
    const name = `gs1-m-${bomb}`
    cloud.plant(name, seal(key, name, gzipSync(Buffer.alloc(BUNDLE_PLAIN_MAX + 1024))))
    cloud.plant(...bundle(key, 'm', good, data(good)))
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null })
    expect(cloud.state.downloads).not.toContain(`gs1-m-${huge}`)
    expect(c.store.meeting(good)?.title).toBe('Forjada')
    expect(c.store.meeting(bomb)).toBeUndefined()
    // refused files are not fetched again while they stay the same
    const before = cloud.state.downloads.length
    await c.sync.run()
    expect(cloud.state.downloads.slice(before).filter(n => n !== 'gs1-index')).toEqual([])
  })

  it('content that is not a meeting is refused whole, and never stops the pass', async () => {
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    const good = randomUUID()
    const bad: unknown[] = [
      null, 'texto', [], data('x', { segments: 'muitas' }), data('x', { segments: [{ track: 'tela', start_ms: 0, end_ms: 1, text: 'a', speaker: null }] }),
      { ...data('x'), meeting: { ...row('x'), attendees: 'não é uma lista' } }, { ...data('x'), meeting: { ...row('x'), state: 'apagada' } },
      { ...data('x'), meeting: { ...row('x'), title: { $ne: 1 } } }, data('x', { folders: [{ folder_id: '../x', added_at: 1 }] }),
      data('x', { notes: { mine: 5, enhanced: null } }), data('x', { versions: [{ enhanced: 'a', created_at: 'ontem', reason: 'replaced', edited: 0 }] }),
    ]
    for (const d of bad) { const id = randomUUID(); expect(cleanMeeting(id, d), JSON.stringify(d)?.slice(0, 80)).toBeNull(); cloud.plant(...bundle(key, 'm', id, d)) }
    cloud.plant(...bundle(key, 'm', good, data(good)))
    // an index that is not one says nothing
    cloud.plant('gs1-index', seal(key, 'gs1-index', gzipSync(Buffer.from(JSON.stringify({ v: 1, items: { __proto__: { polluted: true }, x: 5, 'gs1-m-abc': {} } })))))
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null })
    expect((c.store.db.prepare('SELECT id FROM meetings').all() as Array<{ id: string }>).map(r => r.id)).toEqual([good])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it("this computer's own job columns are never taken from a bundle", async () => {
    const id = randomUUID()
    const clean = cleanMeeting(id, { ...data(id), meeting: row('outra', { transcription_state: 'queued', transcription_pending: 1, last_opened_at: 9, 'title = (SELECT 1); --': 'x' }) })!
    expect(clean.meeting).toEqual({ id, title: 'Forjada', started_at: 1, ended_at: 2, attendees: '[]', state: 'done' })
  })

  it('a meeting that arrives in the Trash, or deleted, starts its 30 days here: nothing from afar empties it at once', async () => {
    const cloud = fakeDrive(), key = newDataKey(), a = computer(cloud, key), b = computer(cloud, key)
    const m1 = meeting(a, 'Uma'), m2 = meeting(a, 'Outra')
    a.store.setNotes(m1.id, { mine: 'importante' }); a.store.setNotes(m2.id, { mine: 'também' })
    await a.sync.run(); await b.sync.run()
    // forged: the first "moved to the Trash" in 1970, the second "deleted" long ago
    const there = exportMeeting(a.store.db, m1.id)!
    cloud.plant(...bundle(key, 'm', m1.id, { ...there, meeting: { ...there.meeting, trashed_at: 1 } }, { updatedAt: Date.now() + 60_000 }))
    cloud.plant(...bundle(key, 'm', m2.id, null, { updatedAt: Date.now() + 60_000, deleted: true }))
    const before = Date.now()
    await b.sync.run()
    for (const id of [m1.id, m2.id]) expect(b.store.meeting(id)?.trashedAt).toBeGreaterThanOrEqual(before)
    expect(b.store.trashedBefore(trashCutoff(Date.now()))).toEqual([])
    expect(b.store.notes(m2.id).mine).toBe('também')
  })

  it('a change dated far in the future is not taken', async () => {
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    const id = randomUUID()
    cloud.plant(...bundle(key, 'm', id, data(id), { updatedAt: Number.MAX_SAFE_INTEGER }))
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null })
    expect(c.store.meeting(id)).toBeUndefined()
  })

  it("a folder's bundle changes only its own tasks, and brings no screenshot reference", async () => {
    const cloud = fakeDrive(), key = newDataKey(), c = computer(cloud, key)
    const mine = c.store.createFolder('Cliente A')
    expect(c.store.saveProjectTask(mine.id, { title: 'Enviar proposta', owner: 'Ana', due: '2026-05-10', meetingId: null, atMs: null } as never)).toBe(true)
    const task = c.store.projectTasks(mine.id)[0]
    await c.sync.run()
    const other = randomUUID(), fresh = randomUUID()
    const t = { title: 'Roubada', owner: '', due: '', status: 'open', source_id: null, at_ms: null, created_at: 1 }
    cloud.plant(...bundle(key, 'f', other, { folder: { id: mine.id, name: 'Forjada', created_at: 1 }, tasks: [{ ...t, id: task.id, folder_id: mine.id }, { ...t, id: fresh, title: 'Nova', snapshot_id: 'qualquer' }] }))
    await c.sync.run()
    expect(c.sync.status()).toMatchObject({ state: 'idle', error: null })
    expect(c.store.folder(mine.id)?.name).toBe('Cliente A')
    expect(c.store.projectTasks(mine.id).map(x => x.title)).toEqual(['Enviar proposta'])
    expect(c.store.projectTasks(other).map(x => x.title)).toEqual(['Nova'])
    expect(c.store.db.prepare('SELECT snapshot_id FROM project_tasks WHERE id = ?').get(fresh)).toMatchObject({ snapshot_id: null })
    expect(cleanFolder(other, { folder: { name: 'x', created_at: 1 }, tasks: [{ ...t, id: '../x' }] })).toBeNull()
    expect(cleanFolder(other, { folder: { name: 'x', created_at: 1 }, tasks: [{ ...t, id: fresh, status: 'apagada' }] })).toBeNull()
  })
})

describe('Drive download with a size limit', () => {
  const drive = (res: () => Response) => new Drive(async () => 'token', (async () => res()) as typeof fetch)
  it('refuses a file that says it is bigger, without reading it', async () => {
    let read = 0
    const body = new ReadableStream<Uint8Array>({ pull(c) { read++; c.enqueue(new Uint8Array(1024)) } })
    await expect(drive(() => new Response(body, { headers: { 'content-length': '5000' } })).download('f', 1000)).rejects.toBeInstanceOf(TooLarge)
    expect(read).toBeLessThan(5)
  })
  it('stops reading a file that turns out bigger than it said', async () => {
    let sent = 0
    const body = new ReadableStream<Uint8Array>({ pull(c) { sent += 1024; c.enqueue(new Uint8Array(1024)) } })
    await expect(drive(() => new Response(body)).download('f', 4096)).rejects.toBeInstanceOf(TooLarge)
    expect(sent).toBeLessThan(64 * 1024)
  })
  it('reads a file within the limit whole', async () => {
    expect(await drive(() => new Response(new Uint8Array([1, 2, 3]))).download('f', 10)).toEqual(new Uint8Array([1, 2, 3]))
    expect(await drive(() => new Response(new Uint8Array([1, 2, 3]))).download('f')).toEqual(new Uint8Array([1, 2, 3]))
  })
})
