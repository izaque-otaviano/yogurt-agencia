// Goma: the processing status card and row chips, in the real app (fake mode, a slow stand-in OpenAI-compatible server)
// Run: npx electron-vite build && xvfb-run -a node e2e/processing-status.mjs <folder>
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'processing-status'); mkdirSync(out, { recursive: true })
const DELAY = 5000
const server = createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    const url = req.url ?? '', body = Buffer.concat(chunks)
    if (req.headers.authorization !== 'Bearer gsk_teste_123456789') { res.writeHead(401).end('{"error":{"message":"Invalid API Key"}}'); return }
    if (url.endsWith('/models')) { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'whisper-large-v3-turbo' }, { id: 'openai/gpt-oss-20b' }] })); return }
    if (url.endsWith('/audio/transcriptions')) {
      const them = body.includes('filename="them')
      setTimeout(() => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ text: 'x', segments: [{ start: 0.5, end: 3, text: them ? 'Gostei da versão dois.' : 'Combinado, mando sexta.', no_speech_prob: 0.01 }] })), DELAY)
      return
    }
    if (url.endsWith('/chat/completions')) {
      setTimeout(() => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: '## Home\n- **Decidido:** versão 2\n## Próximos passos\n- **Você:** cardápio até sexta' } }] })), DELAY)
      return
    }
    res.writeHead(404).end()
  })
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}/v1`

function wav(seconds, freq) {
  const rate = 16000, n = rate * seconds, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i * freq * 2 * Math.PI / rate) * 8000), 44 + i * 2)
  return b
}
const seed = (profile, title, audio = true) => {
  const id = randomUUID(), at = Date.now() - 3600_000
  const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
  db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state,transcription_pending,duration_ms) VALUES (?,?,?,?,?,'done',1,?)").run(id, title, at, at + 20_000, JSON.stringify([{ name: 'Marina', email: null }]), 20_000)
  db.close()
  if (audio) { const dir = join(profile, 'meetings', id); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'them.wav'), wav(20, 220)); writeFileSync(join(dir, 'me.wav'), wav(20, 330)) }
  return id
}
async function launch(theme) {
  const profile = mkdtempSync(join(tmpdir(), 'yg-ps-'))
  writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme, myName: 'Izaque', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true }))
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'],
    env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_GROQ_URL: BASE } })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  await page.setViewportSize({ width: 1180, height: 760 }).catch(() => {})
  await page.emulateMedia({ colorScheme: theme === 'dark' ? 'dark' : 'light' })
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  await page.waitForFunction(async () => (await window.yogurt.setup.state()).phase === 'ready', null, { timeout: 60000 })
  return { app, page, profile }
}
const text = async page => (await page.getByTestId('processing-card').innerText().catch(() => '(sem cartão)')).replace(/\s+/g, ' ')

for (const theme of ['light', 'dark']) {
  console.log(`== ${theme}`)
  const { app, page, profile } = await launch(theme)
  await page.evaluate(async () => {
    await window.yogurt.ai.saveKey('groq', 'gsk_teste_123456789')
    await window.yogurt.ai.setBoth({ kind: 'groq', model: 'whisper-large-v3-turbo' }, { kind: 'groq', model: 'openai/gpt-oss-20b' })
  })
  const a = seed(profile, 'Revisão da home'), b = seed(profile, 'Planejamento semanal')
  await page.evaluate(([a, b]) => Promise.all([window.yogurt.transcript.run(a, false), window.yogurt.transcript.run(b, false)]), [a, b])
  await page.evaluate(() => window.yogurt.nav.go(''))
  await page.getByTestId('processing-chip').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(1200)
  console.log('  chips:', await page.getByTestId('processing-chip').allInnerTexts())
  await page.screenshot({ path: join(out, `${theme}-home-chips.png`) })
  await page.evaluate(id => window.yogurt.nav.go(`/note/${id}`), b)
  await page.getByTestId('processing-card').waitFor({ timeout: 15000 })
  console.log('  queued note:', await text(page))
  await page.screenshot({ path: join(out, `${theme}-note-queue.png`) })
  await page.evaluate(id => window.yogurt.nav.go(`/note/${id}`), a)
  await page.waitForFunction(() => /%/.test(document.querySelector('[data-testid=processing-card]')?.textContent ?? ''), null, { timeout: 30000 })
  console.log('  transcribing:', await text(page))
  await page.screenshot({ path: join(out, `${theme}-note-transcribing.png`) })
  await page.waitForFunction(() => document.querySelector('[data-testid=processing-card]')?.getAttribute('data-stage') === 'summarizing', null, { timeout: 30000 })
  console.log('  summarizing:', await text(page))
  await page.screenshot({ path: join(out, `${theme}-note-summarizing.png`) })
  await page.waitForFunction(() => !document.querySelector('[data-testid=processing-card]'), null, { timeout: 30000 })
  console.log('  done: card gone; summary:', (await page.getByTestId('note-enhanced').innerText().catch(() => '')).slice(0, 40).replace(/\s+/g, ' '))
  // a key the provider refuses: the card says why and opens AI models
  await page.evaluate(() => window.yogurt.ai.saveKey('groq', 'gsk_errada_000000'))
  const c = seed(profile, 'Chave recusada')
  await page.evaluate(id => window.yogurt.transcript.run(id, false), c)
  await page.evaluate(id => window.yogurt.nav.go(`/note/${id}`), c)
  await page.waitForFunction(() => document.querySelector('[data-testid=processing-card]')?.getAttribute('data-stage') === 'failed', null, { timeout: 30000 })
  console.log('  failed:', await text(page))
  await page.screenshot({ path: join(out, `${theme}-note-failed.png`) })
  // no audio at all: the audio check
  const d = seed(profile, 'Sem áudio', false)
  await page.evaluate(id => window.yogurt.transcript.run(id, false), d)
  await page.evaluate(id => window.yogurt.nav.go(`/note/${id}`), d)
  await page.waitForFunction(() => document.querySelector('[data-testid=processing-card]')?.getAttribute('data-stage') === 'failed', null, { timeout: 30000 })
  console.log('  no audio:', await text(page))
  await page.screenshot({ path: join(out, `${theme}-note-no-audio.png`) })
  // a window opened again asks for the status it missed
  await page.reload(); await page.getByTestId('processing-card').waitFor({ timeout: 15000 })
  console.log('  after reload:', await text(page))
  await page.evaluate(() => window.yogurt.nav.go(''))
  await page.waitForTimeout(800)
  console.log('  chips after:', await page.getByTestId('processing-chip').allInnerTexts())
  await page.screenshot({ path: join(out, `${theme}-home-failed.png`) })
  await page.getByTestId('processing-chip').first().waitFor()
  await app.close()
}
server.close()
