import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy } from '../src/shared/csp'

describe("the windows' Content-Security-Policy", () => {
  it('shipped builds: local only, no inline or remote scripts, no plugins, no <base>', () => {
    const csp = contentSecurityPolicy()
    expect(csp).toBe("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' yogurt-audio: blob:; font-src 'self' data:; connect-src 'self' yogurt-audio:; object-src 'none'; base-uri 'none'")
    expect(csp).not.toMatch(/https?:|ws:|unsafe-eval/)
  })
  it('development adds only the local Vite server', () => {
    const csp = contentSecurityPolicy({ dev: true })
    expect(csp).toContain("connect-src 'self' yogurt-audio: ws://localhost:*")
    expect(csp.match(/https?:\/\/[^ ;]+/g)!.every((o) => /^http:\/\/(localhost|127\.0\.0\.1):\*$/.test(o))).toBe(true)
  })
})
