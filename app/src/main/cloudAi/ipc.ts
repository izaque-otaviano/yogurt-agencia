// Settings → AI models, main side: reads and changes which AI does each job, keeps the keys (never sent back, only a
// hint), tests a provider, and lists, downloads or picks local models. The renderer never sees a key once saved.
import { ipcMain, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { aiSettings, GROQ, isCloud, XAI, type AiChoice, type AiSettings, type AiTask } from '../../shared/aiProviders'
import { loadSettings, updateSettings } from '../settings'
import type { SetupController } from '../setup'
import type { KeyStore } from './keys'
import { chat, listModels, normalizeBaseUrl, testProvider, type Capability } from './openaiCompat'
import { xaiTranscribe } from './xai'
import { silentWav } from './openaiCompat'
import type { XaiBudget } from './budget'
import { endpointOf } from './providers'
import { SecretStorageUnavailable } from '../secretStorage'

export type AiView = {
  settings: AiSettings
  /** "gsk_…1a2B" per provider id that has a key; never the key */
  keys: Record<string, string>
  local: Awaited<ReturnType<SetupController['localModels']>> | null
  firstRun: boolean
  xaiUsage?: ReturnType<XaiBudget['view']>
  /** ai:save-key only: why the key was not saved (no system keychain), in the person's words */
  keyError?: string
}

/** a base URL's host (with its port), lower case; '' when it can't be read */
const hostOf = (url: string): string => { try { return new URL(url).host.toLowerCase() } catch { return '' } }
const isTask = (x: unknown): x is AiTask => x === 'transcription' || x === 'summary'
/** a provider id (groq, xai or a custom one) as a choice, to find its endpoint */
const choiceFor = (provider: string, model: string): AiChoice =>
  provider === GROQ.id ? { kind: 'groq', model } : provider === XAI.id ? { kind: 'xai', model } : { kind: 'custom', providerId: provider, model }

export function hookAiSettings(d: { file: string; keys: KeyStore; budget: XaiBudget; setup: () => SetupController; windows: () => BrowserWindow[] }) {
  const read = () => aiSettings(loadSettings(d.file).ai)
  const changed = () => { for (const w of d.windows()) w.webContents.send('ai:changed') }
  const save = (ai: AiSettings) => { updateSettings(d.file, { ai }); changed() }
  const localNess = (ai: AiSettings) => `${isCloud(ai.transcription)}|${isCloud(ai.summary)}`

  async function view(): Promise<AiView> {
    const ai = read()
    const keys: Record<string, string> = {}
    for (const id of [GROQ.id, XAI.id, ...ai.custom.map((p) => p.id)]) { const h = d.keys.hint(id); if (h) keys[id] = h }
    const local = await d.setup().localModels().catch(() => null)
    const s = loadSettings(d.file)
    return { settings: ai, keys, local, firstRun: !s.aiChosen && !s.introSeen, xaiUsage: d.budget.view() }
  }

  /** a choice the person can actually use for this job: a known provider that does it, a model named */
  function valid(c: unknown, ai: AiSettings, task: AiTask): AiChoice | null {
    const x = c as AiChoice
    if (x?.kind === 'local') return { kind: 'local' }
    if (x?.kind === 'groq' && typeof x.model === 'string' && x.model.trim()) return { kind: 'groq', model: x.model.trim().slice(0, 200) }
    // xAI has no speech-to-text: never chosen for transcription
    if (x?.kind === 'xai' && typeof x.model === 'string' && x.model.trim()) return { kind: 'xai', model: task === 'transcription' ? XAI.models.transcription[0] : x.model.trim().slice(0, 200) }
    if (x?.kind === 'custom' && typeof x.model === 'string' && x.model.trim() && ai.custom.some((p) => p.id === x.providerId)) return { kind: 'custom', providerId: x.providerId, model: x.model.trim().slice(0, 200) }
    return null
  }

  ipcMain.handle('ai:get', () => view())
  ipcMain.handle('ai:xai-limit', (_e, amount: unknown) => { if (amount !== null && (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0)) return view(); d.budget.setLimit(amount as number | null); changed(); return view() })
  ipcMain.handle('ai:xai-clear', () => { d.budget.clearLocalHistory(); changed(); return view() })
  ipcMain.handle('ai:set-choice', async (_e, task: unknown, choice: unknown) => {
    if (!isTask(task)) return view()
    const ai = read(), c = valid(choice, ai, task)
    if (!c) return view()
    const next = { ...ai, [task]: c }
    save(next)
    // a job moved between here and the cloud: setup runs again (downloads only what a local job now needs)
    // (not during the first run's choice: setup starts once it is confirmed)
    const s = loadSettings(d.file)
    if (localNess(ai) !== localNess(next) && (s.aiChosen || s.introSeen)) void d.setup().reload()
    return view()
  })
  /** one provider for everything: both jobs change together, so setup runs once with both */
  ipcMain.handle('ai:set-both', async (_e, transcription: unknown, summary: unknown) => {
    const ai = read(), t = valid(transcription, ai, 'transcription'), sm = valid(summary, ai, 'summary')
    if (!t || !sm) return view()
    const next = { ...ai, transcription: t, summary: sm }
    save(next)
    const s = loadSettings(d.file)
    if (localNess(ai) !== localNess(next) && (s.aiChosen || s.introSeen)) void d.setup().reload()
    return view()
  })
  /** the first run: both choices at once, before any model downloads */
  ipcMain.handle('ai:first-run', async (_e, choices: unknown) => {
    const ai = read(), x = (choices ?? {}) as Record<string, unknown>
    const next = { ...ai, transcription: valid(x.transcription, ai, 'transcription') ?? ai.transcription, summary: valid(x.summary, ai, 'summary') ?? ai.summary }
    updateSettings(d.file, { ai: next, aiChosen: true }); changed()
    void d.setup().start()
    return view()
  })
  ipcMain.handle('ai:save-key', async (_e, provider: unknown, key: unknown) => {
    if (typeof provider !== 'string' || typeof key !== 'string' || !key.trim() || key.length > 500) return view()
    if (provider !== GROQ.id && provider !== XAI.id && !read().custom.some((p) => p.id === provider)) return view()
    try { d.keys.set(provider, key) } catch (e) {
      if (e instanceof SecretStorageUnavailable) return { ...(await view()), keyError: e.message }
      throw e
    }
    changed()
    return view()
  })
  ipcMain.handle('ai:remove-key', (_e, provider: unknown) => { if (typeof provider === 'string') { d.keys.remove(provider); changed() } return view() })
  /** adds or edits an OpenAI-compatible provider; the same one can serve both jobs */
  ipcMain.handle('ai:save-provider', (_e, p: unknown) => {
    const x = (p ?? {}) as { id?: unknown; name?: unknown; baseUrl?: unknown; chatUrl?: unknown; style?: unknown; auth?: unknown }
    const baseUrl = typeof x.baseUrl === 'string' ? normalizeBaseUrl(x.baseUrl) : null
    const name = typeof x.name === 'string' ? x.name.trim().slice(0, 60) : ''
    if (!baseUrl) return { ok: false as const, error: 'bad-url' as const }
    if (!name) return { ok: false as const, error: 'no-name' as const }
    // optional: where summaries go when apart from baseUrl, how the key is sent, how audio is transcribed
    const chatUrl = typeof x.chatUrl === 'string' && x.chatUrl.trim() ? normalizeBaseUrl(x.chatUrl) : undefined
    if (chatUrl === null) return { ok: false as const, error: 'bad-url' as const }
    const style = x.style === 'assemblyai' ? ('assemblyai' as const) : undefined
    const auth = x.auth === 'key' ? ('key' as const) : undefined
    const ai = read()
    const id = typeof x.id === 'string' && ai.custom.some((c) => c.id === x.id) ? x.id : `custom-${randomUUID().slice(0, 8)}`
    // a key goes only to the server it was typed for: an edit that points the provider at another host forgets it,
    // so the person types it again for the new one (never sent somewhere else unnoticed)
    const before = ai.custom.find((c) => c.id === id)
    if (before && (hostOf(before.baseUrl) !== hostOf(baseUrl) || hostOf(before.chatUrl ?? before.baseUrl) !== hostOf(chatUrl ?? baseUrl))) d.keys.remove(id)
    save({ ...ai, custom: [...ai.custom.filter((c) => c.id !== id), { id, name, baseUrl, ...(chatUrl ? { chatUrl } : {}), ...(style ? { style } : {}), ...(auth ? { auth } : {}) }] })
    return { ok: true as const, id }
  })
  ipcMain.handle('ai:remove-provider', (_e, id: unknown) => {
    const ai = read()
    if (typeof id !== 'string' || !ai.custom.some((c) => c.id === id)) return view()
    const off = (c: AiChoice): AiChoice => (c.kind === 'custom' && c.providerId === id ? { kind: 'local' } : c)
    const next = { transcription: off(ai.transcription), summary: off(ai.summary), custom: ai.custom.filter((c) => c.id !== id) }
    d.keys.remove(id); save(next)
    if (localNess(ai) !== localNess(next)) void d.setup().reload()
    return view()
  })
  /**
   * Test connection: the key typed (not yet saved) or the saved one, for one job. Says what it could check:
   * the key, the model, then the job itself with the smallest request (no meeting content is sent).
   */
  ipcMain.handle('ai:test', async (_e, task: unknown, provider: unknown, model: unknown, typedKey: unknown) => {
    if (!isTask(task) || typeof provider !== 'string' || typeof model !== 'string' || !model.trim()) return { ok: false, checked: [] }
    const ai = read()
    const endpoint = endpointOf(ai, choiceFor(provider, model))
    const key = typeof typedKey === 'string' && typedKey.trim() ? typedKey.trim() : d.keys.get(provider)
    if (!endpoint || !key) return { ok: false, checked: [{ what: 'key', ok: false, error: 'invalid-key' }] }
    if (provider === XAI.id) {
      let reservation: string | undefined
      try {
        const models = await listModels(endpoint, key)
        if (models && task === 'summary' && !models.includes(model.trim())) return { ok: false, checked: [{ what: 'key', ok: true }, { what: 'model', ok: false, error: 'model-unavailable' }] }
        reservation = d.budget.reserve(task === 'transcription' ? 'transcription' : 'summary', 0.05)
        let cost: number | null = null
        if (task === 'transcription') {
          const got = await xaiTranscribe(endpoint, key, XAI.models.transcription[0], { bytes: silentWav(), name: 'teste.wav', mime: 'audio/wav' })
          cost = got.costUsd ?? 0.0001
        } else await chat(endpoint, key, model.trim(), [{ role: 'user', content: 'Responda apenas: ok' }], { maxTokens: 5, onCost: usd => { cost = usd } })
        d.budget.settle(reservation, cost ?? 0.05)
        return { ok: true, checked: [{ what: 'key', ok: true }, { what: task, ok: true }] }
      } catch (e) {
        if (reservation) d.budget.release(reservation)
        return { ok: false, checked: [{ what: task, ok: false, error: e instanceof Error && 'kind' in e ? e.kind : 'server' }] }
      }
    }
    return testProvider(endpoint, key, model.trim(), task as Capability)
  })
  /** the models a provider lists for this key (for the model field), or null when it doesn't list them */
  ipcMain.handle('ai:models', async (_e, provider: unknown) => {
    if (typeof provider !== 'string') return null
    const ai = read()
    const endpoint = endpointOf(ai, choiceFor(provider, 'x'))
    const key = d.keys.get(provider)
    if (!endpoint || !key) return null
    return listModels(endpoint, key).catch(() => null)
  })
  /** a local model: download it (progress through setup:state), then make it the one in use */
  ipcMain.handle('ai:local-download', async (_e, kind: unknown, id: unknown) => {
    if ((kind !== 'asr' && kind !== 'llm') || typeof id !== 'string') return false
    const ok = await d.setup().downloadLocalModel(kind, id)
    if (ok) await useLocal(kind, id)
    return ok
  })
  ipcMain.handle('ai:local-select', async (_e, kind: unknown, id: unknown) => {
    if ((kind !== 'asr' && kind !== 'llm') || typeof id !== 'string') return view()
    await useLocal(kind, id)
    return view()
  })
  async function useLocal(kind: 'asr' | 'llm', id: string) {
    const s = loadSettings(d.file)
    const ai = aiSettings(s.ai)
    const task: AiTask = kind === 'asr' ? 'transcription' : 'summary'
    updateSettings(d.file, { localModels: { ...s.localModels, [kind]: id }, ai: { ...ai, [task]: { kind: 'local' } } })
    changed()
    await d.setup().reload()
    changed()
  }
}
