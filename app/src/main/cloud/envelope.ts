// What goes to Google Drive: every file sealed with XChaCha20-Poly1305 under the account's data key, so Google
// (or anyone with the Google account alone) sees sizes and dates, never contents.
// A sealed file is: "YGA1" · 24-byte random nonce · ciphertext with its 16-byte tag. The associated data binds the
// box to its name, so a file can't be swapped for another (a task's change for a meeting's, say).
//
// Keys: a random 32-byte data key seals everything; the recovery key only wraps that data key (the "keyring" file).
// So a new recovery key is a new wrap, not a re-upload of every meeting.
import { createHash } from 'node:crypto'
import { ready, sodium } from '../companion/sodium'

const MAGIC = new TextEncoder().encode('YGA1')
const NONCE = 24
const TAG = 16
export const DATA_KEY_BYTES = 32

export { ready }

const adFor = (name: string) => new Uint8Array([...MAGIC, ...new TextEncoder().encode(name)])

export function seal(key: Uint8Array, name: string, plaintext: Uint8Array): Uint8Array {
  const s = sodium()
  const nonce = s.randombytes_buf(NONCE)
  const ct = s.crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, adFor(name), null, nonce, key)
  const out = new Uint8Array(MAGIC.length + NONCE + ct.length)
  out.set(MAGIC); out.set(nonce, MAGIC.length); out.set(ct, MAGIC.length + NONCE)
  return out
}

/** Throws when the file was changed, renamed, or sealed under another key */
export function open(key: Uint8Array, name: string, sealed: Uint8Array): Uint8Array {
  if (sealed.length < MAGIC.length + NONCE + TAG || MAGIC.some((b, i) => sealed[i] !== b)) throw new Error('envelope: not a Yogurt Agência file')
  try {
    return sodium().crypto_aead_xchacha20poly1305_ietf_decrypt(null, sealed.subarray(MAGIC.length + NONCE), adFor(name),
      sealed.subarray(MAGIC.length, MAGIC.length + NONCE), key)
  } catch {
    throw new Error('envelope: could not open (wrong key, or the file changed)')
  }
}

export const newDataKey = (): Uint8Array => sodium().randombytes_buf(DATA_KEY_BYTES)

/** The key that wraps the data key, from the recovery secret (BLAKE2b with its own context, never the secret itself) */
export function wrappingKey(recoverySecret: Uint8Array, account: string): Uint8Array {
  const salt = createHash('sha256').update('yogurt-agencia keyring v1\0').update(account.toLowerCase()).digest()
  return sodium().crypto_generichash(32, recoverySecret, salt)
}

export const KEYRING = 'keyring'
export const wrapDataKey = (recoverySecret: Uint8Array, account: string, dataKey: Uint8Array) =>
  seal(wrappingKey(recoverySecret, account), KEYRING, dataKey)
export const unwrapDataKey = (recoverySecret: Uint8Array, account: string, keyring: Uint8Array) =>
  open(wrappingKey(recoverySecret, account), KEYRING, keyring)
