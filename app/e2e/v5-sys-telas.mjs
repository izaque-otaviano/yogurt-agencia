// Goma 0.5, "sistema" front: real-app screenshots of every screen outside Home and the Note, with long realistic data.
// Run: npx electron-vite build && WIDTH=1280 THEME=dark xvfb-run -a node e2e/v5-sys-telas.mjs <output folder> [only,these,steps]
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'v5-sys-telas'); mkdirSync(out, { recursive: true })
const only = process.argv[3] ? process.argv[3].split(',') : null
const theme = process.env.THEME === 'dark' ? 'dark' : 'light'
const width = Number(process.env.WIDTH ?? 1280), height = Number(process.env.HEIGHT ?? 820)
const tag = `${width}-${theme}`
const profile = mkdtempSync(join(tmpdir(), 'goma-sys-'))
const base = { theme, myName: 'Ana Beatriz Vasconcelos', summaryLanguage: 'pt-BR' }
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ ...base, introSeen: true, welcomed: true, aiChosen: true,
  myContext: 'Sou sócia de uma agência de design e marketing. Clientes: restaurantes e clínicas. Gosto de notas curtas com tarefas e prazos.' }))
const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR' }
const launch = async (wait = 'home') => {
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  await page.emulateMedia({ colorScheme: theme })
  await app.evaluate(({ BrowserWindow }, [w, h]) => { const win = BrowserWindow.getAllWindows()[0]; win.setMinimumSize(600, 400); win.setSize(w, h); win.center() }, [width, height])
  if (wait) await page.getByTestId(wait).waitFor({ timeout: 60000 })
  return { app, page }
}
let { app, page } = await launch()
const folderNames = [['Restaurante Sabores do Cerrado e Empório Gastronômico (matriz e filiais)', 'orange'], ['Ateliê Íris', 'green'], ['Agência interna', 'violet']]
const folderIds = []
for (const [n, c] of folderNames) folderIds.push(await page.evaluate(([n, c]) => window.yogurt.folders.create(n, { color: c, icon: 'folder' }).then(f => f?.id ?? f), [n, c]).catch(e => { console.log('  folder', e.message.split('\n')[0]); return null }))
await app.close()

const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
const fid = db.prepare('SELECT id, name FROM folders ORDER BY created_at').all().map(r => r.id)
const crowd = ['Marina Souza de Albuquerque Cavalcanti', 'Carlos Eduardo Lima', 'Fernanda Rocha', 'João Pedro Martins', 'Luiza Andrade', 'Rafael Nogueira', 'Beatriz Campos', 'Thiago Moreira', 'Camila Duarte', 'Gustavo Pires', 'Patrícia Menezes', 'Henrique Barros']
  .map((name, i) => ({ name, email: `${name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').split(' ').slice(0, 2).join('.')}@${i < 7 ? 'saboresdocerrado.com.br' : i < 10 ? 'atelieriris.com.br' : 'gmail.com'}` }))
