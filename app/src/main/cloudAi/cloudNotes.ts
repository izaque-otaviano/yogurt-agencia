// Summaries (and every other text job: titles, Ask, Generate text, task and folder suggestions) by a cloud chat
// model, behind the same Llm the local engine gives, so the notes code, its prompts (decisions, next steps with who and
// by when, "never make anything up", the chosen language) and its long-meeting parts are all reused as they are.
// Only text goes: the transcript lines and the person's notes that the prompt holds.
import type { Llm } from '../notes/enhance'
import type { NotesModel } from '../notes/model'
import { estimateText } from './xai'
import type { XaiBudget } from './budget'
import { AiError, chat, type ChatMessage, type ProviderEndpoint } from './openaiCompat'

export type CloudChoice = { endpoint: ProviderEndpoint; key: string; model: string; providerId: string; budget?: XaiBudget }

/** Tokens a text takes, near enough: about 3.5 characters each (the notes split long meetings with it) */
export const guessTokens = (t: string) => Math.ceil(t.length / 3.5)

/**
 * How much a request may hold. Groq's free plan allows about 8,000 tokens a minute for openai/gpt-oss-20b, so its
 * requests stay small (a long meeting goes in parts, as on a small computer); other providers get more room.
 */
export const contextFor = (providerId: string) => (providerId === 'groq' ? 7_000 : 16_000)

const SYSTEM = 'You follow the instructions in the user message exactly. Use only what the given transcript and notes contain: never invent names, decisions, owners or deadlines that are not there.'

/** A limit reached: wait what the provider asks (up to a minute), at most twice, then give up with the error */
async function withRetry<T>(run: () => Promise<T>, signal?: AbortSignal, sleep = (ms: number) => new Promise(r => setTimeout(r, ms))): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await run() } catch (e) {
      if (!(e instanceof AiError) || e.kind !== 'rate-limit' || attempt >= 2 || signal?.aborted) throw e
      const asked = Number(/try again in ([\d.]+)s/i.exec(e.message)?.[1])
      await sleep(Math.min(60_000, Number.isFinite(asked) ? asked * 1000 + 500 : 20_000 * (attempt + 1)))
    }
  }
}

export function cloudLlm(c: CloudChoice, o: { signal?: AbortSignal; fetcher?: typeof fetch; sleep?: (ms: number) => Promise<void> } = {}): Llm {
  return {
    contextSize: contextFor(c.providerId),
    count: async texts => texts.map(guessTokens),
    async chat(prompt, onToken, opts) {
      const messages: ChatMessage[] = [{ role: 'system', content: SYSTEM }]
      const before = opts?.before ?? []
      for (let i = 0; i + 1 < before.length; i += 2) messages.push({ role: 'user', content: before[i] }, { role: 'assistant', content: before[i + 1] })
      messages.push({ role: 'user', content: prompt })
      const reservation = c.providerId === 'xai' ? c.budget?.reserve(/<question>/i.test(prompt) ? 'question' : 'summary', estimateText(messages.reduce((n, m) => n + m.content.length, 0), opts?.maxTokens ?? 4096)) : undefined
      let cost: number | null = null
      let text: string
      try { text = await withRetry(() => chat(c.endpoint, c.key, c.model, messages, {
        fetcher: o.fetcher, signal: o.signal, maxTokens: opts?.maxTokens, temperature: opts?.temperature ?? 0.3, onCost: usd => { cost = usd },
      }), o.signal, o.sleep)
        if (reservation) c.budget?.settle(reservation, cost ?? estimateText(messages.reduce((n, m) => n + m.content.length, 0), opts?.maxTokens ?? 4096))
      } catch (e) { if (reservation) c.budget?.release(reservation); throw e }
      onToken(text)
      return text
    },
  }
}

/**
 * The notes model the app uses: the cloud one when Settings say so (asked on each job, so a change applies to the next
 * one), else the local engine as before.
 */
export function chooseNotesModel(local: NotesModel, cloud: () => CloudChoice | 'no-key' | null, failed?: (e: unknown) => void): NotesModel {
  return {
    ...local,
    async llm(signal?: AbortSignal) {
      const c = cloud()
      if (c === 'no-key') { const e = new AiError('invalid-key', null, 'no key'); failed?.(e); throw e }
      if (!c) return local.llm(signal)
      const llm = cloudLlm(c, { signal })
      return { ...llm, chat: (p, t, x) => llm.chat(p, t, x).catch(e => { failed?.(e); throw e }) }
    },
    needsLoad: () => (cloud() ? false : local.needsLoad()),
  }
}
