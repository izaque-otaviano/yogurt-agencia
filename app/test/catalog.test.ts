import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as catalog from '../src/main/catalog'
import bundled from '../../catalog/catalog.json'
import licenses from '../../catalog/licenses.json'

describe('the catalog', () => {
  it('is the one in this build: nothing is fetched at launch (new models come with app updates)', () => {
    expect(Object.keys(catalog).sort()).toEqual(['loadCatalog'])
    const cat = catalog.loadCatalog({ bundled, licenses })
    expect(cat.models).toHaveLength(bundled.models.length)
    expect(cat.asr.length).toBeGreaterThan(0)
  })
  it('a broken bundled catalog is a clear error', () => {
    expect(() => catalog.loadCatalog({ bundled: { version: 1, models: [] }, licenses })).toThrow(/Bundled catalog is invalid/)
  })
})

/** every file under a folder */
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))

describe('network destinations', () => {
  it('only approved modules can make network requests', () => {
    const src = join(__dirname, '../src')
    // files allowed to make requests: model downloads from the catalog's pinned URLs, whisper-server on 127.0.0.1
    // and the person's own calendar link (Windows and Linux), straight from this computer to their calendar provider
    // Goma: the Google account the person signs in to (sign-in, their Calendar, the app's own Drive folder)
    const google = ['main/cloud/account.ts', 'main/cloud/drive.ts', 'main/cloud/googleAuth.ts', 'main/cloud/googleCalendar.ts']
    // and Goma's own releases page, read by the Mac's update check (updates.ts, api.github.com only)
    const allowed = new Set(['main/downloader.ts', 'main/asr/server.ts', 'main/asr/transcribe.ts', 'main/calendarLink/get.ts', 'main/updates.ts', 'main/cloudAi/openaiCompat.ts', 'main/cloudAi/xai.ts', 'main/cloudAi/assemblyai.ts', ...google])
    const calls = files(src).filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => /(?<![.\w]|async )fetch\(|(\?\?|=) fetch\b|net\.request|from 'node:https?'|require\('https?'\)|new WebSocket|XMLHttpRequest|raw\.githubusercontent/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(src.length + 1).replaceAll('\\', '/'))
      // the home list pages through its own IPC call named fetch
      .filter((f) => f !== 'renderer/src/paging.ts')
    expect(calls.filter((f) => !allowed.has(f))).toEqual([])
    // and those Google files only ever name Google's own addresses
    const hosts = google.flatMap((f) => [...readFileSync(join(src, f), 'utf8').matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]))
    expect(hosts.filter((h) => !/^(accounts\.google\.com|oauth2\.googleapis\.com|www\.googleapis\.com|developers\.google\.com)$/.test(h))).toEqual([])
    // cloud AI (Settings → AI models, off unless chosen): the client names no host of its own, it calls the provider the
    // person picked; the built-in providers are Groq and xAI, including xAI speech-to-text.
    expect([...readFileSync(join(src, 'main/cloudAi/openaiCompat.ts'), 'utf8').matchAll(/https?:\/\/([a-z0-9.-]+)/g)].map((m) => m[1])).toEqual([])
    expect([...readFileSync(join(src, 'main/cloudAi/xai.ts'), 'utf8').matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1])).toEqual(['docs.x.ai'])
    expect([...readFileSync(join(src, 'shared/aiProviders.ts'), 'utf8').matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1])).toEqual(['api.groq.com', 'api.x.ai', 'api.assemblyai.com', 'llm-gateway.assemblyai.com'])
    // AssemblyAI (a preset of a custom provider, filled in only when the person picks it): its client names no host either
    expect([...readFileSync(join(src, 'main/cloudAi/assemblyai.ts'), 'utf8').matchAll(/https?:\/\/([a-z0-9.-]+)/g)].map((m) => m[1])).toEqual([])
    const updateHosts = [...readFileSync(join(src, 'main/updates.ts'), 'utf8').matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1])
    expect(updateHosts.filter((h) => h !== 'api.github.com' && h !== 'github.com')).toEqual([])
  })
})
