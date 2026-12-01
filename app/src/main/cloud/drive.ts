// The app's hidden folder in Google Drive (appDataFolder): only this app's sign-in can see it, it doesn't show
// in the person's Drive, and the app can't see their other files. Every file here is sealed (envelope.ts).
type Fetch = typeof fetch
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
/** Google's limit for one multipart upload */
const MULTIPART_MAX = 5 * 1024 * 1024

export type DriveFile = { id: string; name: string; size: number; modifiedTime: string }

/** a file bigger than the caller is ready to read */
export class TooLarge extends Error { constructor() { super('drive: file too large') } }

export class Drive {
  constructor(private token: () => Promise<string>, private fetcher: Fetch = fetch) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetcher(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${await this.token()}` } })
      // Google asks clients to back off on 429 and 5xx; three tries, 1 s then 2 s
      if ((res.status === 429 || res.status >= 500) && attempt < 2) { await new Promise(r => setTimeout(r, 1000 * 2 ** attempt)); continue }
      if (!res.ok) throw new Error(`drive: ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`)
      return res
    }
  }

  /** Every file whose name starts with prefix (all pages) */
  async list(prefix = ''): Promise<DriveFile[]> {
    const out: DriveFile[] = []
    let page = ''
    do {
      const q = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,size,modifiedTime)',
        ...(prefix ? { q: `name contains '${prefix.replace(/'/g, "\\'")}'` } : {}), ...(page ? { pageToken: page } : {}) })
      const json = await (await this.call(`${API}/files?${q}`)).json() as { nextPageToken?: string; files: Array<DriveFile & { size?: string }> }
      out.push(...json.files.filter(f => f.name.startsWith(prefix)).map(f => ({ ...f, size: Number(f.size ?? 0) })))
      page = json.nextPageToken ?? ''
    } while (page)
    return out
  }

  /** max: a file bigger than this is refused (TooLarge) as soon as it shows, never read whole into memory */
  async download(id: string, max = Infinity): Promise<Uint8Array> {
    const res = await this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`)
    if (max === Infinity || !res.body) {
      const all = new Uint8Array(await res.arrayBuffer())
      if (all.length > max) throw new TooLarge()
      return all
    }
    if (Number(res.headers.get('content-length') ?? 0) > max) { await res.body.cancel().catch(() => {}); throw new TooLarge() }
    const reader = res.body.getReader(), chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > max) { await reader.cancel().catch(() => {}); throw new TooLarge() }
      chunks.push(value)
    }
    const out = new Uint8Array(total)
    let at = 0
    for (const c of chunks) { out.set(c, at); at += c.length }
    return out
  }

  /** Creates the file, or replaces its content when id is given */
  async upload(name: string, bytes: Uint8Array, id?: string): Promise<string> {
    return (await this.save(name, bytes, id)).id
  }

  /**
   * upload, answering with the file's id and Drive's modifiedTime (sync remembers it to tell its own uploads apart).
   * Up to 5 MB in one multipart request; bigger files (audio) in a resumable session, as Google asks.
   */
  async save(name: string, bytes: Uint8Array, id?: string): Promise<{ id: string; modifiedTime: string }> {
    const meta = JSON.stringify(id ? {} : { name, parents: ['appDataFolder'] })
    const target = id ? `/files/${encodeURIComponent(id)}` : '/files'
    const method = id ? 'PATCH' : 'POST'
    if (bytes.length > MULTIPART_MAX) {
      const start = await this.call(`${UPLOAD}${target}?uploadType=resumable&fields=id,modifiedTime`, { method,
        headers: { 'content-type': 'application/json; charset=utf-8', 'x-upload-content-type': 'application/octet-stream', 'x-upload-content-length': String(bytes.length) }, body: meta })
      const session = start.headers.get('location')
      // the session address Google gives back is on its own upload host; anything else is not followed
      if (!session || !session.startsWith(`${UPLOAD}/`)) throw new Error('drive: no upload session')
      const res = await this.call(session, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: new Blob([new Uint8Array(bytes)]) })
      return await res.json() as { id: string; modifiedTime: string }
    }
    const boundary = `yogurt${Math.random().toString(36).slice(2)}`
    const body = new Blob([`--${boundary}\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`,
      new Uint8Array(bytes), `\r\n--${boundary}--`])
    const res = await this.call(`${UPLOAD}${target}?uploadType=multipart&fields=id,modifiedTime`, { method, headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body })
    return await res.json() as { id: string; modifiedTime: string }
  }

  async remove(id: string): Promise<void> {
    await this.call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }
}
