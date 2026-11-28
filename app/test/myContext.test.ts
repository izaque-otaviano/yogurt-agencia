import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aboutMeLines, cleanMyContext, MY_CONTEXT_MAX } from '../src/shared/myContext'
import { enhancePrompt, transcriptHead, type Llm } from '../src/main/notes/enhance'
import { agencyDraft, chatPrompt } from '../src/main/chat'
import { libraryHead, libraryPrompt } from '../src/main/library/prompt'
import { createQueue } from '../src/main/notes/queue'
import { openStore, type Store } from '../src/main/store'
import { loadSettings, updateSettings } from '../src/main/settings'
import { whereMyContextGoes } from '../src/shared/aiProviders'

const dirs: string[] = []
const stores: Store[] = []
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'yogurt-context-')); dirs.push(d); return d }
afterEach(() => {
  stores.splice(0).forEach(s => s.close())
  dirs.splice(0).forEach(d => rmSync(d, { recursive: true, force: true }))
})

const CONTEXT = 'Sou diretora de arte na Agência Lua. Cliente principal: Padaria Sol. Prefiro notas curtas.'

it('keeps "Meu contexto" as tidy text of at most 2000 characters, in settings.json', () => {
  expect(cleanMyContext(undefined)).toBe('')
  expect(cleanMyContext(42)).toBe('')
  expect(cleanMyContext('  Linha 1   \r\n\r\n\r\n\r\nLinha 2  ')).toBe('Linha 1\n\nLinha 2')
  expect(cleanMyContext('x'.repeat(MY_CONTEXT_MAX + 50))).toHaveLength(MY_CONTEXT_MAX)
  const file = join(dir(), 'settings.json')
  updateSettings(file, { myName: 'Ana', myContext: CONTEXT })
  expect(loadSettings(file)).toMatchObject({ myName: 'Ana', myContext: CONTEXT })
})

it('says nothing when there is no context, and labels it as about the person, never a source', () => {
  expect(aboutMeLines('')).toEqual([])
  expect(aboutMeLines('   ')).toEqual([])
  const lines = aboutMeLines(CONTEXT).join('\n')
  expect(lines).toContain(`<about_me>\n${CONTEXT}\n</about_me>`)
  expect(lines).toMatch(/not part of any meeting/)
  expect(lines).toMatch(/never cite it as a source/)
})

it('goes into the summary prompt after the transcript, as background, not as their notes', () => {
  const base = { transcript: 'Them: O logo fica azul.', mine: 'logo', attendees: [], title: 'Revisão', language: 'Portuguese' }
  const without = enhancePrompt(base)
  const prompt = enhancePrompt({ ...base, aboutMe: CONTEXT })
  expect(without).not.toContain('<about_me>')
  // the start stays the transcript's, so what was read in during the meeting still counts
  expect(prompt.startsWith(transcriptHead + base.transcript)).toBe(true)
  const at = prompt.indexOf('<about_me>')
  expect(at).toBeGreaterThan(prompt.indexOf('</transcript>'))
  expect(at).toBeLessThan(prompt.indexOf('<notes>'))
  expect(prompt).toContain(CONTEXT)
})

it('goes into Ask prompts after the sources, unnumbered, with the shared start unchanged', () => {
  const item = { meetingId: 'm1', title: 'Kickoff Padaria Sol', startedAt: Date.UTC(2026, 10, 2), atMs: 60_000, text: 'Them: O site sai em março.' }
  const prompt = libraryPrompt({ items: [item], question: 'Quando sai o site?', history: [], now: Date.UTC(2026, 10, 3), spelling: '', aboutMe: CONTEXT })
  expect(prompt.startsWith(libraryHead)).toBe(true)
  expect(prompt.indexOf('<about_me>')).toBeGreaterThan(prompt.indexOf('</meetings>'))
  expect(prompt.indexOf('<about_me>')).toBeLessThan(prompt.indexOf('<question>'))
  expect(prompt.slice(prompt.indexOf('<about_me>'), prompt.indexOf('</about_me>'))).not.toMatch(/\[\d+\]/)
  expect(libraryPrompt({ items: [item], question: 'Quando?', history: [], now: 0, spelling: '' })).not.toContain('<about_me>')

  const chat = chatPrompt({ context: 'CTX', question: 'O que foi decidido?', history: [], recording: false, aboutMe: CONTEXT })
  expect(chat.startsWith('CTX\n')).toBe(true)
  expect(chat.indexOf('<about_me>')).toBeLessThan(chat.indexOf('<question>'))
  expect(chatPrompt({ context: 'CTX', question: 'Q', history: [], recording: false })).not.toContain('<about_me>')
})

it('reaches the model when a recipe runs on one meeting, read when it runs', async () => {
  const store = openStore(join(dir(), 'yogurt.db')); stores.push(store)
  const m = store.createMeeting({ endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', title: 'Revisão', startedAt: 1 })
  store.addSegments([{ meetingId: m.id, track: 'them', startMs: 0, endMs: 1000, text: 'O logo fica azul.', speaker: null }])
  const prompts: string[] = []
  const llm: Llm = { contextSize: 32_768, count: async (texts) => texts.map(t => Math.ceil(t.length / 4)),
    chat: async (prompt, onToken) => { prompts.push(prompt); onToken('Logo azul.'); return 'Logo azul.' } }
  let context = CONTEXT
  const deps = { store, queue: createQueue({ recording: () => false, smallMac: false }), model: { llm: async () => llm }, aboutMe: () => context }
  expect(await agencyDraft(deps, m.id, 'Liste as decisões.', new AbortController().signal)).toBe('Logo azul.')
  expect(prompts[0]).toContain(`<about_me>\n${CONTEXT}\n</about_me>`)
  context = ''
  await agencyDraft(deps, m.id, 'Liste as decisões.', new AbortController().signal)
  expect(prompts[1]).not.toContain('<about_me>')
})

it('says where it goes: nowhere with local AI, to the cloud provider otherwise', () => {
  expect(whereMyContextGoes({ kind: 'local' }, '')).toMatch(/Nada sai deste computador/)
  expect(whereMyContextGoes({ kind: 'groq', model: 'x' }, 'Groq')).toMatch(/vai para Groq/)
})