const titles = [
  'Revisão trimestral de campanha, cardápio digital e novo site institucional do Restaurante Sabores do Cerrado',
  'Kickoff site Ateliê Íris', 'Ajustes do cardápio digital', 'Alinhamento semanal da equipe', 'Aprovação das peças de inverno',
  'Planejamento de mídia paga para o segundo semestre', 'Entrevista com fornecedor de fotografia', 'Retrospectiva do mês',
  'Briefing da campanha de Dia das Mães', 'Revisão de contrato e escopo', 'Onboarding da nova designer', 'Call rápida sobre domínio e hospedagem',
]
const summary = '## Decisões\n- Seguir com a versão 2 da home, com o cardápio em destaque logo abaixo da dobra\n- Campanha de inverno começa no dia 12, com verba dividida entre Instagram e busca\n## Próximos passos\n- **Marina:** enviar fotos dos pratos em alta resolução, até sexta\n- **Você:** ajustar o menu do topo e revisar os textos do rodapé\n- **Carlos:** aprovar o orçamento de mídia com a diretoria'
const ids = titles.map((title, i) => {
  const id = randomUUID(), at = Date.now() - i * 86400_000 - 3 * 3600_000
  const who = i === 0 ? crowd : crowd.slice(i % 9, (i % 9) + 1 + (i % 3))
  db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state,starred,trashed_at) VALUES (?,?,?,?,?,'done',?,?)").run(id, title, at, at + (i === 0 ? 120 : 45) * 60_000, JSON.stringify(who), i < 4 ? 1 : 0, i >= 10 ? Date.now() - (i - 9) * 86400_000 : null)
  db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(id, '', summary)
  db.prepare('INSERT INTO segments (meeting_id,track,start_ms,end_ms,text,speaker) VALUES (?,?,?,?,?,?)').run(id, 'them', 2000, 6000, 'Gostei da versão dois da home, pode seguir.', who[0].name)
  if (fid.length && i < 8) db.prepare('INSERT INTO folder_meetings (folder_id,meeting_id,added_at) VALUES (?,?,?)').run(fid[i < 5 ? 0 : 1], id, Date.now())
  return id
})
const day = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10)
if (fid.length) {
  const tasks = [
    ['Enviar as fotos dos pratos em alta resolução para a equipe de design montar o cardápio digital novo', 'Marina Souza de Albuquerque Cavalcanti', day(-2), 'open'],
    ['Ajustar o menu do topo', 'Ana Beatriz Vasconcelos', day(0), 'doing'], ['Aprovar orçamento de mídia', 'Carlos Eduardo Lima', day(2), 'waiting'],
    ['Revisar textos do rodapé', 'Ana Beatriz Vasconcelos', day(4), 'open'], ['Publicar a página de reservas', 'Ana Beatriz Vasconcelos', day(-6), 'done'], ['Definir paleta de inverno', '', '', 'open'],
  ]
  tasks.forEach(([title, owner, due, status], i) => db.prepare('INSERT INTO project_tasks (id,folder_id,title,owner,due,status,source_id,at_ms,created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(randomUUID(), fid[i === 3 ? 1 : 0], title, owner, due, status, ids[0], 2000, Date.now() - i * 1000))
  const a1 = randomUUID()
  db.prepare('INSERT INTO project_approvals (id,folder_id,title,version,approved_by,source_id,meeting_title,meeting_at,at_ms,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(a1, fid[0], 'Home do site institucional com cardápio em destaque', 'versão 1', 'Marina Souza de Albuquerque Cavalcanti', ids[2], titles[2], Date.now() - 2 * 86400_000, 2000, Date.now() - 2 * 86400_000)
  db.prepare('INSERT INTO project_approvals (id,folder_id,title,version,approved_by,source_id,meeting_title,meeting_at,at_ms,supersedes_id,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(randomUUID(), fid[0], 'Home do site institucional com cardápio em destaque', 'versão 2', 'Marina Souza de Albuquerque Cavalcanti', ids[0], titles[0], Date.now() - 3 * 3600_000, 2000, a1, Date.now())
  db.prepare('INSERT INTO project_approvals (id,folder_id,title,version,approved_by,source_id,meeting_title,meeting_at,at_ms,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(randomUUID(), fid[0], 'Peças de inverno', 'final', 'Carlos Eduardo Lima', ids[4], titles[4], Date.now() - 4 * 86400_000, 2000, Date.now() - 4 * 86400_000)
}
db.prepare("INSERT INTO meeting_workflows (id,kind,name,instruction,description,scope) VALUES (?,?,?,?,?,?)").run(randomUUID(), 'action', 'Relatório mensal para o cliente com resultados de mídia e próximos passos', 'Escreva um relatório mensal curto para o cliente.', 'Um e-mail de uma página com o que foi feito no mês, os números de mídia e o que vem a seguir.', 'meetings')
db.close()

;({ app, page } = await launch())
const fake = (fn, arg) => app.evaluate((_e, [fn, arg]) => globalThis.__fake__[fn](arg), [fn, arg])
// CONTRAST=1: every visible text node against its composited background, the ones under AA (4.5, or 3 for large text) listed in contraste-<tag>.json
const lowContrast = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) { const d = c.match(/color\(srgb ([^)]+)\)/); if (!d) return [0, 0, 0, 0]; const [r, g, b, , a] = d[1].split(/[\s/]+/).map(Number); return [r * 255, g * 255, b * 255, a ?? 1] } const v = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1] }
  const over = (f, b) => { const a = f[3]; return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1] }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) { stack.push(c); if (c[3] >= 1) break } } let b = [255, 255, 255, 1]; if (matchMedia('(prefers-color-scheme: dark)').matches) b = [18, 14, 22, 1]; for (const c of stack.reverse()) b = over(c, b); return b }
  const found = new Map()
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent.trim(); if (!text) continue
    const el = n.parentElement, cs = getComputedStyle(el), r = el.getBoundingClientRect()
    if (!r.width || !r.height || cs.visibility === 'hidden' || r.bottom < 0 || r.top > innerHeight) continue
    if (el.closest('[disabled],[aria-disabled=true],[aria-hidden=true]')) continue
    let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity)
    const bg = bgOf(el), fg0 = parse(cs.color); const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg)
    const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700)
    if (ratio < (large ? 3 : 4.5)) { const key = (el.className && typeof el.className === 'string' ? el.tagName.toLowerCase() + '.' + el.className.split(' ').slice(0, 3).join('.') : el.tagName.toLowerCase()) + ' ' + Math.round(size) + 'px'; if (!found.has(key)) found.set(key, { ratio: Math.round(ratio * 100) / 100, text: text.slice(0, 40) }) }
  }
  return [...found].map(([where, v]) => ({ where, ...v }))
}
const contrast = {}
const shot = async (name, p = page) => { await p.waitForTimeout(650); await p.screenshot({ path: join(out, `${tag}-${name}.png`) }); if (process.env.CONTRAST) { const low = await p.evaluate(lowContrast).catch(() => []); if (low.length) contrast[name] = low; writeFileSync(join(out, `contraste-${tag}.json`), JSON.stringify(contrast, null, 1)) } console.log('  ok', name) }
const step = async (name, f) => { if (only && !only.some(o => name.includes(o))) return; try { await f(); await shot(name) } catch (e) { console.log('  FAIL', name, e.message.split('\n')[0]) } }
const go = async (route) => { await page.evaluate((r) => window.yogurt.nav.go(r), route); await page.waitForTimeout(250) }
const esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(350) }

