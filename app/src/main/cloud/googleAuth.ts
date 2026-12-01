// Sign in with Google for a desktop app: the system browser opens Google's own page, Google sends the answer back
// to a one-time listener on 127.0.0.1, and PKCE proves the answer belongs to this request
// (https://developers.google.com/identity/protocols/oauth2/native-app). The app never sees the Google password.
// One consent screen asks for everything sync needs: who you are, your calendars (read only) and the app's own
// hidden folder in your Drive (drive.appdata: the app can't see any of your other Drive files).
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'

export const SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
]
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const TOKEN_URL = 'https://oauth2.googleapis.com/token'

export type GoogleClient = { id: string; secret: string }
export type Tokens = { access: string; expiresAt: number; refresh: string; email: string; scopes: string[] }
type Fetch = typeof fetch

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function pkce(): { verifier: string; challenge: string } {
  const verifier = b64url(randomBytes(48))
  return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) }
}

export function authUrl(client: GoogleClient, redirect: string, challenge: string, state: string, hint?: string): string {
  const q = new URLSearchParams({
    client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '),
    code_challenge: challenge, code_challenge_method: 'S256', state,
    // offline + consent: a refresh token, so the app stays signed in
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true',
  })
  if (hint) q.set('login_hint', hint)
  return `${AUTH_URL}?${q}`
}

/** The email in Google's id_token. It came straight from Google over TLS in the token answer, so it isn't re-verified */
export function emailOf(idToken: string): string {
  const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'))
  if (typeof payload.email !== 'string' || payload.email_verified === false) throw new Error('google: no verified email')
  return payload.email
}

async function token(fetcher: Fetch, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetcher(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
  const json = await res.json().catch(() => ({})) as Record<string, unknown>
  if (!res.ok) throw new Error(`google token: ${res.status} ${String(json.error ?? '')}`)
  return json
}

export class SignInError extends Error {
  constructor(public reason: 'cancelled' | 'scopes' | 'timeout' | 'failed', message: string) { super(message) }
}

/** The page the browser shows after Google answers */
const page = (ok: boolean) => `<!doctype html><meta charset="utf-8"><title>Goma</title>
<body style="font:15px/1.5 -apple-system,system-ui,sans-serif;display:grid;place-items:center;height:90vh;color:#211B26;background:#FBF7FA">
<div style="text-align:center"><h1 style="font-size:20px">${ok ? 'Pronto, você entrou.' : 'Não deu para entrar.'}</h1>
<p>${ok ? 'Pode fechar esta aba e voltar para o Goma.' : 'Volte para o Goma e tente de novo.'}</p></div>`

/**
 * Opens Google's sign-in in the browser and waits (up to 5 minutes) for the answer.
 * openExternal is Electron's shell.openExternal; fetcher is fetch (both injected for tests).
 */
export async function signIn(o: { client: GoogleClient; openExternal: (url: string) => Promise<void>; fetcher?: Fetch; hint?: string; timeoutMs?: number; now?: () => number }): Promise<Tokens> {
  const fetcher = o.fetcher ?? fetch, now = o.now ?? Date.now
  const { verifier, challenge } = pkce()
  const state = b64url(randomBytes(16))
  let server: Server | undefined
  try {
    const code = await new Promise<{ code: string; redirect: string }>((resolve, reject) => {
      let redirect = ''
      server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        if (url.pathname !== '/') { res.writeHead(404).end(); return }
        // an answer without this sign-in's state is not Google's answer to it (another page, or someone guessing the
        // port): refused, and the listener keeps waiting for the real one instead of ending the sign-in
        if (url.searchParams.get('state') !== state) { res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('Bad request'); return }
        const error = url.searchParams.get('error'), got = url.searchParams.get('code')
        const good = !error && !!got
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(good))
        if (good) resolve({ code: got!, redirect })
        else reject(new SignInError(error === 'access_denied' ? 'cancelled' : 'failed', `google sign-in: ${error ?? 'bad answer'}`))
      })
      server.on('error', reject)
      server.listen(0, '127.0.0.1', () => {
        const address = server!.address()
        if (!address || typeof address === 'string') { reject(new SignInError('failed', 'no port')); return }
        redirect = `http://127.0.0.1:${address.port}`
        o.openExternal(authUrl(o.client, redirect, challenge, state, o.hint)).catch(reject)
      })
      setTimeout(() => reject(new SignInError('timeout', 'google sign-in: no answer in time')), o.timeoutMs ?? 5 * 60_000).unref?.()
    })
    const t = await token(fetcher, { client_id: o.client.id, client_secret: o.client.secret, code: code.code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: code.redirect })
    const scopes = String(t.scope ?? '').split(' ').filter(Boolean)
    // the consent screen lets people untick boxes: sync needs the calendar and the app folder both
    if (!SCOPES.slice(2).every(s => scopes.includes(s))) throw new SignInError('scopes', 'google sign-in: calendar or Drive not allowed')
    if (typeof t.refresh_token !== 'string') throw new SignInError('failed', 'google sign-in: no refresh token')
    return { access: String(t.access_token), expiresAt: now() + Number(t.expires_in ?? 3600) * 1000, refresh: t.refresh_token, email: emailOf(String(t.id_token ?? '')), scopes }
  } finally {
    server?.close()
  }
}

/** A fresh access token from the refresh token; throws 'revoked' when Google no longer accepts it (signed out there) */
export async function refresh(client: GoogleClient, tokens: Tokens, fetcher: Fetch = fetch, now = Date.now): Promise<Tokens> {
  try {
    const t = await token(fetcher, { client_id: client.id, client_secret: client.secret, refresh_token: tokens.refresh, grant_type: 'refresh_token' })
    return { ...tokens, access: String(t.access_token), expiresAt: now() + Number(t.expires_in ?? 3600) * 1000 }
  } catch (e) {
    if (String(e).includes('invalid_grant')) throw new SignInError('failed', 'revoked')
    throw e
  }
}

/** Signs out at Google too, so the refresh token stops working everywhere */
export async function revoke(tokens: Tokens, fetcher: Fetch = fetch): Promise<void> {
  await fetcher(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokens.refresh)}`, { method: 'POST' }).catch(() => {})
}
