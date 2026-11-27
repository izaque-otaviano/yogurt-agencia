// The app's hidden folder in Google Drive (appDataFolder): only this app's sign-in can see it, it doesn't show
// in the person's Drive, and the app can't see their other files. Every file here is sealed (envelope.ts).
type Fetch = typeof fetch
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

export type DriveFile = { id: string; name: string; size: number; modifiedTime: string }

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

  async download(id: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).arrayBuffer())
  }

  /** Creates the file, or replaces its content when id is given */
  async upload(name: string, bytes: Uint8Array, id?: string): Promise<string> {
    const boundary = `yogurt${Math.random().toString(36).slice(2)}`
    const meta = JSON.stringify(id ? {} : { name, parents: ['appDataFolder'] })
    const body = new Blob([`--${boundary}\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`,
      new Uint8Array(bytes), `\r\n--${boundary}--`])
    const url = id ? `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=multipart&fields=id` : `${UPLOAD}/files?uploadType=multipart&fields=id`
    const res = await this.call(url, { method: id ? 'PATCH' : 'POST', headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body })
    return (await res.json() as { id: string }).id
  }

  async remove(id: string): Promise<void> {
    await this.call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }
}