await step('01-perguntar', () => go('/chat'))
await step('02-perguntar-escopo', async () => { await go('/chat'); await page.getByTestId('ask-scope-person').click() }); await esc()
await step('03-conversa', async () => {
  await go('/chat'); await page.getByTestId('chat-page-input').fill('O que ficou decidido na revisão trimestral com o Sabores do Cerrado e quem ficou responsável por cada tarefa?'); await page.keyboard.press('Enter')
  await page.getByTestId('chat-page-answer').first().waitFor({ timeout: 30000 }).catch(() => {}); await page.waitForTimeout(2500)
})
await step('04-perguntar-recentes', async () => { await go('/chat'); await page.getByTestId('ask-recents').waitFor({ timeout: 5000 }) })
await step('05-receitas', () => go('/recipes'))
await step('06-receitas-minhas', async () => { await go('/recipes'); await page.getByTestId('recipes-tab-mine').click() })
await step('07-receitas-busca-vazia', async () => { await go('/recipes'); await page.getByTestId('recipes-tab-discover').click(); await page.getByTestId('recipes-search').fill('xyz') })
await step('08-receita-detalhe', async () => { await go('/recipes'); await page.getByTestId('recipes-search').fill(''); await page.getByTestId('recipe-card-decisions').click() })
await step('09-receita-editar', async () => { await page.getByTestId('recipe-detail').getByRole('button', { name: 'Editar' }).click(); await page.getByTestId('recipe-editor').waitFor() })
await esc(); await esc()
await step('10-modelos-de-nota', async () => { await go('/recipes'); await page.getByTestId('recipes-templates').click(); await page.getByTestId('note-templates').waitFor() })
await esc()
await step('11-favoritos', () => go('/favorites'))
await step('12-pessoas', () => go('/people'))
await step('13-pessoa', async () => { await go('/people'); await page.getByTestId('person-row').first().click(); await page.getByTestId('person-page').waitFor() })
await step('14-empresas', () => go('/companies'))
await step('15-empresa', async () => { await go('/companies'); await page.getByTestId('company-row').first().click(); await page.getByTestId('company-page').waitFor() })
await step('16-minha-semana', () => go('/my-week'))
await step('17-lixeira', () => go('/trash'))
await step('18-lixeira-esvaziar', async () => { await go('/trash'); await page.getByTestId('trash-empty').click() }); await esc()
await step('19-pasta', async () => { await go('/folder/' + fid[0]); await page.getByTestId('folder-page').waitFor({ timeout: 5000 }) })
await step('19b-pasta-pendencias', async () => { await page.getByTestId('folder-tab-tasks').click(); await page.getByTestId('project-tasks').waitFor() })
await step('19d-pasta-aprovacoes', async () => { await page.getByTestId('folder-tab-approvals').click(); await page.getByTestId('project-approvals').waitFor() })
await step('19e-pasta-icone', async () => { await page.getByTestId('folder-heading-icon').click() }); await esc()
await step('19f-pasta-adicionar', async () => { await page.getByRole('button', { name: 'Adicionar reuniões' }).first().click() }); await esc()
await step('19g-pasta-preparar', async () => { await page.getByRole('button', { name: 'Preparar reunião' }).click(); await page.waitForTimeout(1500) }); await esc()
await step('19c-pasta-vazia', async () => { await go('/folder/' + fid[2]); await page.getByTestId('folder-page').waitFor({ timeout: 5000 }) })
await step('20-conexoes', async () => { await go('/connections'); await page.getByTestId('connections').waitFor({ timeout: 8000 }) })
await step('20b-conexoes-fim', async () => { await page.getByTestId('connection-audio-import').scrollIntoViewIfNeeded() })
await step('21-conexoes-link', async () => { await page.getByTestId('connection-calendar-add').click() }); await esc()
await step('22-ajustes-geral', async () => { await go('/settings'); await page.getByTestId('settings').waitFor() })
for (const id of ['account', 'calendars', 'recording', 'ai-models', 'my-context', 'notifications', 'data', 'updates', 'about'])
  await step('23-ajustes-' + id, async () => { await go('/settings'); await page.getByTestId('settings-nav-' + id).click() })
