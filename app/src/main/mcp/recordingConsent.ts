/** how long the person has to answer before an AI app's recording is refused */
export const CONSENT_TIMEOUT_MS = 30_000

/**
 * An AI app (MCP start_recording) may start a recording only once the person allowed it in Goma. ask shows the
 * question and resolves true for Allow; no answer within timeoutMs, an error or the signal aborting counts as a no.
 * Two asks at once share the one question on screen.
 */
export function createRecordingConsent(ask: (signal: AbortSignal) => Promise<boolean>, timeoutMs = CONSENT_TIMEOUT_MS): () => Promise<boolean> {
  let pending: Promise<boolean> | null = null
  return () => pending ??= (async () => {
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), timeoutMs)
    try {
      const timedOut = new Promise<boolean>((resolve) => stop.signal.addEventListener('abort', () => resolve(false), { once: true }))
      const answer = ask(stop.signal).then((yes) => yes === true && !stop.signal.aborted, () => false)
      return await Promise.race([answer, timedOut])
    } finally {
      clearTimeout(timer)
      stop.abort()
      pending = null
    }
  })()
}
