import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, fn: (...args: unknown[]) => unknown) => handlers.set(channel, fn) } }))
import { hookAiSettings } from '../src/main/cloudAi/ipc'
import { createKeyStore } from '../src/main/cloudAi/keys'
import { SecretStorageUnavailable } from '../src/main/secretStorage'

let dir = ''
beforeEach(() => { handlers.clear(); dir = mkdtempSync(join(tmpdir(), 'goma-ai-ipc-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function rig(seal: (s: string) => string = (s) => `sealed:${s}`) {
  const keys = createKeyStore({ file: join(dir, 'ai-keys.json'), seal, open: (s) => s.replace(/^sealed:/, '') })
  hookAiSettings({
    file: join(dir, 'settings.json'), keys, windows: () => [],
    budget: { view: () => undefined } as never,
    setup: () => ({ localModels: async () => null }) as never,
  })
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args) as Promise<any>
  return { keys, call }
}

describe('a custom provider key stays with the server it was typed for', () => {
  it('changing the base URL to another host forgets the key; the same host keeps it', async () => {
    const { keys, call } = rig()
    const made = await call('ai:save-provider', { name: 'Meu servidor', baseUrl: 'https://api.example.com/v1' })
    expect(made).toMatchObject({ ok: true })
    await call('ai:save-key', made.id, 'sk-secret')
    expect(keys.get(made.id)).toBe('sk-secret')
    // same host, another path or name: still the same server
    await call('ai:save-provider', { id: made.id, name: 'Renomeado', baseUrl: 'https://api.example.com/v2' })
    expect(keys.get(made.id)).toBe('sk-secret')
    // another host: the key must be typed again
    await call('ai:save-provider', { id: made.id, name: 'Renomeado', baseUrl: 'https://evil.example.net/v1' })
    expect(keys.get(made.id)).toBeNull()
    expect((await call('ai:get')).keys[made.id]).toBeUndefined()
  })
  it('a new provider never touches another provider’s key', async () => {
    const { keys, call } = rig()
    const a = await call('ai:save-provider', { name: 'A', baseUrl: 'https://a.example.com/v1' })
    await call('ai:save-key', a.id, 'sk-a')
    await call('ai:save-provider', { name: 'B', baseUrl: 'https://b.example.com/v1' })
    expect(keys.get(a.id)).toBe('sk-a')
  })
})

describe('no system keychain', () => {
  it('ai:save-key saves nothing and says why', async () => {
    const { keys, call } = rig(() => { throw new SecretStorageUnavailable() })
    const v = await call('ai:save-key', 'groq', 'gsk_secret')
    expect(v.keyError).toMatch(/keychain|cofre/)
    expect(v.keys.groq).toBeUndefined()
    expect(keys.has('groq')).toBe(false)
  })
})
