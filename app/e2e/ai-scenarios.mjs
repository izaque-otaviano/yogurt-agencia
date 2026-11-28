// Yogurt Agência, Settings → AI models: the four cases asked for (and the first run's choice), in the real app (fake mode for the local engines, a stand-in OpenAI-compatible server for the
// cloud): all local; all Groq with one key; local transcription with a custom API for summaries; a failed API and a retry.
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Run: pnpm -C app exec electron-vite build && xvfb-run -a node app/e2e/ai-scenarios.mjs (xvfb-run only on Linux)
// ---- the stand-in provider ----
const seen = []
let failAudio = 0, failChat = 0
const server = createServer((req, res) => {
  let body = []
  req.on('data', c => body.push(c))
  req.on('end', () => {
    body = Buffer.concat(body)
    const auth = req.headers.authorization ?? ''
    const url = req.url ?? ''
    const kind = url.endsWith('/audio/transcriptions') ? 'audio' : url.endsWith('/chat/completions') ? 'chat' : url.endsWith('/models') ? 'models' : 'other'
    seen.push({ kind, auth, bytes: body.length, text: kind === 'chat' ? body.toString('utf8') : '' })
    if (!/^Bearer (gsk_teste_123456789|sk-meu-provedor-987654)$/.test(auth)) { res.writeHead(401).end('{"error":{"message":"Invalid API Key"}}'); return }
    if (kind === 'models') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'whisper-large-v3-turbo' }, { id: 'openai/gpt-oss-20b' }, { id: 'llama-teste' }] })); return }
    if (kind === 'audio') {
      if (failAudio > 0) { failAudio--; req.socket.destroy(); return }          // the connection drops
      const them = body.includes('filename="them')
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ text: 'x', language: 'portuguese',
        segments: them ? [{ start: 0.5, end: 3, text: 'NUVEM: Gostei da versão dois da home, pode seguir.', no_speech_prob: 0.01 }]
          : [{ start: 3.5, end: 6, text: 'NUVEM: Combinado, eu mando o cardápio até sexta.', no_speech_prob: 0.01 }] }))
      return
    }
    if (kind === 'chat') {
      if (failChat > 0) { failChat--; res.writeHead(429, { 'content-type': 'application/json' }).end('{"error":{"message":"Rate limit reached. Please try again in 0.1s"}}'); return }
      const json = JSON.parse(body.toString('utf8'))
      const last = json.messages.at(-1).content
      const answer = /title|título/i.test(last) && last.length < 3000 ? 'Revisão da home' : '## Home\n- **Decidido:** seguir com a versão 2 da home\n## Próximos passos\n- **Você:** enviar o cardápio, até sexta'
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: answer } }] }))
      return
    }
    res.writeHead(404).end()
  })
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}/v1`

// ---- the app ----
function wav(seconds, freq) {
  const rate = 16000, n = rate * seconds, out = Buffer.alloc(44 + n * 2)
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVE', 8); out.write('fmt ', 12); out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34)
  out.write('data', 36); out.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.sin(i * freq * 2 * Math.PI / rate) * 8000 * (Math.floor(i / rate) % 2)), 44 + i * 2)
  return out
}
async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'yg-ai-'))
  writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: 'light', myName: 'Izaque', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR' }))
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'],
    env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_GROQ_URL: BASE } })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  // the local models (fake) are in before a local job runs
  await page.waitForFunction(async () => { const s = await window.yogurt.setup.state(); return s.phase === 'ready' && !s.notesDownloading }, null, { timeout: 60000 })
  return { app, page, profile }
}
function seed(profile) {
  const id = randomUUID(), at = Date.now() - 3600_000
  const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
  db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state,transcription_pending) VALUES (?,?,?,?,?,'done',1)").run(id, 'Revisão da home', at, at + 60_000, JSON.stringify([{ name: 'Marina', email: null }]))
  db.close()
  const dir = join(profile, 'meetings', id); mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'them.wav'), wav(20, 220)); writeFileSync(join(dir, 'me.wav'), wav(20, 330))
  return id
}
const read = (profile, id) => {
  const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000, readOnly: true })
  try {
    const m = db.prepare('SELECT transcription_state s, transcription_pending p FROM meetings WHERE id=?').get(id)
    const segs = db.prepare('SELECT track, start_ms, text, hidden FROM segments WHERE meeting_id=? ORDER BY start_ms').all(id)
    const notes = db.prepare('SELECT enhanced FROM notes WHERE meeting_id=?').get(id)
    return { state: m?.s, pending: m?.p, segs, enhanced: notes?.enhanced ?? '' }
  } finally { db.close() }
}
async function until(f, ms = 60000) { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await new Promise(r => setTimeout(r, 400)) } }
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`) }
const since = () => seen.length

