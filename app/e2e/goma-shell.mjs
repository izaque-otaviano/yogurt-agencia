// Goma shell: real-app screenshots of the sidebar, Início, search palette and first run, light and dark.
// Run: npx electron-vite build && xvfb-run -a node e2e/goma-shell.mjs <output folder> [light|dark]
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'goma-shell'); mkdirSync(out, { recursive: true })
const theme = process.argv[3] ?? 'light'
const profile = mkdtempSync(join(tmpdir(), 'goma-shell-'))
const base = { theme, myName: 'Ana', summaryLanguage: 'pt-BR' }
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ ...base, introSeen: true, welcomed: true, aiChosen: true }))
const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_PLATFORM: process.env.SHELL_PLATFORM ?? 'darwin' }
const launch = async (wait = 'home') => {
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1280, 820); w.center() })
  await page.emulateMedia({ colorScheme: theme })
  if (wait) await page.getByTestId(wait).waitFor({ timeout: 60000 })
  return { app, page }
}
let { app, page } = await launch(); await app.close()
const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
const people = [
  [{ name: 'Marina Souza', email: 'marina@estudionorte.com.br' }, { name: 'Carlos Lima', email: 'carlos@estudionorte.com.br' }],
  [{ name: 'Dra. Paula Lima', email: 'paula@atelieriris.com.br' }],
  [{ name: 'Marina Souza', email: 'marina@estudionorte.com.br' }, { name: 'Rafa Dias', email: 'rafa.dias@gmail.com' }],
]
const titles = ['Revisão da home - Estúdio Norte', 'Kickoff site Ateliê Íris', 'Ajustes do cardápio digital', 'Alinhamento semanal da equipe']
titles.forEach((title, i) => {
  const id = randomUUID(), at = i === 0 ? Date.now() - 3600_000 : Date.now() - i * 86400_000 - 3600_000
  db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state,starred) VALUES (?,?,?,?,?,'done',?)").run(id, title, at, at + 45 * 60_000, JSON.stringify(people[i % 3]), i === 0 ? 1 : 0)
  db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(id, '', '## Decisões\n- Seguir com a versão 2 da home')
})
db.close()
;({ app, page } = await launch())
const shot = async (name) => { await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${theme}-${name}.png`) }); console.log('  ok', name) }
const step = async (name, f) => { try { await f(); await shot(name) } catch (e) { console.log('  FAIL', name, e.message.split('\n')[0]) } }
for (const [name, color] of [['Estúdio Norte', 'orange'], ['Ateliê Íris', 'green'], ['Agência interna', 'violet']]) await page.evaluate(([n, c]) => window.yogurt.folders.create(n, { color: c, icon: 'folder' }), [name, color]).catch(e => console.log('  folder', e.message.split('\n')[0]))
await page.waitForTimeout(600)
await step('01-inicio', async () => {})
await step('02-busca', async () => { await page.locator('h1').first().click(); await page.keyboard.press('Meta+k'); await page.getByTestId('search').waitFor({ timeout: 3000 }) })
await page.keyboard.press('Escape'); await page.waitForTimeout(500)
await step('03-busca-texto', async () => { await page.locator('h1').first().click(); await page.keyboard.press('Meta+k'); await page.getByTestId('search').waitFor({ timeout: 3000 }); await page.keyboard.type('mar') })
await page.keyboard.press('Escape'); await page.waitForTimeout(500)
await step('04-pessoas', async () => { await page.getByTestId('nav-people').click() })
await step('05-sidebar-recolhida', async () => { await page.getByTestId('nav-home').click(); await page.getByTestId('sidebar-collapse').click() })
await page.getByTestId('sidebar-expand').click()
await app.close()

// states of Início: empty list, calendar off, calendar error, no events, offline
{
  const dir = mkdtempSync(join(tmpdir(), 'goma-states-'))
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ ...base, introSeen: true, welcomed: true, aiChosen: true }))
  env.YOGURT_USER_DATA = dir
  ;({ app, page } = await launch())
  const fake = (fn, arg) => app.evaluate((_e, [fn, arg]) => globalThis.__fake__[fn](arg), [fn, arg])
  await step('20-vazio-com-agenda', async () => {})
  await step('21-agenda-sem-eventos', async () => { await fake('calendarEvents', []); await page.getByTestId('nav-people').click(); await page.getByTestId('nav-home').click() })
  await step('22-offline', async () => { await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })) })
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await step('23-agenda-desligada', async () => { await fake('calendarStatus', 'notDetermined'); await page.getByTestId('nav-people').click(); await page.getByTestId('nav-home').click() })
  await step('24-agenda-erro', async () => { await fake('calendarStatus', 'error'); await page.getByTestId('nav-people').click(); await page.getByTestId('nav-home').click() })
  await app.close()
}

// first run: a fresh profile; permissions and calendar still to ask, and the AI choice before any download
const fresh = mkdtempSync(join(tmpdir(), 'goma-first-'))
writeFileSync(join(fresh, 'settings.json'), JSON.stringify({ theme }))
Object.assign(env, { YOGURT_USER_DATA: fresh, YOGURT_FAKE_STEP_MS: '2500', YOGURT_FAKE_PERMISSIONS: 'unknown', YOGURT_FAKE_CALENDAR: 'notDetermined', YOGURT_FAKE_AI_CHOICE: '1' })
;({ app, page } = await launch(null))
await page.getByTestId('intro-page').waitFor({ timeout: 30000 })
await shot('10-boas-vindas')
await page.getByTestId('intro-next').click()
await page.getByTestId('ai-continue').waitFor({ timeout: 10000 })
await shot('11-escolha-ia')
await page.getByTestId('ai-continue').click()
for (let n = 0; n < 6; n++) {
  const step = page.getByTestId('onboarding-step')
  try { await step.waitFor({ timeout: 4000 }) } catch { break }
  await shot(`12-passo-${n}-${await step.getAttribute('data-step')}`)
  await page.getByTestId('step-later').click().catch(() => {})
}
await shot('13-final')
await app.close()
