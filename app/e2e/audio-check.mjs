// Goma: opens a stopped meeting with saved audio and shows the audio check (fake mode, wav stand-ins)
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'audio-check'); mkdirSync(out, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'yg-ac-'))
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: 'light', myName: 'Izaque', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true }))
const env = { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR' }
const launch = async () => { const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env }); const page = await app.firstWindow(); await page.getByTestId('home').waitFor({ timeout: 60000 }); return { app, page } }
let { app } = await launch(); await app.close()
const id = randomUUID(), at = Date.now() - 3600_000
const db = new DatabaseSync(join(profile, 'yogurt.db'), { timeout: 5000 })
db.prepare("INSERT INTO meetings (id,title,started_at,ended_at,attendees,state) VALUES (?,?,?,?,?,'done')").run(id, 'Revisão da home', at, at + 60_000, '[]')
db.prepare('INSERT INTO notes (meeting_id,mine,enhanced) VALUES (?,?,?)').run(id, '', '## Resumo\n- teste')
db.close()
const dir = join(profile, 'meetings', id); mkdirSync(dir, { recursive: true })
copyFileSync(join(import.meta.dirname, 'fixtures/meeting-me.wav'), join(dir, 'me.wav'))   // them.wav is left out: "no file for this track"
;({ app } = await launch())
const page = await app.firstWindow()
await page.evaluate((id) => window.yogurt.nav.go(`/note/${id}`), id)
await page.getByTestId('note-menu-button').click()
await page.getByTestId('note-audio-check').click()
await page.getByTestId('audio-check-me').waitFor({ timeout: 30000 })
await page.waitForTimeout(500)
await page.screenshot({ path: join(out, 'audio-check.png') })
console.log(await page.getByTestId('audio-check').innerText())
await app.close()
