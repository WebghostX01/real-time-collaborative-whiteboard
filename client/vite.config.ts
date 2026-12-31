import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const sharedDir = fileURLToPath(new URL('../shared', import.meta.url))

/**
 * Link previews need the image's full address. Render (RENDER_EXTERNAL_URL),
 * Netlify (URL) and Vercel (VERCEL_PROJECT_PRODUCTION_URL) tell the build their site address; elsewhere
 * set SITE_URL yourself. Without any, the path stays relative (fine locally).
 */
function siteUrl(): Plugin {
  const netlify = process.env.NETLIFY === 'true' ? process.env.URL : undefined
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined
  const url = (process.env.SITE_URL ?? process.env.RENDER_EXTERNAL_URL ?? netlify ?? vercel ?? '').replace(/\/$/, '')
  return { name: 'inkroom-site-url', transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', url) }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), siteUrl()],
  resolve: {
    // `import ... from '@shared/types'` points at the repo's shared/ folder,
    // so the client and the server use the exact same types.
    alias: { '@shared': sharedDir },
  },
  server: {
    // shared/ sits outside client/, so let the dev server read files from the repo root.
    fs: { allow: ['..'] },
  },
})
