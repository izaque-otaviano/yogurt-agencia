// The Google account behind sync: who is signed in, their tokens, the recovery key and the data key, kept on this
// computer sealed by the system keychain (account.json holds only sealed values and the email).
//
// First computer:  sign in → no keyring in the Drive folder → a new data key and recovery key; the keyring is
//                  uploaded and the recovery key shown once.
// Another one:     sign in → a keyring is there → "needs-key" until the recovery key is typed; it unwraps the data key.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { RawEvent } from '../calendarLink/ics'
import type { CalendarSource } from '../calendar'
import { Drive } from './drive'
import { KEYRING, newDataKey, ready as cryptoReady, unwrapDataKey, wrapDataKey } from './envelope'
import { GoogleCalendarError, googleCalendarList, googleEvents, type GoogleCalendar, type GoogleEvent, type GoogleListError } from './googleCalendar'
import { refresh, revoke, signIn, SignInError, type GoogleClient, type Tokens } from './googleAuth'
import { SecretStorageUnavailable } from '../secretStorage'
import { formatRecoveryKey, newRecoveryKey, parseRecoveryKey } from './recoveryKey'

export type AccountStatus =
  | { status: 'signed-out'; configured: boolean }
  | { status: 'needs-key'; email: string }
  | { status: 'ready'; email: string; syncedAt: number | null }

export type SignInResult =
  | { ok: true; status: AccountStatus; recoveryKey?: string }
  /** no-keychain: this computer can't keep the Google tokens encrypted (secretStorage.ts), so nothing was saved */
  | { ok: false; error: 'not-configured' | 'cancelled' | 'scopes' | 'timeout' | 'failed' | 'offline' | 'no-keychain' }

export type KeyResult = { ok: true } | { ok: false; error: 'length' | 'typo' | 'wrong-key' | 'offline' | 'no-keychain' }

type Stored = { email: string; tokens: string; recovery?: string; dataKey?: string; syncedAt?: number }

