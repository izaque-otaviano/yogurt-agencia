// Goma 0.5: the meeting page with the "Fita da reunião" in the real app (fake mode), on realistic long data:
// a 2 h meeting, 400 lines, 4 speakers + the mic, a long title, 12 attendees and audio. Screenshots at 900/1100/1280/1600.
// Run: npx electron-vite build && THEME=dark xvfb-run -a -s "-screen 0 1720x1000x24" node e2e/goma-v5-nota.mjs <output folder> [only=<step prefix>]
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'goma-v5-nota'); mkdirSync(out, { recursive: true })
const THEME = process.env.THEME ?? 'light'
const WIDTHS = (process.env.WIDTHS ?? '900,1100,1280,1600').split(',').map(Number)
const profile = mkdtempSync(join(tmpdir(), 'yg-v5nota-'))
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: THEME, myName: 'Ana', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true }))
const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_PLATFORM: 'darwin', YOGURT_FAKE_PERMISSIONS: 'granted' }
const launch = async () => {
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  page.on('console', m => { if (m.type() === 'error') console.log('  console.error', m.text().slice(0, 240)) })
  await page.emulateMedia({ colorScheme: THEME })
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  return { app, page }
}
let { app, page } = await launch(); await app.close()

/** two hours of audio: the fixture's real speech at the start, silence after it (16-bit mono, 4 kHz, about 57 MB a side) */
const wav = (seconds, fixture, rate = 4000) => {
  const n = seconds * rate, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  // the fixtures are 16 kHz: every fourth sample
  const source = readFileSync(join(import.meta.dirname, 'fixtures', fixture)).subarray(44)
  for (let i = 0; i * 8 + 1 < source.length && i < n; i++) b.writeInt16LE(source.readInt16LE(i * 8), 44 + i * 2)
  return b
}
const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
const folder = randomUUID()
db.prepare("INSERT INTO folders (id,name,created_at,icon,color,position) VALUES (?,?,?,?,?,1)").run(folder, 'Cooperativa Agroindustrial Vale do Rio Pardo', Date.now(), 'folder', 'violet')
const people = ['Marina Souza', 'Carlos Lima', 'Helena Duarte', 'Rafael Monteiro', 'Beatriz Nogueira', 'João Pedro Albuquerque', 'Luíza Figueiredo', 'Thiago Carvalho', 'Fernanda Rezende', 'Gustavo Antunes', 'Patrícia Vasconcelos', 'Eduardo Sampaio']
  .map(name => ({ name, email: `${name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/ /g, '.')}@valedoriopardo.coop.br` }))
const speakers = ['Marina Souza', 'Carlos Lima', 'Helena Duarte', 'Rafael Monteiro']
const said = [
  'Vamos começar pelo cronograma do novo site, que é o ponto mais urgente desta semana.',
  'A campanha de inverno precisa estar no ar antes da feira, senão perdemos a janela dos cooperados.',
  'Eu reviso o orçamento de mídia e mando a planilha atualizada até quinta-feira.',
  'O cardápio digital ainda está com as fotos antigas, alguém consegue enviar as novas?',
  'Combinado, eu ajusto o menu do topo e publico a versão dois da home na segunda.',
  'Sobre o contrato, o jurídico pediu mais uma semana para revisar a cláusula de renovação.',
  'Podemos dividir a entrega em duas etapas: primeiro o institucional, depois a área do cooperado.',
  'Os números de abril vieram melhores do que o esperado, principalmente no orgânico.',
  'Preciso da aprovação da diretoria antes de liberar a verba do segundo lote de anúncios.',
  'Acho que vale gravar um vídeo curto com os produtores para abrir a campanha.',
]
const rand = (() => { let s = 42; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32 })()
const TWO_HOURS = 2 * 3600_000 - 97_000
const seed = (meeting, count, total, title, state = 'done', attendees = people) => {
  const at = Date.now() - 86400_000 - total
  db.prepare('INSERT INTO meetings (id,title,started_at,ended_at,attendees,state) VALUES (?,?,?,?,?,?)').run(meeting, title, at, at + total, JSON.stringify(attendees), state)
  db.prepare('INSERT INTO folder_meetings (folder_id,meeting_id,added_at) VALUES (?,?,?)').run(folder, meeting, at)
  let t = 4000, who = 0
  for (let i = 0; i < count; i++) {
    // conversations come in stretches: someone holds the floor for a few lines, the mic answers, a pause now and then
    if (rand() < 0.45) who = Math.floor(rand() * 5)
    const len = 4000 + Math.floor(rand() * 14000)
    const track = who === 4 ? 'me' : 'them'
    db.prepare('INSERT INTO segments (meeting_id,track,start_ms,end_ms,text,speaker) VALUES (?,?,?,?,?,?)').run(meeting, track, t, t + len, said[Math.floor(rand() * said.length)], track === 'me' ? null : speakers[who])
    t += len + Math.floor(rand() * 2400) + (rand() < 0.04 ? 60_000 + Math.floor(rand() * 120_000) : 0)
    if (t > total - 20_000) t = total - 20_000 - Math.floor(rand() * 5000)
  }
  return t
}
const long = randomUUID()
const TITLE = 'Planejamento trimestral de marketing e revisão do novo site institucional — Cooperativa Vale do Rio Pardo'
console.log('  last line at', seed(long, 400, TWO_HOURS, TITLE))
db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(long, '- pedir fotos novas\n- confirmar verba do segundo lote',
  ['## Resumo', 'A reunião alinhou o cronograma do novo site institucional e a campanha de inverno. A diretoria precisa aprovar a verba do segundo lote de anúncios antes da feira, e o jurídico pediu mais uma semana para a cláusula de renovação do contrato.',
    '## Decisões', '- Entregar o site em duas etapas: primeiro o institucional, depois a área do cooperado', '- Publicar a versão 2 da home na segunda-feira', '- Abrir a campanha com um vídeo curto gravado com os produtores',
    '## Próximos passos', '- **Marina Souza:** enviar as fotos novas do cardápio digital, até sexta', '- **Carlos Lima:** revisar o orçamento de mídia e mandar a planilha, até quinta', '- **Você:** ajustar o menu do topo e publicar a home', '- **Helena Duarte:** cobrar o jurídico sobre a cláusula de renovação',
    '## Pontos de atenção', 'Os números de abril vieram melhores do que o esperado, principalmente no orgânico, mas a janela dos cooperados fecha antes da feira. Sem a aprovação da verba, a segunda leva de anúncios atrasa.'].join('\n'))
