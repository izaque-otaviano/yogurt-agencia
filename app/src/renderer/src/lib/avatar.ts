import { createAvatar } from '@dicebear/core'
import { micah } from '@dicebear/collection'

const cache = new Map<string, string>()

/**
 * A DiceBear "micah" avatar drawn on this computer, as a data: URI.
 * Never fetched from api.dicebear.com: the window's CSP only allows local images,
 * and people's names must not leave the computer.
 */
export function avatarFor(seed: string): string {
  let uri = cache.get(seed)
  if (!uri) {
    uri = createAvatar(micah, { seed, backgroundColor: ['b6e3f4', 'c0aede', 'd1d4f9'] }).toDataUri()
    cache.set(seed, uri)
  }
  return uri
}