// 1) everything local
{
  console.log('1) Tudo local')
  const { app, page, profile } = await launch()
  const from = since(), id = seed(profile)
  await page.evaluate(id => window.yogurt.transcript.run(id, false), id)
  const done = await until(() => { const r = read(profile, id); return r.enhanced.trim() ? r : null })
  check('transcrição local gerou falas', !!done?.segs.length, `${done?.segs.length ?? 0} falas`)
  check('resumo local gerado', !!done?.enhanced.trim())
  check('nada foi enviado a nenhum provedor', seen.length === from, `${seen.length - from} pedidos`)
  await app.close()
}

// 2) everything on Groq, one key
{
  console.log('2) Tudo pela Groq com uma única chave')
  const { app, page, profile } = await launch()
  await page.evaluate(async () => {
    // "one provider for everything": both jobs in one change
    await window.yogurt.ai.saveKey('groq', 'gsk_teste_123456789')
    await window.yogurt.ai.setBoth({ kind: 'groq', model: 'whisper-large-v3-turbo' }, { kind: 'groq', model: 'openai/gpt-oss-20b' })
  })
  const test = await page.evaluate(() => Promise.all([window.yogurt.ai.test('transcription', 'groq', 'whisper-large-v3-turbo'), window.yogurt.ai.test('summary', 'groq', 'openai/gpt-oss-20b')]))
  check('testar conexão valida chave, modelo e recurso nas duas funções', test.every(t => t.ok), test.map(t => t.checked.map(c => c.what).join('+')).join(' / '))
  const from = since(), id = seed(profile)
  await page.evaluate(id => window.yogurt.transcript.run(id, false), id)
  const done = await until(() => { const r = read(profile, id); return r.enhanced.includes('Decidido') ? r : null })
  const mine = seen.slice(from)
  check('áudio enviado à Groq e falas salvas com trilha e horário', !!done?.segs.some(s => s.text.startsWith('NUVEM') && s.track === 'them' && s.start_ms === 500) && done.segs.some(s => s.track === 'me' && s.start_ms === 3500))
  check('resumo veio da Groq', !!done?.enhanced.includes('Decidido'))
  check('a mesma chave nas duas funções', mine.filter(s => s.kind !== 'models').every(s => s.auth === 'Bearer gsk_teste_123456789') && mine.some(s => s.kind === 'audio') && mine.some(s => s.kind === 'chat'))
  const files = ['settings.json', 'ai-keys.json'].map(f => existsSync(join(profile, f)) ? readFileSync(join(profile, f), 'utf8') : '')
  check('chave não aparece em settings.json nem em texto puro', !files.some(t => t.includes('gsk_teste_123456789')))
  check('nenhum modelo local de transcrição em uso', (await page.evaluate(() => window.yogurt.ai.get())).settings.transcription.kind === 'groq')
  await app.close()
}

// 3) local transcription, custom API for summaries
{
  console.log('3) Transcrição local + resumo em API personalizada')
  const { app, page, profile } = await launch()
  await page.evaluate(async base => {
    const p = await window.yogurt.ai.saveProvider({ name: 'Meu provedor', baseUrl: base })
    await window.yogurt.ai.saveKey(p.id, 'sk-meu-provedor-987654')
    await window.yogurt.ai.setChoice('summary', { kind: 'custom', providerId: p.id, model: 'llama-teste' })
  }, BASE)
  const from = since(), id = seed(profile)
  await page.evaluate(id => window.yogurt.transcript.run(id, false), id)
  const done = await until(() => { const r = read(profile, id); return r.enhanced.includes('Decidido') ? r : null })
  const mine = seen.slice(from)
  check('transcrição local (nenhum áudio enviado)', !mine.some(s => s.kind === 'audio') && !!done?.segs.length && !done.segs.some(s => s.text.startsWith('NUVEM')))
  check('resumo pela API personalizada, só texto', !!done?.enhanced.includes('Decidido') && mine.some(s => s.kind === 'chat' && s.auth === 'Bearer sk-meu-provedor-987654'))
  check('o texto enviado é a transcrição local', mine.some(s => s.kind === 'chat' && done && done.segs.some(x => s.text.includes(x.text.slice(0, 12)))))
  await app.close()
}

