import { describe, expect, it, beforeAll } from 'vitest'
import { formatRecoveryKey, newRecoveryKey, parseRecoveryKey } from '../src/main/cloud/recoveryKey'
import { newDataKey, open, ready, seal, unwrapDataKey, wrapDataKey } from '../src/main/cloud/envelope'

beforeAll(async () => { await ready() })

describe('recovery key', () => {
  it('is 7 groups of 4 and reads back', () => {
    const { secret, text } = newRecoveryKey()
    expect(text).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/)
    expect(parseRecoveryKey(text)).toEqual({ secret })
  })
  it('forgives case, spaces, missing dashes and look-alikes', () => {
    const secret = new Uint8Array(16).fill(0)
    const text = formatRecoveryKey(secret)
    expect(text.startsWith('0000')).toBe(true)
    expect(parseRecoveryKey(text.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o'))).toEqual({ secret })
  })
  it('catches a typo and a short key', () => {
    const { text } = newRecoveryKey()
    const swapped = text.slice(0, 5) + (text[5] === 'A' ? 'B' : 'A') + text.slice(6)
    expect(parseRecoveryKey(swapped)).toEqual({ error: 'typo' })
    expect(parseRecoveryKey(text.slice(0, 20))).toEqual({ error: 'length' })
  })
})

describe('envelope', () => {
  it('seals and opens, and refuses another name, another key or a changed byte', () => {
    const key = newDataKey(), data = new TextEncoder().encode('Home v2 aprovada pela Marina')
    const box = seal(key, 'meetings/m1', data)
    expect(new TextDecoder().decode(open(key, 'meetings/m1', box))).toBe('Home v2 aprovada pela Marina')
    expect(() => open(key, 'meetings/m2', box)).toThrow()
    expect(() => open(newDataKey(), 'meetings/m1', box)).toThrow()
    const changed = box.slice(); changed[changed.length - 1] ^= 1
    expect(() => open(key, 'meetings/m1', changed)).toThrow()
  })
  it('the recovery key unwraps the data key only for the same account', () => {
    const { secret } = newRecoveryKey(), dataKey = newDataKey()
    const keyring = wrapDataKey(secret, 'eu@gmail.com', dataKey)
    expect(unwrapDataKey(secret, 'EU@gmail.com', keyring)).toEqual(dataKey)
    expect(() => unwrapDataKey(secret, 'outro@gmail.com', keyring)).toThrow()
    expect(() => unwrapDataKey(newRecoveryKey().secret, 'eu@gmail.com', keyring)).toThrow()
  })
})
