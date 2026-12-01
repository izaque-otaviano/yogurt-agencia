import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { authUrl, emailOf, pkce, refresh, SCOPES, signIn, SignInError } from '../src/main/cloud/googleAuth'

const client = { id: 'abc.apps.googleusercontent.com', secret: 'not-really-secret' }
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString('base64url')}.y`

describe('google sign-in', () => {
  it('PKCE challenge is the S256 of the verifier', () => {
    const { verifier, challenge } = pkce()
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
  })
  it('asks for every scope once, offline, with consent', () => {
    const u = new URL(authUrl(client, 'http://127.0.0.1:5000', 'ch', 'st', 'eu@gmail.com'))
    expect(u.searchParams.get('scope')).toBe(SCOPES.join(' '))
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('code_challenge_method')).toBe('S256')
    expect(u.searchParams.get('login_hint')).toBe('eu@gmail.com')
  })
  it('reads the email from the id token', () => expect(emailOf(idToken('eu@gmail.com'))).toBe('eu@gmail.com'))

  const run = (answer: (u: URL) => string, tokenBody: object) => signIn({
    client, timeoutMs: 5000, now: () => 1000,
    openExternal: async (url) => { const u = new URL(url); void fetch(u.searchParams.get('redirect_uri') + answer(u)) },
    fetcher: (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes('oauth2.googleapis.com/token')) {
        const body = new URLSearchParams(String(init?.body))
        expect(body.get('code_verifier')).toBeTruthy()
        return new Response(JSON.stringify(tokenBody), { status: 200 })
      }
      return fetch(input, init)
    }) as typeof fetch,
  })

  it('signs in through the local listener and keeps the refresh token', async () => {
    const tokens = await run(u => `/?code=c1&state=${u.searchParams.get('state')}`,
      { access_token: 'a', expires_in: 3600, refresh_token: 'r', id_token: idToken('eu@gmail.com'), scope: SCOPES.join(' ') })
    expect(tokens).toMatchObject({ access: 'a', refresh: 'r', email: 'eu@gmail.com', expiresAt: 1000 + 3600_000 })
  })
  it('refuses an answer for another request (state) with 400 and keeps waiting for the real one', async () => {
    const statuses: number[] = []
    const tokens = await signIn({
      client, timeoutMs: 5000, now: () => 1000,
      openExternal: async (url) => {
        const u = new URL(url), base = u.searchParams.get('redirect_uri')!
        for (const bad of ['/?code=evil&state=other', '/?code=evil', '/?error=access_denied']) statuses.push((await fetch(base + bad)).status)
        void fetch(`${base}/?code=c1&state=${u.searchParams.get('state')}`)
      },
      fetcher: (async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input).includes('oauth2.googleapis.com/token')) {
          expect(new URLSearchParams(String(init?.body)).get('code')).toBe('c1')
          return new Response(JSON.stringify({ access_token: 'a', expires_in: 3600, refresh_token: 'r', id_token: idToken('eu@gmail.com'), scope: SCOPES.join(' ') }), { status: 200 })
        }
        return fetch(input, init)
      }) as typeof fetch,
    })
    expect(statuses).toEqual([400, 400, 400])
    expect(tokens).toMatchObject({ access: 'a', refresh: 'r' })
  })
  it('a wrong state alone never ends the sign-in: it times out', async () => {
    await expect(signIn({ client, timeoutMs: 300, openExternal: async (url) => { void fetch(new URL(url).searchParams.get('redirect_uri') + '/?code=c1&state=other') } }))
      .rejects.toMatchObject({ reason: 'timeout' })
  })
  it('says cancelled when the person declines', async () => {
    await expect(run(u => `/?error=access_denied&state=${u.searchParams.get('state')}`, {})).rejects.toMatchObject({ reason: 'cancelled' })
  })
  it('needs calendar and Drive both', async () => {
    await expect(run(u => `/?code=c1&state=${u.searchParams.get('state')}`,
      { access_token: 'a', refresh_token: 'r', id_token: idToken('eu@gmail.com'), scope: 'openid email https://www.googleapis.com/auth/drive.appdata' }))
      .rejects.toMatchObject({ reason: 'scopes' })
  })
  it('refresh says revoked when Google no longer accepts the token', async () => {
    const fetcher = (async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })) as unknown as typeof fetch
    await expect(refresh(client, { access: 'a', refresh: 'r', expiresAt: 0, email: 'e', scopes: [] }, fetcher)).rejects.toMatchObject({ message: 'revoked' })
  })
})
