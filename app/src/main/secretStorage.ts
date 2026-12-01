import { secretLabels } from '../shared/secretLabels'

/** the part of Electron's safeStorage used here (injected for tests) */
export type SafeStorage = {
  isEncryptionAvailable(): boolean
  encryptString(plain: string): Buffer
  decryptString(sealed: Buffer): string
  /** Linux only: which keychain Chromium chose; 'basic_text' is a fixed key, not a keychain */
  getSelectedStorageBackend?(): string
}

/** A key, token or calendar address was not saved: the system keychain can't encrypt it. Its message is for the person. */
export class SecretStorageUnavailable extends Error {
  constructor() { super(secretLabels().noKeychain); this.name = 'SecretStorageUnavailable' }
}

/** Does this computer really encrypt what safeStorage seals? Off, or Linux's 'basic_text' (a key built into Chromium): no */
export function secureStorageReady(s: SafeStorage): boolean {
  if (!s.isEncryptionAvailable()) return false
  try { return s.getSelectedStorageBackend?.() !== 'basic_text' } catch { return true }
}

/**
 * Seals secrets with the system keychain. Without a real one, seal refuses (SecretStorageUnavailable) instead of
 * keeping them readable on disk. lenient keeps the old fallback (scrambled, 'b:'): only fake mode (tests) and data
 * that is no API key or token use it. open still reads what older versions saved ('b:', 'p:').
 */
export function createSecretSealer(s: SafeStorage, o: { lenient?: boolean } = {}) {
  const seal = (plain: string): string => {
    if (o.lenient) return s.isEncryptionAvailable() ? `k:${s.encryptString(plain).toString('base64')}` : `b:${Buffer.from(plain).toString('base64')}`
    if (!secureStorageReady(s)) throw new SecretStorageUnavailable()
    return `k:${s.encryptString(plain).toString('base64')}`
  }
  const open = (sealed: string): string => (sealed.startsWith('k:') ? s.decryptString(Buffer.from(sealed.slice(2), 'base64'))
    : sealed.startsWith('b:') ? Buffer.from(sealed.slice(2), 'base64').toString() : sealed.replace(/^p:/, ''))
  return { seal, open }
}
