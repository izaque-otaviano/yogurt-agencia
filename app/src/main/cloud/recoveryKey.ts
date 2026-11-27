// The recovery key the app makes on the first computer and asks for on every new one.
// 128 random bits, written as 28 Crockford base32 characters in 7 groups of 4 (the last 2 a checksum), e.g.
// K7QM-2XRP-9FWD-H4TN-8BVC-LJ6E-3MPA. Crockford's alphabet has no I, L, O or U, and reading tolerates
// lower case, spaces, missing dashes and the look-alikes O→0 and I/L→1.
import { createHash, randomBytes } from 'node:crypto'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const SECRET_BYTES = 16
const DATA_CHARS = 26 // ceil(128 / 5)

function toBase32(bytes: Uint8Array, chars: number): string {
  let bits = 0, value = 0, out = ''
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5 }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out.slice(0, chars)
}

function fromBase32(text: string, bytes: number): Uint8Array | null {
  const out = new Uint8Array(bytes)
  let bits = 0, value = 0, at = 0
  for (const ch of text) {
    const v = ALPHABET.indexOf(ch)
    if (v < 0) return null
    value = ((value << 5) | v) & 0xffff; bits += 5
    if (bits >= 8 && at < bytes) { out[at++] = (value >>> (bits - 8)) & 0xff; bits -= 8 }
  }
  return at === bytes ? out : null
}

function checksum(secret: Uint8Array): string {
  const h = createHash('sha256').update('yogurt-agencia recovery key v1').update(secret).digest()
  return ALPHABET[h[0] >>> 3] + ALPHABET[h[1] >>> 3]
}

/** Groups of four with dashes, the way the app shows it */
export function formatRecoveryKey(secret: Uint8Array): string {
  if (secret.length !== SECRET_BYTES) throw new Error('recovery key: wrong length')
  const chars = toBase32(secret, DATA_CHARS) + checksum(secret)
  return chars.match(/.{4}/g)!.join('-')
}

export function newRecoveryKey(): { secret: Uint8Array; text: string } {
  const secret = new Uint8Array(randomBytes(SECRET_BYTES))
  return { secret, text: formatRecoveryKey(secret) }
}

/** The secret in a typed key, or why it can't be read: 'length' (missing or extra characters) or 'typo' (checksum) */
export function parseRecoveryKey(typed: string): { secret: Uint8Array } | { error: 'length' | 'typo' } {
  const chars = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (chars.length !== DATA_CHARS + 2 || /[^0-9A-Z]/.test(chars) || /U/.test(chars)) return { error: 'length' }
  const secret = fromBase32(chars.slice(0, DATA_CHARS), SECRET_BYTES)
  if (!secret || checksum(secret) !== chars.slice(DATA_CHARS)) return { error: 'typo' }
  return { secret }
}
