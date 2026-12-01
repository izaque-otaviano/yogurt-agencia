import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { contentSecurityPolicy } from './src/shared/csp'

export default defineConfig({
  main: {
    build: {
      // yauzl, yazl and zod are bundled in, so their licences go next to the bundle
      license: { fileName: 'LICENSES.txt' },
      externalizeDeps: { exclude: ['@yogurt/picker'] },
      rollupOptions: { input: { index: resolve('src/main/index.ts'), engine: resolve('src/engine/worker.ts') } },
    },
  },
  preload: {
    build: { rollupOptions: { input: { index: resolve('src/preload/index.ts') }, output: { format: 'cjs' } } },
  },
  renderer: {
    root: 'src/renderer',
    // shadcn-style imports: @/components/ui/…, @/lib/utils
    resolve: { alias: { '@': resolve('src/renderer/src') } },
    // minified: every window loads this bundle, about 23% smaller (Eric's audit: 5.2 MB → 4.0 MB)
    build: { minify: 'esbuild', license: { fileName: 'LICENSES.txt' }, rollupOptions: { input: resolve('src/renderer/index.html') } },
    plugins: [
      react(),
      tailwindcss(),
      {
        // Strict CSP for shipped builds (src/shared/csp.ts); dev adds the Vite server's inline refresh script and websocket.
        name: 'yogurt-csp',
        transformIndexHtml: (html: string, ctx: { server?: unknown }) =>
          html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy({ dev: !!ctx.server })}" />`),
      },
    ],
  },
})
