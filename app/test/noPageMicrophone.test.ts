import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { ALLOWED_PERMISSIONS } from '../src/main/windowSecurity'

/** every source file of the windows (renderer and preload) */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = join(dir, name)
    return statSync(file).isDirectory() ? sources(file) : /\.(ts|tsx)$/.test(name) ? [file] : []
  })
}

// Goma records with its native helpers in the main process. A page is never given the microphone, the camera or the
// screen (windowSecurity.ts), so no code in a window may ask for them: it could only fail, and would be the first
// thing to "fix" by loosening the permissions.
describe('the windows never record by themselves', () => {
  it('no page code asks the browser for the microphone, the camera or the screen', () => {
    const root = join(__dirname, '../src')
    const asks = [...sources(join(root, 'renderer')), ...sources(join(root, 'preload'))]
      .filter((file) => /\b(getUserMedia|getDisplayMedia|MediaRecorder)\s*\(/.test(readFileSync(file, 'utf8')))
    expect(asks).toEqual([])
  })
  it('the recorder look keeps only the controlled pill', async () => {
    const recorder = await import('../src/renderer/src/components/ui/tweenly-ai-recorder')
    expect(Object.keys(recorder)).toEqual(['RecorderPill'])
  })
  it('and the permissions stay as they are: copying only', () => {
    expect([...ALLOWED_PERMISSIONS]).toEqual(['clipboard-sanitized-write'])
  })
})