const items = [
  { key: 'k1', title: 'Enviar as fotos novas do cardápio digital', owner: 'Marina Souza', due: '', deadline: 'até sexta', atMs: 16000, excerpt: said[3] },
  { key: 'k2', title: 'Revisar o orçamento de mídia e mandar a planilha atualizada para a diretoria', owner: 'Carlos Lima', due: '', deadline: 'até quinta', atMs: 9000, excerpt: said[2] },
  { key: 'k3', title: 'Ajustar o menu do topo e publicar a home', owner: '', due: '', deadline: 'na segunda', atMs: 23000, excerpt: said[4] },
]
db.prepare('INSERT INTO meeting_task_suggestions (meeting_id,payload) VALUES (?,?)').run(long, JSON.stringify({ version: 'v1', items, accepted: [] }))
// audio kept, nothing transcribed yet; and a note with neither audio nor lines
const onlyAudio = randomUUID(), bare = randomUUID()
seed(onlyAudio, 0, 47 * 60_000, 'Alinhamento semanal', 'stopped', people.slice(0, 2))
db.prepare('INSERT INTO notes (meeting_id,mine) VALUES (?,?)').run(onlyAudio, '')
seed(bare, 0, 30 * 60_000, 'Conversa sem gravação', 'done', people.slice(0, 1))
db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(bare, 'Só anotações.', '## Resumo\nSó anotações.')
db.close()
for (const [id, seconds] of [[long, TWO_HOURS / 1000 | 0], [onlyAudio, 47 * 60]]) {
  const dir = join(profile, 'meetings', id); mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'me.wav'), wav(seconds, 'meeting-me.wav')); writeFileSync(join(dir, 'them.wav'), wav(seconds, 'meeting-them.wav'))
}