await step('23z-testar-gravacao', async () => { await go('/settings'); await page.getByTestId('settings-nav-recording').click(); await page.getByRole('button', { name: 'Testar agora' }).click(); await page.waitForTimeout(1500) })
await step('23z2-testar-gravacao-fim', async () => { await page.waitForTimeout(11000) })
await step('24-atalhos', async () => { await go('/favorites'); await page.keyboard.press('Control+/') }); await esc()
await step('25-menu-canto', async () => { await page.getByTestId('corner-menu-button').click() }); await esc()
// the small windows: the call card and the recording widget
if (!only || only.some(o => o.startsWith('5'))) {
  const windowOf = async (hash) => { for (let i = 0; i < 100; i++) { const w = app.windows().find(p => p.url().includes(hash)); if (w) return w; await new Promise(r => setTimeout(r, 50)) } throw new Error('no ' + hash) }
  try {
    await fake('signals', { micApps: [{ bundleId: 'us.zoom.xos', name: 'zoom.us' }], events: [] })
    const card = await windowOf('#prompt'); await card.emulateMedia({ colorScheme: theme }); await card.getByTestId('prompt').waitFor()
    await shot('50-cartao-chamada', card)
    await card.getByTestId('prompt-take-notes').click()
    const widget = await windowOf('#widget'); await widget.emulateMedia({ colorScheme: theme }); await widget.getByTestId('widget').waitFor()
    await page.waitForTimeout(1500); await shot('51-widget', widget)
  } catch (e) { console.log('  FAIL small windows', e.message.split('\n')[0]) }
}
await app.close()

// empty lists: a profile with nothing in it
if (!only || only.some(o => o.startsWith('3'))) {
  const dir = mkdtempSync(join(tmpdir(), 'goma-sys-vazio-'))
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ ...base, introSeen: true, welcomed: true, aiChosen: true }))
  env.YOGURT_USER_DATA = dir
  ;({ app, page } = await launch())
  for (const [name, route] of [['30-vazio-favoritos', '/favorites'], ['31-vazio-pessoas', '/people'], ['32-vazio-empresas', '/companies'], ['33-vazio-semana', '/my-week'], ['34-vazio-lixeira', '/trash'], ['35-vazio-receitas', '/recipes'], ['36-vazio-perguntar', '/chat']])
    await step(name, async () => { await go(route); if (name.includes('receitas')) await page.getByTestId('recipes-tab-mine').click() })
  await app.close()
}

// first run: a fresh profile
if (!only || only.some(o => o.startsWith('4'))) {
  const fresh = mkdtempSync(join(tmpdir(), 'goma-sys-first-'))
  writeFileSync(join(fresh, 'settings.json'), JSON.stringify({ theme }))
  Object.assign(env, { YOGURT_USER_DATA: fresh, YOGURT_FAKE_STEP_MS: '2500', YOGURT_FAKE_PERMISSIONS: 'unknown', YOGURT_FAKE_CALENDAR: 'notDetermined', YOGURT_FAKE_AI_CHOICE: '1' })
  ;({ app, page } = await launch(null))
  try {
    await page.getByTestId('intro-page').waitFor({ timeout: 30000 })
    await shot('40-boas-vindas')
    await page.getByTestId('intro-next').click()
    await page.getByTestId('ai-continue').waitFor({ timeout: 10000 })
    await shot('41-escolha-ia')
    await page.getByTestId('ai-continue').click()
    for (let n = 0; n < 6; n++) {
      const s = page.getByTestId('onboarding-step')
      try { await s.waitFor({ timeout: 4000 }) } catch { break }
      await shot(`42-passo-${n}-${await s.getAttribute('data-step')}`)
      await page.getByTestId('step-later').click().catch(() => {})
    }
    await shot('43-final')
  } catch (e) { console.log('  FAIL first run', e.message.split('\n')[0]) }
  await app.close()
}
console.log('screenshots in', out)
