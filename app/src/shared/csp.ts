/**
 * The windows' Content-Security-Policy (a meta tag in the renderer's index.html, put there by electron.vite.config.ts).
 * Everything is local: fonts and pictures are bundled, avatars are drawn here as data: URIs (lib/avatar.ts), audio
 * plays from yogurt-audio:. Development adds the Vite server (its inline React refresh script and its websocket).
 */
export function contentSecurityPolicy(o: { dev?: boolean } = {}): string {
  const dev = o.dev ? { script: " 'unsafe-inline' http://localhost:* http://127.0.0.1:*", connect: ' ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:*' } : { script: '', connect: '' }
  return [
    "default-src 'self'",
    `script-src 'self'${dev.script}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' yogurt-audio: blob:",
    "font-src 'self' data:",
    `connect-src 'self' yogurt-audio:${dev.connect}`,
    "object-src 'none'",
    "base-uri 'none'",
  ].join('; ')
}
