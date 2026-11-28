// API keys for cloud AI providers, kept apart from settings.json: each sealed by the system keychain (safeStorage) in
// ai-keys.json, so a key is never in settings, a backup, an export, sync or a log. Only the main process reads them.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

export function createKeyStore(d: { file: string; seal: (plain: string) => string; open: (sealed: string) => string }) {
  const read = (): Record<string, string> => { try { return existsSync(d.file) ? JSON.parse(readFileSync(d.file, 'utf8')) : {} } catch { return {} } }
  const write = (all: Record<string, string>) => {
    if (Object.keys(all).length) writeFileSync(d.file, JSON.stringify(all), { mode: 0o600 }); else rmSync(d.file, { force: true })
  }
  return {
    has: (provider: string) => !!read()[provider],
    get(provider: string): string | null { const s = read()[provider]; if (!s) return null; try { return d.open(s) } catch { return null } },
    set(provider: string, key: string) { write({ ...read(), [provider]: d.seal(key.trim()) }) },
    remove(provider: string) { const all = read(); delete all[provider]; write(all) },
    /** "gsk_…a1B2": enough to recognise a key, never the key */
    hint(provider: string): string | null { const k = this.get(provider); return k ? `${k.slice(0, 4)}…${k.slice(-4)}` : null },
  }
}
export type KeyStore = ReturnType<typeof createKeyStore>
