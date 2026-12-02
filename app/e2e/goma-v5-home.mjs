// Goma 0.5, Início as the "linha do dia": real-app screenshots with a realistic day (finished meetings with notes and
// tasks, one being transcribed, the "agora" marker, upcoming events), the calendar states, the empty first day and 200 meetings.
// Run: npx electron-vite build && xvfb-run -a node e2e/goma-v5-home.mjs <output folder> [light|dark] [widths, e.g. 900,1280] [day|states|many|all]
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// the screenshots are of an afternoon, whatever the hour on this machine: a zone where it is about 14:30 now
const utc = new Date().getUTCHours() + new Date().getUTCMinutes() / 60
const shift = Math.round(utc - 14.5)
process.env.TZ = process.env.HOME_TZ ?? `Etc/GMT${shift >= 12 ? `-${24 - shift}` : shift >= 0 ? `+${shift}` : `${shift}`}`

const out = process.argv[2] ?? join(tmpdir(), 'goma-v5-home'); mkdirSync(out, { recursive: true })
const theme = process.argv[3] ?? 'light'
const widths = (process.argv[4] ?? '1280').split(',').map(Number)
const which = process.argv[5] ?? 'all'
const base = { theme, myName: 'Ana', summaryLanguage: 'pt-BR', introSeen: true, welcomed: true, aiChosen: true }
const MIN = 60_000
const today = (h, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime() }

