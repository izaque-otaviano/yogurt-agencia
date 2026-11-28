// Yogurt Agência: what the first run downloads depends on which jobs run on this computer
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Catalog, Hardware } from '@yogurt/picker'
import bundled from '../../catalog/catalog.json'
import { SetupController, type SetupDeps } from '../src/main/setup'
import { fakeDownloadDeps } from '../src/main/fake'
import type { DownloadDeps } from '../src/main/downloader'

const catalog = bundled as unknown as Catalog
const m1max: Hardware = { os: 'darwin', arch: 'arm64', cpuModel: 'Apple M1 Max', totalRamGB: 32, freeDiskGB: 500, gpu: { kind: 'unified', name: 'Apple M1 Max', vramGB: 24 } }
const weak: Hardware = { os: 'win32', arch: 'x64', cpuModel: 'Celeron', totalRamGB: 4, freeDiskGB: 20, gpu: { kind: 'none', name: '', vramGB: 0 }, cores: 2 }

function setup(over: Partial<SetupDeps> = {}) {
  const asked: string[] = []
  const inner = fakeDownloadDeps({ stepMs: 0 })
  const download: DownloadDeps['download'] = async (url, dir, file, p, s) => { asked.push(url); return inner.download(url, dir, file, p, s) }
  const root = mkdtempSync(join(tmpdir(), 'yogurt-ai-'))
  const c = new SetupController({ getHardware: async () => m1max, getCatalog: async () => catalog, modelsDir: root, download: { ...inner, download }, sha256Override: 'FAKE', retryDelaysMs: [0], ...over })
  return { c, asked, root }
}
const llmUrls = new Set(catalog.models.flatMap(m => m.builds.map(b => b.url)))
const asrUrls = new Set(catalog.asr.map(a => a.url))

describe('first run with cloud AI', () => {
  it('everything in the cloud: ready at once, nothing downloaded, even on a computer too weak for local models', async () => {
    const { c, asked } = setup({ getHardware: async () => weak, providers: () => ({ transcription: 'cloud', summary: 'cloud' }) })
    await c.start(); await c.idle()
    expect(c.state).toMatchObject({ phase: 'ready', fraction: 1 })
    expect(asked).toEqual([])
    expect(c.installed()?.asr).toBeUndefined()
    expect(c.notesPath()).toBeUndefined()
  })
  it('cloud transcription, local summaries: no speech model, the notes models as usual', async () => {
    const { c, asked } = setup({ providers: () => ({ transcription: 'cloud', summary: 'local' }) })
    await c.start(); await c.idle()
    expect(c.state.phase).toBe('ready')
    expect(asked.some(u => asrUrls.has(u))).toBe(false)
    expect(asked.some(u => llmUrls.has(u))).toBe(true)
    expect(c.notesPath()).toBeTruthy()
  })
  it('local transcription, cloud summaries: the speech model only (no notes or embedding model)', async () => {
    const { c, asked } = setup({ providers: () => ({ transcription: 'local', summary: 'cloud' }) })
    await c.start(); await c.idle()
    expect(c.state.phase).toBe('ready')
    expect(asked.filter(u => asrUrls.has(u))).toHaveLength(1)
    expect(asked.some(u => llmUrls.has(u) || u === catalog.embedding.url)).toBe(false)
    expect(c.installed()?.asr).toBeTruthy()
  })
  it('back to local with a model already downloaded: that model, with nothing new to download', async () => {
    const first = setup()
    await first.c.start(); await first.c.idle()
    const llmPath = first.c.notesPath()!
    const llmId = catalog.models.find(m => m.builds.some(b => llmPath.endsWith(decodeURIComponent(new URL(b.url).pathname.split('/').pop()!))))!.id
    const again = setup({ modelsDir: first.root, localChoice: () => ({ llm: llmId }) })
    await again.c.start(); await again.c.idle()
    expect(again.c.notesPath()).toBe(llmPath)
    expect(again.asked.some(u => llmUrls.has(u))).toBe(false)
  })
})