// 4) the API fails, then a retry finishes it with nothing lost
{
  console.log('4) Falha da API e nova tentativa sem perda de dados')
  const { app, page, profile } = await launch()
  await page.evaluate(async () => {
    await window.yogurt.ai.saveKey('groq', 'gsk_teste_123456789')
    await window.yogurt.ai.setChoice('transcription', { kind: 'groq', model: 'whisper-large-v3-turbo' })
    await window.yogurt.ai.setChoice('summary', { kind: 'groq', model: 'openai/gpt-oss-20b' })
  })
  const errors = []
  await page.exposeFunction('aiErr', e => errors.push(e))
  await page.evaluate(() => window.yogurt.ai.onError(e => window.aiErr(e)))
  const id = seed(profile)
  failAudio = 1  // the 'them' piece goes through? no: the first request drops
  await page.evaluate(id => window.yogurt.transcript.run(id, false), id)
  const failed = await until(() => { const r = read(profile, id); return r.state === 'error' ? r : null }, 30000)
  check('a falha deixa a reunião em erro, sem apagar nada', !!failed && existsSync(join(profile, 'meetings', id, 'them.wav')) && existsSync(join(profile, 'meetings', id, 'me.wav')))
  check('o app avisou o motivo (sem conexão)', errors.some(e => e.task === 'transcription' && e.kind === 'offline'), JSON.stringify(errors.at(-1) ?? {}))
  failChat = 3   // the summary hits the limit 3 times: the app waits and retries twice, then gives up
  await page.evaluate(id => window.yogurt.transcript.run(id, false), id)
  const transcribed = await until(() => { const r = read(profile, id); return r.state === 'done' && r.segs.length >= 2 ? r : null }, 30000)
  check('nova tentativa transcreveu tudo sem regravar', !!transcribed, `${transcribed?.segs.length ?? 0} falas`)
  await until(() => errors.some(e => e.task === 'summary'), 30000)
  check('limite atingido no resumo é avisado e a transcrição continua salva', errors.some(e => e.task === 'summary' && e.kind === 'rate-limit') && read(profile, id).segs.length >= 2)
  await page.evaluate(id => window.yogurt.notes.writeAgain(id), id)
  const summarized = await until(() => { const r = read(profile, id); return r.enhanced.includes('Decidido') ? r : null }, 30000)
  check('nova tentativa do resumo funcionou', !!summarized)
  await app.close()
}

// 5) a new install: the AI is chosen before anything downloads; cloud for both jobs downloads nothing
{
  console.log('5) Primeira configuração com nuvem nas duas funções')
  const profile = mkdtempSync(join(tmpdir(), 'yg-new-'))
  writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: 'light' }))
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'],
    env: { ...process.env, YOGURT_FAKE: '1', YOGURT_FAKE_AI_CHOICE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_PERMISSIONS: 'granted', YOGURT_FAKE_GROQ_URL: BASE } })
  const page = await app.firstWindow()
  await page.getByTestId('intro-next').click({ timeout: 60000 })
  await page.getByTestId('onboarding-ai').waitFor({ timeout: 10000 })
  check('nada baixa antes da escolha', (await page.evaluate(() => window.yogurt.setup.state())).phase === 'checking')
  // the first run opens on "one provider for everything": Groq once covers both jobs
  await page.getByTestId('ai-one-groq').click()
  await page.getByTestId('ai-key-groq').first().fill('gsk_teste_123456789'); await page.getByTestId('ai-key-save-groq').first().click()
  await page.getByTestId('ai-continue').click()
  await page.waitForFunction(async () => (await window.yogurt.setup.state()).phase === 'ready', null, { timeout: 30000 })
  await new Promise(r => setTimeout(r, 1500))
  const models = join(profile, 'models')
  const files = existsSync(models) ? readdirSync(models, { recursive: true }).filter(f => /\.(bin|gguf)$/.test(String(f))) : []
  check('pronto sem baixar nenhum modelo', files.length === 0, `${files.length} arquivos`)
  await app.close()
}

server.close()
const failedN = results.filter(r => !r.ok).length
console.log(`\n${results.length - failedN}/${results.length} verificações passaram`)
process.exit(failedN ? 1 : 0)
