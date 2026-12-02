// Goma: Ajustes → Modelos de IA → API personalizada → AssemblyAI (fake mode). Usage: xvfb-run -a node e2e/assemblyai-tela.mjs <out>
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const out = process.argv[2] ?? join(tmpdir(), 'assembly'); mkdirSync(out, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'yg-asm-'))
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ theme: 'light', introSeen: true, welcomed: true, aiChosen: true, summaryLanguage: 'pt-BR' }))
const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js'), '--no-sandbox'], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, YOGURT_SYSTEM_LANGUAGES: 'pt-BR' } })
const page = await app.firstWindow()
await page.setViewportSize?.({ width: 1280, height: 900 })
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1280, 1000) })
await page.getByTestId('home').waitFor({ timeout: 60000 })
await page.evaluate(() => window.yogurt.nav.go('/settings/ai-models'))
await page.waitForTimeout(800)
await page.getByTestId('ai-one-custom').click()
await page.waitForTimeout(400)
await page.getByTestId('ai-preset-assemblyai-one').click()
await page.waitForTimeout(400)
await page.getByTestId('ai-preset-assemblyai-one').scrollIntoViewIfNeeded()
await page.screenshot({ path: join(out, 'assemblyai-form.png') })
await page.getByTestId('ai-new-key-one').fill('chave-de-teste')
await page.getByTestId('ai-new-save-one').click()
await page.waitForTimeout(800)
await page.screenshot({ path: join(out, 'assemblyai-salvo.png') })
console.log(await page.locator('.ai-provider').first().innerText())
await app.close()