const launch = async (profile, width = 1280, extra = {}) => {
  const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_PLATFORM: process.env.SHELL_PLATFORM ?? 'darwin', ...extra }
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  await app.evaluate(({ BrowserWindow }, w) => { const win = BrowserWindow.getAllWindows()[0]; win.setSize(w, w < 1000 ? 720 : 860); win.center() }, width)
  await page.emulateMedia({ colorScheme: theme })
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  const fake = (fn, arg) => app.evaluate((_e, [fn, arg]) => globalThis.__fake__[fn](arg), [fn, arg])
  const size = (w, h = w < 1000 ? 720 : 860) => app.evaluate(({ BrowserWindow }, [w, h]) => { BrowserWindow.getAllWindows()[0].setSize(w, h) }, [w, h])
  return { app, page, fake, size }
}
const newProfile = (name) => { const dir = mkdtempSync(join(tmpdir(), `goma-v5-${name}-`)); writeFileSync(join(dir, 'settings.json'), JSON.stringify(base)); return dir }
const shooter = (page, tag) => async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${theme}-${tag}-${name}.png`) }); console.log('  ok', tag, name) }
const revisit = async (page) => { await page.getByTestId('nav-people').click(); await page.getByTestId('nav-home').click(); await page.getByTestId('home').waitFor() }
// no horizontal scroll and no clipped text in the timeline, measured in the page
const audit = (page) => page.evaluate(() => {
  const lib = document.querySelector('.native-library'), bad = []
  if (lib && lib.scrollWidth > lib.clientWidth + 1) bad.push(`library scrolls sideways ${lib.scrollWidth}>${lib.clientWidth}`)
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('page scrolls sideways')
  for (const el of document.querySelectorAll('.day-line button, .day-line .shell-btn, .home-ask')) { const r = el.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2)) bad.push(`clipped: ${el.textContent?.trim().slice(0, 30)}`) }
  return bad
})

const P = {
  marina: { name: 'Marina Souza', email: 'marina@estudionorte.com.br' }, carlos: { name: 'Carlos Lima', email: 'carlos@estudionorte.com.br' },
  paula: { name: 'Paula Lima', email: 'paula@atelieriris.com.br' }, rafa: { name: 'Rafa Dias', email: 'rafa.dias@gmail.com' },
  bia: { name: 'Beatriz Antunes', email: 'bia@cantinabella.com.br' }, joao: { name: 'João Pedro Albuquerque', email: 'joao@cantinabella.com.br' },
  lu: { name: 'Luciana Prado', email: 'lu@goma.example' }, teo: { name: 'Teo Martins', email: 'teo@goma.example' },
}
const crowd = ['Ana Clara Figueiredo', 'Bruno Tavares', 'Camila Rocha', 'Diego Nogueira', 'Elisa Monteiro', 'Fábio Queiroz', 'Gabriela Sá', 'Heitor Brandão', 'Isabela Couto', 'Jorge Amaral', 'Karina Lopes', 'Leandro Vidal'].map(name => ({ name, email: `${name.split(' ')[0].toLowerCase()}@estudionorte.com.br` }))
const LONG = 'Revisão trimestral de resultados, mídia paga e calendário editorial com o Estúdio Norte (Q4)'

function seedDay(profile, folders) {
  const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
  const add = (o) => {
    const id = randomUUID(), minutes = o.minutes ?? 45
    db.prepare('INSERT INTO meetings (id,title,started_at,ended_at,attendees,state,starred,duration_ms,transcription_state,transcription_pending) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id, o.title, o.at, o.at + minutes * MIN, JSON.stringify(o.people ?? []), 'done', o.starred ? 1 : 0, minutes * MIN, o.transcription ?? null, 0)
    if (o.notes !== undefined) db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(id, '', o.notes)
    if (o.folder && folders[o.folder]) db.prepare('INSERT INTO folder_meetings (folder_id,meeting_id,added_at) VALUES (?,?,?)').run(folders[o.folder], id, Date.now())
    for (const [i, task] of (o.tasks ?? []).entries()) db.prepare('INSERT INTO project_tasks (id,folder_id,title,owner,due,status,source_id,at_ms,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(randomUUID(), folders[o.folder], task, i % 2 ? 'Marina' : 'Ana', '', 'open', id, 60_000 * (i + 1), Date.now())
    for (const [i, line] of (o.lines ?? []).entries()) db.prepare('INSERT INTO segments (meeting_id,track,start_ms,end_ms,text,speaker) VALUES (?,?,?,?,?,?)').run(id, i % 2 ? 'them' : 'me', i * 9000, i * 9000 + 7000, line, i % 2 ? 'Marina Souza' : null)
    return id
  }
  const day = (n, h, m = 0) => today(h, m) - n * 86_400_000
  // today
  add({ title: 'Kickoff do site novo, Ateliê Íris', at: today(9), minutes: 50, people: [P.paula, P.lu], folder: 'Ateliê Íris', starred: true,
    notes: '## Decisões\n- O site novo entra no ar em 12 de janeiro, com a loja numa segunda fase.\n- A Paula aprova o mapa do site até sexta.\n## Próximos passos\n- Enviar proposta de fotos', tasks: ['Enviar o mapa do site para aprovação', 'Levantar referências de fotografia', 'Orçar a segunda fase da loja'],
    lines: ['Vamos começar pelo prazo do site.', 'Para mim o ideal é janeiro, antes da coleção nova.'] })
  add({ title: LONG, at: today(10, 30), minutes: 118, people: [P.marina, P.carlos, ...crowd.slice(0, 10)], folder: 'Estúdio Norte',
    notes: '## Resultados\n- O custo por lead caiu 18% com a campanha de remarketing; a verba de dezembro sobe para R$ 12 mil.\n- Calendário editorial fechado até fevereiro.', tasks: ['Redistribuir a verba de dezembro'] })
  add({ title: 'Alinhamento de mídia paga', at: today(13), minutes: 32, people: [P.teo], transcription: 'transcribing' })
  // earlier days
  add({ title: 'Ajustes do cardápio digital', at: day(1, 16), minutes: 45, people: [P.bia, P.joao], folder: 'Cantina Bella', notes: '## Decisões\n- Fotos novas dos pratos principais antes do lançamento.', tasks: ['Agendar sessão de fotos'] })
  add({ title: 'Alinhamento semanal da equipe', at: day(1, 11), minutes: 28, people: [P.lu, P.teo, P.rafa], notes: '- Rafa assume o atendimento da Cantina Bella.' })
  add({ title: 'Apresentação da identidade visual', at: day(1, 9, 30), minutes: 62, people: [P.paula], folder: 'Ateliê Íris', starred: true, notes: '- Aprovada a opção B do logotipo, com ajuste na cor.' })
  add({ title: 'Ideias soltas para a campanha de verão', at: day(2, 17, 15), minutes: 12, people: [], notes: 'Testar vídeos curtos com bastidores.' })
  add({ title: 'Revisão da home, Estúdio Norte', at: day(2, 14), minutes: 47, people: [P.marina, P.carlos], folder: 'Estúdio Norte', notes: '- Seguir com a versão 2 da home.' })
  add({ title: 'Entrevista: pessoa de atendimento', at: day(3, 10), minutes: 40, people: [{ name: 'Sofia Reis', email: 'sofia.reis@gmail.com' }], transcription: 'error' })
  add({ title: 'Fechamento do mês com a contabilidade e planejamento financeiro do primeiro trimestre', at: day(6, 15), minutes: 75, people: [P.rafa, P.lu], folder: 'Agência interna com um nome de pasta bem comprido', notes: '- Reajuste dos contratos em fevereiro.' })
  add({ title: 'Briefing do vídeo institucional', at: day(9, 10), minutes: 35, people: [P.marina], folder: 'Estúdio Norte', notes: '- Roteiro até dia 10.' })
  db.close()
}
const events = (rich = true) => {
  const now = Date.now(), e = (id, title, start, minutes, people, url = null) => ({ id, title, start: new Date(start).toISOString(), end: new Date(start + minutes * MIN).toISOString(), calendar: 'Trabalho', calendarId: 'work', calendarSource: 'Conta de exemplo', url, attendees: people })
  const tomorrow = today(10) + 86_400_000
  return [
    e('ev-cardapio', 'Aprovação do cardápio digital, Cantina Bella', now + 12 * MIN, 45, [P.bia, P.joao, P.rafa], 'https://meet.google.com/abc-defg-hij'),
    ...(rich ? [e('ev-long', `${LONG} e próximos passos`, now + 95 * MIN, 60, [P.marina, P.carlos, ...crowd], 'https://meet.google.com/xyz-abcd-efg'),
      e('ev-11', '1:1 com o Rafa', now + 200 * MIN, 30, [P.rafa])] : []),
    e('ev-amanha', 'Planejamento de janeiro', tomorrow, 60, [P.lu, P.teo]),
    ...(rich ? [e('ev-amanha2', 'Almoço com a Paula', tomorrow + 180 * MIN, 90, [P.paula])] : []),
  ]
}

async function dayScenario() {
  const profile = newProfile('day')
  let s = await launch(profile)
  const folders = {}
  for (const [name, color] of [['Estúdio Norte', 'orange'], ['Ateliê Íris', 'green'], ['Cantina Bella', 'blue'], ['Agência interna com um nome de pasta bem comprido', 'violet']]) {
    await s.page.evaluate(([n, c]) => window.yogurt.folders.create(n, { color: c, icon: 'folder' }), [name, color]).catch(e => console.log('  folder', e.message.split('\n')[0]))
  }
  for (const f of await s.page.evaluate(() => window.yogurt.folders.list())) folders[f.name] = f.id
  await s.app.close()
  seedDay(profile, folders)
  for (const width of widths) {
    s = await launch(profile, width)
    const { page, fake } = s, shot = shooter(page, `${width}-dia`)
    await fake('calendarEvents', events())
    await revisit(page)
    await page.locator('[data-testid=day-event]').first().waitFor({ timeout: 8000 }).catch(() => console.log('  no day-event'))
    // a meeting on its way through transcription, as the main process reports it
    const cards = await page.evaluate(() => window.yogurt.meetings.cards({ limit: 40 }))
    const busy = cards.find(c => c.title === 'Alinhamento de mídia paga')
    if (busy) await s.app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows()[0].webContents.send('processing:changed', { meetingId: id, stage: 'transcribing', since: Date.now() - 40_000, updatedAt: Date.now(), engine: { kind: 'local' }, audio: { doneMs: 13 * 60_000, totalMs: 32 * 60_000 } }), busy.id)
    // the Agenda panel as the person left it: closed first (the timeline alone), then open
    if (await page.locator('#home-agenda-toggle[aria-expanded=true]').count()) await page.locator('#home-agenda-toggle').click()
    await shot('01-linha')
    console.log('  audit', width, JSON.stringify(await audit(page)))
    await page.locator('.native-library').evaluate(el => el.scrollTo(0, 520)); await shot('02-historico')
    await page.locator('.native-library').evaluate(el => el.scrollTo(0, 0))
    await page.locator('#home-agenda-toggle').click(); await shot('03-com-agenda')
    console.log('  audit agenda', width, JSON.stringify(await audit(page)))
    await page.locator('#home-agenda-toggle').click()
    if (width === widths[0]) {
      await page.getByTestId('past-note').first().hover(); await shot('04-hover')
      await page.getByTestId('past-note').first().click({ button: 'right' }); await shot('05-menu'); await page.keyboard.press('Escape')
      await page.getByTestId('past-note').nth(0).click({ modifiers: ['Meta'] }); await page.getByTestId('past-note').nth(3).click({ modifiers: ['Meta'] }); await shot('06-selecao'); await page.keyboard.press('Escape')
      await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await shot('07-foco')
      await page.locator('h1').first().click(); await page.keyboard.press('Meta+k'); await page.getByTestId('search').waitFor({ timeout: 3000 }); await shot('08-busca')
      await page.keyboard.type('mar'); await shot('09-busca-texto'); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
      if (await page.getByTestId('search').count()) await page.keyboard.press('Escape')
      await page.getByTestId('sidebar-collapse').click(); await shot('10-sidebar-recolhida'); await page.getByTestId('sidebar-expand').click()
      // recording now: the row of the meeting being recorded sits on the "agora" marker
      await page.evaluate(() => window.yogurt.meetings.start('ev-cardapio')); await page.waitForTimeout(1500)
      await page.getByTestId('nav-home').click(); await page.getByTestId('home').waitFor(); await shot('11-gravando')
      const rec = await page.evaluate(() => window.yogurt.widget.state()); if (rec?.meetingId) await page.evaluate(id => window.yogurt.meetings.stop(id), rec.meetingId)
    }
    await s.app.close()
  }
}

async function statesScenario() {
  for (const width of widths) {
    const profile = newProfile('states')
    const s = await launch(profile, width)
    const { page, fake } = s, shot = shooter(page, `${width}-estado`)
    if (await page.locator('#home-agenda-toggle[aria-expanded=true]').count()) await page.locator('#home-agenda-toggle').click()
    await fake('calendarEvents', events(false)); await revisit(page); await shot('20-primeiro-dia-com-agenda')
    await fake('calendarEvents', []); await revisit(page); await shot('21-primeiro-dia-sem-eventos')
    await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }); window.dispatchEvent(new Event('offline')) }); await shot('22-offline')
    await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { value: true, configurable: true }); window.dispatchEvent(new Event('online')) })
    await fake('calendarStatus', 'notDetermined'); await revisit(page); await shot('23-sem-agenda')
    await fake('calendarStatus', 'denied'); await revisit(page); await shot('24-agenda-negada')
    await fake('calendarStatus', 'error'); await revisit(page); await shot('25-agenda-erro')
    console.log('  audit', width, JSON.stringify(await audit(page)))
    await s.app.close()
  }
}

async function manyScenario() {
  const profile = newProfile('many')
  let s = await launch(profile, widths[0])
  await s.fake('manyMeetings', 200); await s.app.close()
  for (const width of widths) {
    s = await launch(profile, width)
    const { page, fake } = s, shot = shooter(page, `${width}-muitas`)
    if (await page.locator('#home-agenda-toggle[aria-expanded=true]').count()) await page.locator('#home-agenda-toggle').click()
    await fake('calendarEvents', events()); await revisit(page); await shot('30-topo')
    const t0 = Date.now()
    for (let n = 0; n < 12; n++) { await page.locator('.native-library').evaluate(el => el.scrollTo(0, el.scrollHeight)); await page.waitForTimeout(250) }
    console.log('  rows', await page.getByTestId('past-note').count(), 'in', Date.now() - t0, 'ms', JSON.stringify(await audit(page)))
    await shot('31-fim')
    await s.app.close()
  }
}

if (which === 'all' || which === 'day') await dayScenario()
if (which === 'all' || which === 'states') await statesScenario()
if (which === 'all' || which === 'many') await manyScenario()
