import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createSecretSealer, SecretStorageUnavailable, secureStorageReady, type SafeStorage } from '../src/main/secretStorage'
import { createKeyStore } from '../src/main/cloudAi/keys'
import { createCalendarLinks } from '../src/main/calendarLink'
import { setLanguage } from '../src/shared/i18n'

/** a stand-in for Electron's safeStorage: available or not, and the Linux backend it says it picked */
const storage = (available: boolean, backend?: string): SafeStorage => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from(`enc(${s})`),
  decryptString: (b) => b.toString().replace(/^enc\((.*)\)$/, '$1'),
  ...(backend ? { getSelectedStorageBackend: () => backend } : {}),
})
const dirs: string[] = []
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'goma-secret-')); dirs.push(d); return d }
afterEach(() => { dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })); setLanguage('en') })

describe('secrets are saved only when the system keychain really encrypts them', () => {
  it('a real keychain seals and opens, as before', () => {
    for (const s of [storage(true), storage(true, 'gnome_libsecret'), storage(true, 'kwallet5')]) {
      expect(secureStorageReady(s)).toBe(true)
      const { seal, open } = createSecretSealer(s)
      expect(seal('gsk_secret')).toMatch(/^k:/)
      expect(open(seal('gsk_secret'))).toBe('gsk_secret')
    }
  })
  it("no keychain, or Linux's basic_text: refuses, in the person's language, and writes nothing", () => {
    for (const s of [storage(false), storage(true, 'basic_text')]) {
      expect(secureStorageReady(s)).toBe(false)
      expect(() => createSecretSealer(s).seal('gsk_secret')).toThrow(SecretStorageUnavailable)
    }
    setLanguage('pt-BR')
    expect(() => createSecretSealer(storage(false)).seal('x')).toThrow(/Não foi possível guardar com segurança/)
  })
  it('still opens what older versions saved scrambled, and lenient (fake mode) keeps the old fallback', () => {
    const { open } = createSecretSealer(storage(false))
    expect(open(`b:${Buffer.from('old-key').toString('base64')}`)).toBe('old-key')
    expect(open('p:plain')).toBe('plain')
    expect(createSecretSealer(storage(false), { lenient: true }).seal('k')).toBe(`b:${Buffer.from('k').toString('base64')}`)
  })
  it('an AI key is not written to ai-keys.json without a keychain', () => {
    const file = join(dir(), 'ai-keys.json')
    const keys = createKeyStore({ file, ...createSecretSealer(storage(true, 'basic_text')) })
    expect(() => keys.set('groq', 'gsk_secret')).toThrow(SecretStorageUnavailable)
    expect(keys.has('groq')).toBe(false)
    expect(() => readFileSync(file)).toThrow()
  })
  it('a calendar address is not saved without a keychain: the form says why', async () => {
    const file = join(dir(), 'settings.json')
    const links = createCalendarLinks({ file, get: async () => 'BEGIN:VCALENDAR\nVERSION:2.0\nX-WR-CALNAME:Work\nEND:VCALENDAR\n', ...createSecretSealer(storage(false)) })
    expect(await links.add('https://example.com/private-abc.ics')).toEqual({ ok: false, error: 'no-keychain' })
    expect(links.list()).toEqual([])
  })
})
