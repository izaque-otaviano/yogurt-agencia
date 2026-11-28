// Goma: screenshots of Settings, Connections and the small windows, in light and dark.
// Run: pnpm -C app exec electron-vite build && xvfb-run -a node app/e2e/settings-telas.mjs <output folder>
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? join(tmpdir(), 'settings-telas'); mkdirSync(out, { recursive: true })
for (const scheme of ['light', 'dark']) {
  const profile = mkdtempSync(join(tmpdir(), 'yg-set-'))
  writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: scheme, myName: 'Izaque', introSeen: true, welcomed: true, summaryLanguage: 'pt-BR', aiChosen: true, myContext: 'Sou sócio de uma agência.' }))
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR', YOGURT_BACKGROUND: '1' } })
  const page = await app.firstWindow()
  page.on('pageerror', e => console.log('  pageerror', e.message))
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1280, 820); w.center() })
  await page.getByTestId('home').waitFor({ timeout: 60000 })
  await page.emulateMedia({ colorScheme: scheme })
  const shot = async (name, p = page) => { await p.waitForTimeout(600); await p.screenshot({ path: join(out, `${scheme}-${name}.png`) }); console.log('  ok', scheme, name) }
  const go = async (route) => { await app.evaluate(({ BrowserWindow }, r) => BrowserWindow.getAllWindows()[0].webContents.send('nav:go', r), route).catch(() => {}) }
  await page.keyboard.press('Control+,')
  await page.getByTestId('settings').waitFor()
  await shot('ajustes-geral')
  for (const id of ['recording', 'ai-models', 'my-context', 'notifications', 'data', 'updates', 'about']) {
    await page.getByTestId('settings-nav-' + id).click(); await shot('ajustes-' + id)
  }
  await page.getByTestId('settings-nav-calendars').click().then(() => shot('ajustes-calendars')).catch(e => console.log('  no calendars', e.message.split('\n')[0]))
  await page.getByTestId('settings-nav-account').click(); await shot('ajustes-account')
  await page.setViewportSize({ width: 700, height: 800 }).catch(() => {})
  await shot('ajustes-estreito')
  await page.setViewportSize({ width: 1280, height: 820 }).catch(() => {})
  // connections: via the app's own navigation
  await page.evaluate(() => window.yogurt.nav.go('/connections'))
  await page.getByTestId('connections').waitFor({ timeout: 8000 }).catch(e => console.log('  no connections', e.message.split('\n')[0]))
  await shot('conexoes')
  await page.getByTestId('connection-calendar-add').click().catch(() => {}); await shot('conexoes-link')
  // corner menu
  await page.getByTestId('corner-menu-button').click().catch(() => {}); await shot('menu-canto')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+/'); await shot('dialogo-atalhos'); await page.keyboard.press('Escape')
  await app.close()
}
