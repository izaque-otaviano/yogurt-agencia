// Goma: the meeting flow in the real app (fake mode): tasks card after a meeting, recipe sent as a draft, transcript
// search with an audio jump (Ctrl+K and Ask), and the brief in a meeting reminder. Screenshots of each step.
// Run: npx electron-vite build && xvfb-run -a node e2e/goma-fluxo.mjs <output folder>
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'goma-fluxo'); mkdirSync(out, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'yg-fluxo-'))
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: process.env.THEME ?? 'light', myName: 'Ana', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true, meetingReminderMinutes: 5 }))
const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_PLATFORM: 'darwin' }
const launch = async () => {
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  for (const s of [app.process().stdout, app.process().stderr]) s?.on('data', d => { for (const l of String(d).split('\n')) if (l.includes('REMINDERS') || l.includes('DRAFT')) console.log('  main:', l.slice(0, 300)) })
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1280, 820); w.center() })
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  return { app, page }
}
let { app, page } = await launch(); await app.close()

const wav = (seconds, rate = 4000) => {
  const n = seconds * rate, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  return b
}
const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
const folder = randomUUID()
db.prepare("INSERT INTO folders (id,name,created_at,icon,color,position) VALUES (?,?,?,?,?,1)").run(folder, 'Estúdio Norte', Date.now(), 'folder', 'violet')
const people = [{ name: 'Marina Souza', email: 'marina@estudionorte.com.br' }, { name: 'Carlos Lima', email: 'carlos@estudionorte.com.br' }]
const meeting = randomUUID(), at = Date.now() - 86400_000
db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state) VALUES (?,?,?,?,?,'done')").run(meeting, 'Revisão da home — Estúdio Norte', at, at + 45 * 60_000, JSON.stringify(people))
db.prepare('INSERT INTO folder_meetings (folder_id,meeting_id,added_at) VALUES (?,?,?)').run(folder, meeting, at)
db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(meeting, '', '## Decisões\n- Seguir com a versão 2 da home\n## Próximos passos\n- **Marina:** enviar fotos dos pratos, até sexta\n- **Você:** ajustar o menu do topo')
const lines = [
  [2000, 'them', 'Marina Souza', 'Gostei da versão dois da home, pode seguir.'],
  [9000, 'me', null, 'Combinado. Eu ajusto o menu do topo até quarta.'],
  [16000, 'them', 'Marina Souza', 'Eu envio as fotos dos pratos até sexta.'],
  [23000, 'them', 'Carlos Lima', 'Vou revisar os preços do cardápio digital.'],
  [30000, 'me', null, 'Perfeito, mando a nova versão na segunda.'],
]
for (const [s, track, speaker, text] of lines) db.prepare('INSERT INTO segments (meeting_id,track,start_ms,end_ms,text,speaker) VALUES (?,?,?,?,?,?)').run(meeting, track, s, s + 6000, text, speaker)
const items = [
  { key: 'k1', title: 'Enviar fotos dos pratos', owner: 'Marina Souza', due: '', deadline: 'até sexta', atMs: 16000, excerpt: lines[2][3] },
  { key: 'k2', title: 'Ajustar o menu do topo', owner: '', due: '', deadline: 'até quarta', atMs: 9000, excerpt: lines[1][3] },
  { key: 'k3', title: 'Revisar os preços do cardápio digital', owner: 'Carlos Lima', due: '', deadline: '', atMs: 23000, excerpt: lines[3][3] },
  { key: 'k4', title: 'Mandar a nova versão', owner: '', due: '', deadline: 'na segunda', atMs: 30000, excerpt: lines[4][3] },
]
db.prepare('INSERT INTO meeting_task_suggestions (meeting_id,payload) VALUES (?,?)').run(meeting, JSON.stringify({ version: 'v1', items, accepted: [] }))
db.close()
const dir = join(profile, 'meetings', meeting); mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'me.wav'), wav(40)); writeFileSync(join(dir, 'them.wav'), wav(40))