;({ app, page } = await launch())
const only = process.argv.find(a => a.startsWith('only='))?.slice(5)
const size = (w, h = 860) => app.evaluate(({ BrowserWindow }, [w, h]) => { const win = BrowserWindow.getAllWindows()[0]; win.setSize(w, h); win.center() }, [w, h])
const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${THEME}-${name}.png`) }); console.log('  ok', name) }
const step = async (name, f) => { if (only && !only.split(',').some(o => name.startsWith(o))) return; try { await f(); await shot(name) } catch (e) { console.log('  FAIL', name, e.message.split('\n')[0]) } }
const fake = (name, arg) => app.evaluate(({}, [n, a]) => globalThis.__fake__[n](a), [name, arg])
const overflow = () => page.evaluate(() => ({ x: document.documentElement.scrollWidth - document.documentElement.clientWidth, clipped: [...document.querySelectorAll('[data-testid="note"] *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0 && !e.closest('svg')).slice(0, 5).map(e => (e.getAttribute('data-testid') ?? e.className?.toString?.() ?? e.tagName).slice(0, 60)) }))
const tape = page.getByTestId('meeting-tape')
const track = page.getByTestId('meeting-tape-track')

await fake('go', `/note/${long}`)
await page.getByTestId('note').waitFor()
for (const w of WIDTHS) {
  await size(w)
  await page.waitForTimeout(400)
  await step(`${w}-1-resumo`, async () => { await page.getByTestId('note-summary-tab').click() })
  console.log('  overflow', w, JSON.stringify(await overflow()))
  await step(`${w}-2-transcricao`, async () => { await page.getByTestId('note-transcript-toggle').click(); await page.getByTestId('transcript-line').first().waitFor() })
  console.log('  overflow', w, JSON.stringify(await overflow()))
}
await size(1280)
await step('fita-1-passar', async () => { const b = await track.boundingBox(); await page.mouse.move(b.x + b.width * 0.31, b.y + b.height / 2) })
await step('fita-2-tocar', async () => {
  const b = await track.boundingBox(); await page.mouse.click(b.x + b.width * 0.62, b.y + b.height / 2)
  await page.getByTestId('player').waitFor(); await page.waitForTimeout(1500); await page.mouse.move(10, 400)
  console.log('  click:', JSON.stringify(await page.evaluate(() => ({
    tab: document.querySelector('[data-testid="note-transcript-toggle"]')?.getAttribute('aria-selected'),
    slider: document.querySelector('[role="slider"][data-testid="meeting-tape-track"]')?.getAttribute('aria-valuetext'),
    playing: [...document.querySelectorAll('audio')].map(a => ({ paused: a.paused, t: a.currentTime.toFixed(1) })),
    line: document.querySelector('[data-testid="transcript-line"][data-playing]')?.getAttribute('data-start'),
  }))))
})
await step('fita-3-teclado', async () => {
  await track.focus()
  const read = () => track.getAttribute('aria-valuetext')
  const w = () => page.waitForTimeout(400)
  const a = await read(); await page.keyboard.press('ArrowRight'); await w(); const b = await read(); await page.keyboard.press('Shift+ArrowLeft'); await w(); const c = await read()
  await page.keyboard.press('Home'); await w(); const d = await read(); await page.keyboard.press('End'); await w(); const e = await read()
  console.log('  keys:', JSON.stringify({ a, b, c, home: d, end: e }))
  if (process.env.HAMMER === '2') { await page.keyboard.press('Home'); for (let i = 0; i < 40; i++) { await page.keyboard.press('Shift+ArrowRight'); if (i % 5 === 0) console.log('  h2', i, await read().catch(() => 'DEAD')) } }
  if (process.env.HAMMER) { for (const k of ['ArrowRight', 'Shift+ArrowLeft', 'Home', 'End', 'Home', 'End', 'ArrowLeft', 'ArrowRight']) { await page.keyboard.press(k); console.log('  hammer', k, await read()) } }
  await page.getByTestId('player-toggle').click(); await page.waitForTimeout(300); await track.focus()
  await page.keyboard.press('Home'); console.log('  paused home', await read()); for (let i = 0; i < 40; i++) await page.keyboard.press('Shift+ArrowRight')
  console.log('  cursor', await read(), await page.getByTestId('meeting-tape-cursor').count())
  await track.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(900)
  console.log('  enter:', await read(), JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('audio')].map(a => ({ paused: a.paused, t: a.currentTime.toFixed(1) })))))
})
await step('fita-4-busca', async () => {
  await page.getByTestId('transcript-find-open').click()
  await page.getByTestId('transcript-search').fill('cardápio')
  await page.waitForTimeout(500)
  console.log('  marks:', await page.getByTestId('meeting-tape-mark').count(), await page.getByTestId('transcript-find-count').innerText())
})
await step('fita-5-legenda', async () => {
  await page.getByTestId('transcript-find-close').click()
  await page.getByTestId('meeting-tape-voice').nth(1).click()
  console.log('  legend:', JSON.stringify(await page.getByTestId('meeting-tape-voice').evaluateAll(els => els.map(e => `${e.textContent}:${e.getAttribute('aria-pressed')}`))))
})
await page.getByTestId('meeting-tape-voice').nth(1).click().catch(() => {})
await step('sem-transcricao', async () => { await fake('go', `/note/${onlyAudio}`); await page.getByTestId('note-title').getByText('Alinhamento').waitFor(); await page.waitForTimeout(600); console.log('  tape state:', await tape.getAttribute('data-state').catch(() => 'none')) })
await step('sem-audio', async () => { await fake('go', `/note/${bare}`); await page.getByTestId('note-title').getByText('Conversa').waitFor(); await page.waitForTimeout(600); console.log('  tape count:', await tape.count()) })
await step('gravando', async () => {
  await fake('go', ''); await page.getByTestId('home').waitFor()
  await page.getByTestId('new-note').or(page.getByTestId('past-empty').getByRole('button')).first().click()
  await page.getByTestId('rec-bar').waitFor({ timeout: 30000 }); await page.waitForTimeout(9000)
  console.log('  live tape:', await tape.getAttribute('data-state').catch(() => 'none'), await page.getByTestId('meeting-tape-run').count())
})
await step('gravando-transcricao', async () => { await page.getByTestId('note-transcript-toggle').click(); await page.waitForTimeout(3000) })
await step('processando', async () => {
  const { meetingId } = await page.evaluate(() => window.yogurt.widget.state())
  await page.getByTestId('note-stop').click(); await page.waitForTimeout(700)
  console.log('  processing card:', await page.getByTestId('processing-card').count().catch(() => 0), meetingId)
})
await step('depois', async () => { await page.waitForTimeout(6000) })
await app.close()
console.log('screenshots in', out)
