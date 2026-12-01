// Goma: the live meter in the note's recording bar, the "can't hear" chip, and Ajustes → Gravação → Testar gravação
// (fake mode: the wav fixtures stand in for the mic and the call). Usage: xvfb-run -a node e2e/live-levels.mjs <out folder>
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'live-levels'); mkdirSync(out, { recursive: true })
const main = join(import.meta.dirname, '../out/main/index.js')
const profile = (settings) => { const dir = mkdtempSync(join(tmpdir(), 'yg-ll-')); writeFileSync(join(dir, 'settings.json'), JSON.stringify(settings)); return dir }
const base = { myName: 'Izaque', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true }
const launch = async (dir, env = {}, scheme = 'light') => {
  const app = await electron.launch({ args: [main, '--no-sandbox'], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: dir, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_FAKE_PERMISSIONS: 'granted', ...env } })
  const page = await app.firstWindow()
  await page.emulateMedia({ colorScheme: scheme })
  return { app, page }
}
const newNote = (page) => page.getByTestId('new-note').or(page.getByTestId('past-empty').getByRole('button')).first().click()
const tests = () => readdirSync(tmpdir()).filter((f) => f.startsWith('goma-test-recording-'))
const shot = (page, name) => page.screenshot({ path: join(out, name) })

for (const theme of ['light', 'dark']) {
  const { app, page } = await launch(profile({ ...base, theme }), {}, theme)
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  await newNote(page)
  await page.getByTestId('rec-meter').waitFor({ timeout: 30000 })
  await page.waitForTimeout(6500)
  console.log(theme, 'meter', await page.getByTestId('rec-meter-me').getAttribute('data-level'), await page.getByTestId('rec-meter-them').getAttribute('data-level'))
  await shot(page, `${theme}-rec-bar.png`)
  await page.getByTestId('rec-bar').screenshot({ path: join(out, `${theme}-rec-bar-clip.png`) })
  const { meetingId } = await page.evaluate(() => window.yogurt.widget.state())
  // while recording the test is off
  await page.evaluate(() => window.yogurt.nav.go('/settings/recording'))
  await page.getByTestId('test-recording').waitFor()
  console.log(theme, 'test disabled while recording:', await page.getByTestId('test-recording-start').isDisabled())
  console.log(theme, 'refused by main while recording:', JSON.stringify(await page.evaluate(() => window.yogurt.audio.test())))
  await shot(page, `${theme}-settings-busy.png`)
  await page.evaluate((id) => window.yogurt.meetings.stop(id), meetingId)
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.yogurt.nav.go('/settings/recording'))
  const start = page.getByTestId('test-recording-start')
  await start.waitFor()
  for (let i = 0; i < 50 && await start.isDisabled(); i++) await page.waitForTimeout(200)
  await start.click()
  await page.waitForTimeout(3000)
  console.log(theme, 'temp folders during test:', tests().length)
  await shot(page, `${theme}-test-running.png`)
  await page.locator('[data-testid="test-recording"][data-phase="done"]').waitFor({ timeout: 30000 })
  await page.waitForTimeout(400)
  console.log(theme, 'temp folders after test:', tests().length)
  console.log(await page.getByTestId('test-recording').innerText())
  await shot(page, `${theme}-test-result.png`)
  await app.close()
}

// the call goes quiet while the mic talks: the chip shows after 20 s
{
  const { app, page } = await launch(profile({ ...base, theme: 'dark' }), { YOGURT_FAKE_SILENT_TRACK: 'them' }, 'dark')
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  await newNote(page)
  await page.getByTestId('silent-track').waitFor({ timeout: 40000 })
  console.log('chip:', await page.getByTestId('silent-track').getAttribute('data-track'), await page.getByTestId('silent-track').innerText())
  await shot(page, 'silent-chip.png')
  await page.getByTestId('silent-track-fix').click()
  await page.getByTestId('test-recording').waitFor()
  await shot(page, 'silent-chip-settings.png')
  await app.close()
}

// the end of the first run offers the test once
{
  const { app, page } = await launch(profile({ theme: 'light', summaryLanguage: 'pt-BR', aiChosen: true }))
  await page.getByTestId('intro-next').click()
  for (let i = 0; i < 10 && !(await page.getByTestId('onboarding-test').isVisible()); i++) {
    const later = page.getByTestId('step-later')
    if (await later.isVisible()) await later.click(); else await page.waitForTimeout(500)
  }
  await page.getByTestId('onboarding-test').waitFor({ timeout: 20000 })
  await shot(page, 'onboarding-test.png')
  await page.getByTestId('test-recording-start').click()
  await page.waitForTimeout(3000)
  await shot(page, 'onboarding-test-running.png')
  await page.locator('[data-testid="test-recording"][data-phase="done"]').waitFor({ timeout: 30000 })
  await page.waitForTimeout(400)
  await shot(page, 'onboarding-test-result.png')
  await page.getByTestId('test-recording-continue').click()
  await page.getByTestId('onboarding-test').waitFor({ state: 'detached', timeout: 10000 })
  console.log('onboarding continued past the test')
  await app.close()
}
