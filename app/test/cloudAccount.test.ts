import { describe, expect, it, beforeAll } from 'vitest'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccount } from '../src/main/cloud/account'
import { ready } from '../src/main/cloud/envelope'
import { SecretStorageUnavailable } from '../src/main/secretStorage'

beforeAll(async () => { await ready() })

const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString('base64url')}.y`
const SCOPES = 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/drive.appdata'

/** A pretend Google: token endpoint, and a Drive app folder shared by every "computer" */
function google(folder: Map<string, { id: string; bytes: Uint8Array }>) {
  let n = 0
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'a', expires_in: 3600, refresh_token: 'r', id_token: idToken('eu@gmail.com'), scope: SCOPES })
    if (url.includes('oauth2.googleapis.com/revoke')) return new Response('')
    if (url.includes('/upload/drive/v3/files')) {
      const body = new Uint8Array(await new Response(init?.body).arrayBuffer())
      const text = new TextDecoder('latin1').decode(body)
      const name = /"name":"([^"]+)"/.exec(text)?.[1] ?? 'x'
      const start = text.indexOf('octet-stream\r\n\r\n') + 'octet-stream\r\n\r\n'.length, end = text.lastIndexOf('\r\n--')
      const id = `f${++n}`
      folder.set(name, { id, bytes: body.slice(start, end) })
      return Response.json({ id })
    }
    if (url.includes('alt=media')) {
      const f = [...folder.values()].find(x => url.includes(`/files/${x.id}?`))
      return new Response(f!.bytes.slice())
    }
    if (url.includes('/drive/v3/files')) return Response.json({ files: [...folder].map(([name, f]) => ({ id: f.id, name, size: String(f.bytes.length), modifiedTime: 't' })) })
    if (url.startsWith('http://127.0.0.1')) return fetch(input, init)
    throw new Error('unexpected ' + url)
  }) as typeof fetch
}

const computer = (folder: Map<string, { id: string; bytes: Uint8Array }>, file = join(mkdtempSync(join(tmpdir(), 'acct-')), 'account.json')) => createAccount({
  file,
  client: { id: 'id', secret: 's' },
  seal: s => 'sealed:' + Buffer.from(s).toString('base64'), open: s => Buffer.from(s.slice(7), 'base64').toString(),
  // the browser: answers Google's page with a code for the request's own state
  openExternal: async (u) => { const url = new URL(u); void fetch(`${url.searchParams.get('redirect_uri')}/?code=c&state=${url.searchParams.get('state')}`) },
  changed: () => {}, fetcher: google(folder),
})

describe('Google account and recovery key', () => {
  it('the first computer makes the keys; another one needs the recovery key and gets the same data key', async () => {
    const folder = new Map()
    const first = computer(folder)
    expect(first.status()).toEqual({ status: 'signed-out', configured: true })
    const signedIn = await first.signIn()
    expect(signedIn).toMatchObject({ ok: true, status: { status: 'ready', email: 'eu@gmail.com' } })
    const key = (signedIn as { recoveryKey: string }).recoveryKey
    expect(key).toMatch(/^(\w{4}-){6}\w{4}$/)
    expect(first.recoveryKey()).toBe(key)
    expect(folder.has('keyring')).toBe(true)

    const second = computer(folder)
    expect(await second.signIn()).toMatchObject({ ok: true, status: { status: 'needs-key' } })
    expect(await second.enterKey('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA')).toMatchObject({ ok: false })
    expect(await second.enterKey(key.toLowerCase())).toEqual({ ok: true })
    expect(second.status().status).toBe('ready')
    expect(second.dataKey()).toEqual(first.dataKey())
  })
  it('keeps nothing readable on disk: tokens and keys are sealed', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'acct-')), 'account.json')
    const a = computer(new Map(), file)
    const key = (await a.signIn() as { recoveryKey: string }).recoveryKey
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('eu@gmail.com')
    for (const plain of ['"refresh":"r"', key]) expect(text).not.toContain(plain)
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['dataKey', 'email', 'recovery', 'tokens'])
  })
  it('no system keychain: sign-in saves no tokens and says why', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'acct-')), 'account.json')
    const a = createAccount({
      file, client: { id: 'id', secret: 's' },
      seal: () => { throw new SecretStorageUnavailable() }, open: s => s,
      openExternal: async (u) => { const url = new URL(u); void fetch(`${url.searchParams.get('redirect_uri')}/?code=c&state=${url.searchParams.get('state')}`) },
      changed: () => {}, fetcher: google(new Map()),
    })
    expect(await a.signIn()).toEqual({ ok: false, error: 'no-keychain' })
    expect(existsSync(file)).toBe(false)
    expect(a.status().status).toBe('signed-out')
  })
  it('signing out forgets the account here', async () => {
    const a = computer(new Map())
    await a.signIn(); await a.signOut()
    expect(a.status().status).toBe('signed-out')
  })
})
