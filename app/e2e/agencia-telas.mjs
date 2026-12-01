// Goma: opens the real app (fake mode) with a few seeded meetings and takes a screenshot of each new screen.
// Run: pnpm -C app exec electron-vite build && xvfb-run -a node app/e2e/agencia-telas.mjs <output folder>
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'agencia-telas'); mkdirSync(out, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'yg-telas-'))
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: 'light', myName: 'Ana', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true,
  myContext: 'Sou sócio de uma agência de design e marketing. Clientes: restaurantes e clínicas. Gosto de notas curtas com tarefas e prazos.' }))

// the database is created by the app: launch once, close, seed, launch again
const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR' }
const launch = async () => {
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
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
const THEME = process.env.THEME ?? 'light'
await page.emulateMedia({ colorScheme: THEME })

await step('01-home', async () => {})
await step('02-favoritos', () => side('Favoritos'))
await step('03-pessoas', () => side('Pessoas'))
await step('04-pessoa', () => page.getByText('Marina Souza').first().click())
await step('05-empresas', () => side('Empresas'))
await step('06-empresa', () => page.getByText(/Estudionorte/i).first().click())
await step('07-nota', async () => { await side('Favoritos'); await page.getByText(titles[0]).first().click(); await page.getByTestId('note-star').waitFor() })
await step('08-versoes', async () => { await page.getByTestId('note-menu-button').click(); await page.getByTestId('note-versions-open').click() })
await page.keyboard.press('Escape')
await step('09-exportar', async () => { await page.getByTestId('share-button').click() })
await page.keyboard.press('Escape')
await step('10-gerar-texto', async () => { await page.getByTestId('agency-generate').click() })
await step('11-receitas', async () => { await page.getByTestId('agency-manage').click(); await page.getByTestId('workflow-library').waitFor() })
await page.keyboard.press('Escape')
await step('12-ajustes', () => page.evaluate(() => window.yogurt.nav.go('/settings')).then(() => page.waitForTimeout(500)))
await step('12b-conexoes', () => side('Conexões'))
await step('12c-receitas', () => side('Receitas'))
await step('12d-perguntar', () => side('Perguntar'))
await step('13-meu-contexto', () => page.getByText('Meu contexto', { exact: true }).first().scrollIntoViewIfNeeded())
await step('14-lembrete', () => page.getByText(/Avisar antes das reuniões/).first().scrollIntoViewIfNeeded())
await step('15-modelos-ia', () => page.locator('#settings-ai-models').scrollIntoViewIfNeeded())
await app.close()
console.log('screenshots in', out)
