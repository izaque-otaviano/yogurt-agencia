import { describe, expect, it } from 'vitest'
import { chooseNotesModel, cloudLlm, contextFor } from '../src/main/cloudAi/cloudNotes'
import { enhancePrompt } from '../src/main/notes/enhance'
import type { NotesModel } from '../src/main/notes/model'

const endpoint = { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' }
const answer = (content: string, seen: unknown[] = []) => (async (_u: string, init?: RequestInit) => { seen.push(JSON.parse(String(init?.body))); return Response.json({ choices: [{ message: { content } }] }) }) as unknown as typeof fetch

describe('summaries by a cloud model', () => {
  it('sends only text: the system rule, earlier turns, then the prompt', async () => {
    const seen: Array<{ model: string; messages: Array<{ role: string; content: string }>; max_tokens?: number }> = []
    const llm = cloudLlm({ endpoint, key: 'k', model: 'openai/gpt-oss-20b', providerId: 'groq' }, { fetcher: answer('## Home\n- Aprovada a v2', seen) })
    let streamed = ''
    expect(await llm.chat('Escreva as notas', t => { streamed += t }, { before: ['antes', 'resposta'], maxTokens: 2048 })).toBe('## Home\n- Aprovada a v2')
    expect(streamed).toBe('## Home\n- Aprovada a v2')
    expect(seen[0].model).toBe('openai/gpt-oss-20b')
    expect(seen[0].max_tokens).toBe(2048)
    expect(seen[0].messages.map(m => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
    expect(seen[0].messages[0].content).toMatch(/never invent names, decisions, owners or deadlines/)
  })
  it("keeps Groq's free-plan requests small, so long meetings go in parts", () => {
    expect(contextFor('groq')).toBeLessThanOrEqual(8000)
    expect(contextFor('meu-provedor')).toBeGreaterThan(contextFor('groq'))
  })
  it('waits and tries again when a limit is reached, then gives up with the error', async () => {
    let n = 0
    const limited = (async () => (++n < 3 ? new Response('{"error":{"message":"Rate limit reached. Please try again in 1.5s"}}', { status: 429 }) : Response.json({ choices: [{ message: { content: 'ok' } }] }))) as unknown as typeof fetch
    const waits: number[] = []
    const llm = cloudLlm({ endpoint, key: 'k', model: 'm', providerId: 'groq' }, { fetcher: limited, sleep: async ms => { waits.push(ms) } })
    expect(await llm.chat('x', () => {})).toBe('ok')
    expect(waits).toEqual([2000, 2000])
    const always = (async () => new Response('Rate limit reached', { status: 429 })) as unknown as typeof fetch
    await expect(cloudLlm({ endpoint, key: 'k', model: 'm', providerId: 'groq' }, { fetcher: always, sleep: async () => {} }).chat('x', () => {})).rejects.toMatchObject({ kind: 'rate-limit' })
  })
  it('the app picks local or cloud on each job', async () => {
    const local = { llm: async () => ({ contextSize: 1, count: async () => [], chat: async () => 'local' }), unload: async () => {}, loaded: () => undefined, needsLoad: () => true } as unknown as NotesModel
    let choice: ReturnType<Parameters<typeof chooseNotesModel>[1]> = null
    const m = chooseNotesModel(local, () => choice)
    expect(await (await m.llm()).chat('x', () => {})).toBe('local')
    choice = 'no-key'
    await expect(m.llm()).rejects.toMatchObject({ kind: 'invalid-key' })
    expect(m.needsLoad()).toBe(false)
  })
  it('the prompt the cloud gets asks for decisions and next steps with who and by when, in the chosen language, made up nowhere', () => {
    const p = enhancePrompt({ title: 'Layout', attendees: [], me: null, mine: '', transcript: '[00:01] Them: aprovado', language: null, summaryLanguage: 'Portuguese (Brazil)' } as unknown as Parameters<typeof enhancePrompt>[0])
    expect(p).toContain('write in Portuguese (Brazil)')
    expect(p).toContain('what was decided')
    expect(p).toMatch(/Next steps.*by when/)
    expect(p).toContain('Never make anything up')
  })
})