;({ app, page } = await launch())
const THEME = process.env.THEME ?? 'light'
await page.emulateMedia({ colorScheme: THEME })
const shot = async (name) => { await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${name}.png`) }); console.log('  ok', name) }
const step = async (name, f) => { try { await f(); await shot(name) } catch (e) { console.log('  FAIL', name, e.message.split('\n')[0]) } }
const fake = (name, arg) => app.evaluate(({}, [n, a]) => globalThis.__fake__[n](a), [name, arg])

await step('01-nota-tarefas', async () => { await fake('go', `/note/${meeting}`); await page.getByTestId('quick-tasks').waitFor() })
await step('02-tarefas-adicionadas', async () => {
  await page.getByTestId('quick-task-check').nth(3).uncheck()
  await page.getByTestId('quick-tasks-add').click()
  await page.getByTestId('quick-tasks').locator('li').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  const tasks = await page.evaluate((f) => window.yogurt.folders.projectTasks(f), folder)
  console.log('  project tasks:', tasks.map(t => `${t.title}${t.owner ? ` (${t.owner})` : ''}`).join(' | '))
})
await step('03-receita-email', async () => {
  await page.getByTestId('agency-generate').click()
  await page.getByTestId('agency-generate-followup-email').click()
  await page.getByTestId('draft-send').waitFor({ timeout: 30000 })
})
await step('04-gmail-aberto', async () => {
  await page.getByTestId('draft-send-gmail').click()
  await page.getByTestId('draft-send-status').getByText(/Aberto|encurtada/).waitFor()
  await page.getByTestId('draft-send-mailto').click()
  const { draftLinks } = await fake('main')
  for (const link of draftLinks) console.log('  link:', link.slice(0, 200))
})
await page.keyboard.press('Escape')
await step('05-receita-whatsapp', async () => {
  await page.getByTestId('agency-generate').click()
  await page.getByTestId('agency-generate-whatsapp').click()
  await page.getByTestId('draft-send-whatsapp').click()
  await page.getByTestId('draft-send-status').getByText(/Aberto|encurtada/).waitFor()
  console.log('  link:', (await fake('main')).draftLinks.at(-1).slice(0, 160))
})
await page.keyboard.press('Escape')
await fake('go', '')
await page.getByTestId('home').waitFor()
await step('06-ctrlk-transcricao', async () => {
  await page.keyboard.press('Meta+k')
  await page.getByTestId('search-input').fill('fotos dos pratos')
  await page.getByTestId('search-line').first().waitFor()
})
await step('07-salto-audio', async () => {
  await page.getByTestId('search-line').first().click()
  await page.getByTestId('player').waitFor()
  await page.waitForTimeout(800)
  const state = await page.evaluate(() => ({
    tab: document.querySelector('[data-testid="note-transcript-toggle"]')?.getAttribute('aria-selected'),
    focused: document.querySelector('[data-focused="true"]')?.textContent,
    playing: [...document.querySelectorAll('audio')].map(a => ({ paused: a.paused, t: a.currentTime.toFixed(1) })),
  }))
  console.log('  jump:', JSON.stringify(state))
})
await step('08-busca-na-nota', async () => {
  await page.getByTestId('transcript-find-open').click()
  await page.getByTestId('transcript-search').fill('cardápio')
  await page.getByTestId('transcript-find-play').click()
  await page.waitForTimeout(500)
  console.log('  find play:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('audio')].map(a => ({ paused: a.paused, t: a.currentTime.toFixed(1) })))))
})
await step('09-perguntar-busca', async () => {
  await page.locator('.workspace').getByText('Perguntar', { exact: true }).first().click()
  await page.getByTestId('ask-scope').click()
  await page.locator('.ask-picker-search').fill('versão dois')
  await page.getByTestId('ask-picker-line').first().waitFor()
})
await page.keyboard.press('Escape')
await step('10-lembrete-brief', async () => {
  const start = Date.now() + 3 * 60_000
  await fake('permission', ['calendar', 'granted'])
  await fake('calendarEvents', [{ id: 'ev-lume', title: 'Alinhamento semanal', start: new Date(start).toISOString(), end: new Date(start + 30 * 60_000).toISOString(),
    calendar: 'Work', calendarId: 'work', calendarSource: 'Example account', url: 'https://meet.google.com/abc-defg-hij', attendees: [{ name: 'Marina Souza', email: 'marina@estudionorte.com.br' }] }])
  console.log('  due:', await fake('meetingReminderTick'))
  const shown = await fake('meetingReminders')
  console.log('  reminder:', JSON.stringify(shown))
  await fake('meetingReminderClick', shown.findIndex(r => r.title === 'Alinhamento semanal'))
  await page.getByTestId('meeting-preparation').waitFor()
})
await app.close()
console.log('screenshots in', out)