export function createAccount(d: {
  file: string
  client: GoogleClient | null
  seal: (plain: string) => string
  open: (sealed: string) => string
  openExternal: (url: string) => Promise<void>
  changed: () => void
  fetcher?: typeof fetch
  now?: () => number
  /** Google calendars unticked at Google that the person turned on in Settings (settings.shownCalendarIds) */
  shownCalendars?: () => string[]
}) {
  const now = d.now ?? Date.now
  const fetcher = d.fetcher ?? fetch
  const read = (): Stored | null => { try { return existsSync(d.file) ? JSON.parse(readFileSync(d.file, 'utf8')) as Stored : null } catch { return null } }
  const write = (s: Stored | null) => { if (s) writeFileSync(d.file, JSON.stringify(s), { mode: 0o600 }); else rmSync(d.file, { force: true }); d.changed() }
  let tokens: Tokens | null = null

  const loadTokens = (s: Stored): Tokens => (tokens ??= JSON.parse(d.open(s.tokens)) as Tokens)

  /** A valid access token, refreshed a minute before it expires */
  async function accessToken(): Promise<string> {
    const s = read()
    if (!s || !d.client) throw new Error('account: signed out')
    let t = loadTokens(s)
    if (t.expiresAt - 60_000 < now()) {
      try { t = await refresh(d.client, t, fetcher, now) } catch (e) {
        // signed out at Google (or the access removed in the Google account): sign out here too
        if (e instanceof SignInError) { tokens = null; write(null) }
        throw e
      }
      tokens = t
      // no system keychain any more: the fresh token is used from memory, never written down unencrypted
      try { write({ ...read()!, tokens: d.seal(JSON.stringify(t)) }) } catch (e) { if (!(e instanceof SecretStorageUnavailable)) throw e }
    }
    return t.access
  }
  const drive = () => new Drive(accessToken, fetcher)

  function status(): AccountStatus {
    const s = read()
    if (!s) return { status: 'signed-out', configured: !!d.client }
    if (!s.dataKey) return { status: 'needs-key', email: s.email }
    return { status: 'ready', email: s.email, syncedAt: s.syncedAt ?? null }
  }

  let calendarCache: { at: number; from: number; to: number; ids: string; events: GoogleEvent[] } | null = null
  let listCache: { at: number; email: string; calendars: GoogleCalendar[] } | null = null
  let listError: GoogleListError | null = null
  /** what stopped the list: no internet, the access gone (signed out at Google, or the token refused), or Google said no */
  const classify = (e: unknown): GoogleListError =>
    e instanceof GoogleCalendarError ? e.kind : e instanceof SignInError || (e instanceof Error && /signed out/.test(e.message)) ? 'expired'
      : e instanceof TypeError || (e instanceof Error && /fetch|network|ENOTFOUND|ECONN|ETIMEDOUT|abort/i.test(e.message)) ? 'offline' : 'failed'
  /** the account's calendars, read again once older than maxAge; the last list (or null) when Google can't be reached */
  async function googleCalendars(s: Stored, maxAge = 5 * 60_000): Promise<GoogleCalendar[] | null> {
    const c = listCache
    if (c && c.email === s.email && now() - c.at < maxAge) return c.calendars
    try {
      const calendars = await googleCalendarList(accessToken, fetcher)
      listCache = { at: now(), email: s.email, calendars }
      listError = null
      return calendars
    } catch (e) {
      listError = classify(e)
      console.warn(`GOOGLE calendar list unavailable: ${listError}`)
      return c && c.email === s.email ? c.calendars : null
    }
  }
  /** each Google calendar's id among Goma's calendars; google:<email> alone is the whole account (older settings) */
  const sourceId = (email: string, calendarId: string) => `google:${email}:${calendarId}`

  return {
    status,
    accessToken,
    drive,
    /** the data key that seals sync files; null until the recovery key opened it on this computer */
    dataKey(): Uint8Array | null {
      const s = read()
      return s?.dataKey ? new Uint8Array(Buffer.from(d.open(s.dataKey), 'base64')) : null
    },
    markSynced() { const s = read(); if (s) write({ ...s, syncedAt: now() }) },

    async signIn(): Promise<SignInResult> {
      if (!d.client) return { ok: false, error: 'not-configured' }
      let t: Tokens
      try { t = await signIn({ client: d.client, openExternal: d.openExternal, fetcher, now }) } catch (e) {
        return { ok: false, error: e instanceof SignInError ? e.reason : 'offline' }
      }
      let sealed: string
      try { sealed = d.seal(JSON.stringify(t)) } catch (e) {
        if (e instanceof SecretStorageUnavailable) return { ok: false, error: 'no-keychain' }
        throw e
      }
      tokens = t; listCache = null; listError = null; calendarCache = null
      write({ email: t.email, tokens: sealed })
      try {
        await cryptoReady()
        const keyring = (await drive().list(KEYRING)).find(f => f.name === KEYRING)
        if (keyring) return { ok: true, status: status() }
        // the first computer on this account: make the keys
        const recovery = newRecoveryKey(), dataKey = newDataKey()
        await drive().upload(KEYRING, wrapDataKey(recovery.secret, t.email, dataKey))
        write({ ...read()!, recovery: d.seal(recovery.text), dataKey: d.seal(Buffer.from(dataKey).toString('base64')) })
        return { ok: true, status: status(), recoveryKey: recovery.text }
      } catch {
        return { ok: true, status: status() }
      }
    },

    /** Another computer: the recovery key typed in opens the data key from the Drive keyring */
    async enterKey(typed: string): Promise<KeyResult> {
      const s = read()
      if (!s) return { ok: false, error: 'wrong-key' }
      const parsed = parseRecoveryKey(typed)
      if ('error' in parsed) return { ok: false, error: parsed.error }
      await cryptoReady()
      let keyring: Uint8Array
      try {
        const f = (await drive().list(KEYRING)).find(x => x.name === KEYRING)
        if (!f) return { ok: false, error: 'wrong-key' }
        keyring = await drive().download(f.id)
      } catch { return { ok: false, error: 'offline' } }
      let dataKey: Uint8Array
      try { dataKey = unwrapDataKey(parsed.secret, s.email, keyring) } catch { return { ok: false, error: 'wrong-key' } }
      try { write({ ...s, recovery: d.seal(formatRecoveryKey(parsed.secret)), dataKey: d.seal(Buffer.from(dataKey).toString('base64')) }) } catch (e) {
        if (e instanceof SecretStorageUnavailable) return { ok: false, error: 'no-keychain' }
        throw e
      }
      return { ok: true }
    },

    /** The recovery key, to show again in Settings (only on a computer that has it) */
    recoveryKey(): string | null {
      const s = read()
      return s?.recovery ? d.open(s.recovery) : null
    },

    async signOut(): Promise<void> {
      const s = read()
      if (s) { try { await revoke(loadTokens(s), fetcher) } catch { /* offline: the local copy goes anyway */ } }
      tokens = null; calendarCache = null; listCache = null; listError = null
      write(null)
    },

    /** Google Calendar as a calendar source next to the Mac's and the links (calendar.ts): one per calendar on the account */
    calendar: {
      status: (): 'granted' | 'notDetermined' => (read() ? 'granted' : 'notDetermined'),
      /** why the account's calendars couldn't be listed last time (null: they could, or no account) */
      error: (): GoogleListError | null => listError,
      async calendars(): Promise<CalendarSource[]> {
        const s = read()
        if (!s) return []
        // Settings reads the list again when it opens (a calendar added at Google shows up), at most once a minute
        const list = await googleCalendars(s, 60_000)
        // Google can't be reached and nothing is known yet: the account as one calendar, so it can still be turned off
        if (!list) return [{ id: `google:${s.email}`, name: `Google · ${s.email}`, source: 'Google' }]
        return list.map(c => ({ id: sourceId(s.email, c.id), name: c.name, source: `Google · ${s.email}`, ...(c.color ? { color: c.color } : {}), ...(c.selected ? {} : { defaultHidden: true }) }))
      },
      async events(fromMs: number, toMs: number, unavailable?: string[], hidden: string[] = []): Promise<RawEvent[]> {
        const s = read()
        if (!s || hidden.includes(`google:${s.email}`)) return []
        const shown = d.shownCalendars?.() ?? []
        const list = await googleCalendars(s)
        const chosen = list?.filter(c => {
          const id = sourceId(s.email, c.id)
          return !hidden.includes(id) && (c.selected || shown.includes(id))
        })
        const ids = chosen ? chosen.map(c => c.id).sort().join('\n') : null
        let events: GoogleEvent[]
        const c = calendarCache
        if (c && (ids === null || c.ids === ids) && now() - c.at < 5 * 60_000 && c.from <= fromMs && c.to >= toMs) events = c.events
        else if (!chosen) { unavailable?.push('Google'); events = c?.events ?? [] }
        else {
          try {
            // a week either side, so scrolling the agenda doesn't ask Google again each time
            const from = fromMs - 7 * 86_400_000, to = toMs + 7 * 86_400_000
            events = await googleEvents(accessToken, from, to, fetcher, chosen)
            calendarCache = { at: now(), from, to, ids: ids!, events }
          } catch { unavailable?.push('Google'); events = c && c.ids === ids ? c.events : [] }
        }
        return events.filter(e => !e.allDay && e.end > fromMs && e.start < toMs).map(e => ({
          id: `google:${e.calendarId}:${e.id}`, externalId: e.id, title: e.title,
          start: new Date(e.start).toISOString(), end: new Date(e.end).toISOString(),
          attendees: e.attendees.map(a => ({ name: a.name || null, email: a.email })),
          url: e.meetUrl, location: null, notes: null, ...(e.declined ? { declined: true } : {}),
          calendarId: sourceId(s.email, e.calendarId), calendar: e.calendarName, calendarSource: 'Google', me: s.email,
        }))
      },
    },
  }
}
export type Account = ReturnType<typeof createAccount>

/** The OAuth client baked in at build time (GitHub secrets GOOGLE_CLIENT_ID/SECRET), or from the environment in dev */
export function googleClient(env: Record<string, string | undefined>, baked: { id?: string; secret?: string }): GoogleClient | null {
  const id = baked.id || env.GOOGLE_CLIENT_ID, secret = baked.secret || env.GOOGLE_CLIENT_SECRET
  return id && secret ? { id, secret } : null
}
