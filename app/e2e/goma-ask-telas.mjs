// Goma (Perguntar, Receitas, listas): screenshots of the screens of this front. THEME=dark for the dark scheme.
// Run: pnpm -C app exec electron-vite build && xvfb-run -a node app/e2e/agencia-telas.mjs <output folder>
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'agencia-telas'); mkdirSync(out, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'yg-telas-'))
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: process.env.THEME === 'dark' ? 'dark' : 'light', myName: 'Ana', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true,
  myContext: 'Sou sócio de uma agência de design e marketing. Clientes: restaurantes e clínicas. Gosto de notas curtas com tarefas e prazos.' }))

// the database is created by the app: launch once, close, seed, launch again
const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR' }
const launch = async () => {
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  if (process.env.THEME === 'dark') await page.emulateMedia({ colorScheme: 'dark' })
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1280, 820); w.center() })
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  return { app, page }
}
let { app, page } = await launch(); await app.close()

const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
const people = [
  [{ name: 'Marina Souza', email: 'marina@estudionorte.com.br' }, { name: 'Carlos Lima', email: 'carlos@estudionorte.com.br' }],
  [{ name: 'Dra. Paula Lima', email: 'paula@atelieriris.com.br' }],
  [{ name: 'Marina Souza', email: 'marina@estudionorte.com.br' }, { name: 'Rafa Dias', email: 'rafa.dias@gmail.com' }],
]
const titles = ['Revisão da home — Estúdio Norte', 'Kickoff site Ateliê Íris', 'Ajustes do cardápio digital']
const ids = titles.map((title, i) => {
  const id = randomUUID(), at = Date.now() - (i + 1) * 86400_000
  db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state,starred) VALUES (?,?,?,?,?,'done',?)").run(id, title, at, at + 45 * 60_000, JSON.stringify(people[i]), i === 0 ? 1 : 0)
  db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(id, '', '## Decisões\n- Seguir com a versão 2 da home\n## Próximos passos\n- **Marina:** enviar fotos dos pratos, até sexta\n- **Você:** ajustar o menu do topo')
  db.prepare('INSERT INTO segments (meeting_id,track,start_ms,end_ms,text,speaker) VALUES (?,?,?,?,?,?)').run(id, 'them', 2000, 6000, 'Gostei da versão dois da home, pode seguir.', 'Marina Souza')
  return id
})
db.prepare('INSERT INTO note_versions (meeting_id,enhanced,created_at,reason,edited) VALUES (?,?,?,?,?)').run(ids[0], '## Resumo\n- Primeira versão do resumo, antes de escrever de novo', Date.now() - 3600_000, 'rewritten', 0)
db.close()

;({ app, page } = await launch())
const shot = async (name) => { await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${name}.png`) }); console.log('  ok', name) }
const step = async (name, f) => { try { await f(); await shot(name) } catch (e) { console.log('  FAIL', name, e.message.split('\n')[0]) } }
const side = (label) => page.locator('.workspace').getByText(label, { exact: true }).first().click()

const go = (route) => page.evaluate((r) => window.yogurt.nav.go(r), route)
await step('01-perguntar', () => go('/chat'))
await step('02-perguntar-pessoa', async () => { await page.getByTestId('ask-scope-person').click() })
await page.keyboard.press('Escape')
await step('03-conversa', async () => {
  await page.getByTestId('chat-page-input').fill('O que ficou decidido na revisão da home?'); await page.keyboard.press('Enter')
  await page.getByTestId('chat-page-answer').first().waitFor({ timeout: 30000 }).catch(() => {})
})
await step('04-perguntar-recentes', async () => { await go('/chat'); await page.getByTestId('ask-recents').waitFor() })
await step('05-receitas', () => go('/recipes'))
await step('06-receitas-minhas', () => page.getByTestId('recipes-tab-mine').click())
await step('07-receitas-busca', async () => { await page.getByTestId('recipes-tab-discover').click(); await page.getByTestId('recipes-search').fill('xyz') })
await step('08-receita-detalhe', async () => { await page.getByTestId('recipes-search').fill(''); await page.getByTestId('recipe-card-decisions').click() })
await step('09-receita-criar', async () => { await page.getByTestId('recipe-detail').getByRole('button', { name: 'Editar' }).click(); await page.getByTestId('recipe-editor').waitFor() })
await page.keyboard.press('Escape'); await page.waitForTimeout(400); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
await step('10-modelos', async () => { await page.getByTestId('recipes-templates').click(); await page.getByTestId('note-templates').waitFor() })
await page.keyboard.press('Escape'); await page.waitForTimeout(400)
await step('11-favoritos', () => go('/favorites'))
await step('12-pessoas', () => go('/people'))
await step('13-empresas', () => go('/companies'))
await step('14-minha-semana', () => go('/my-week'))
await step('15-lixeira', () => go('/trash'))
await app.close()
console.log('screenshots in', out)
