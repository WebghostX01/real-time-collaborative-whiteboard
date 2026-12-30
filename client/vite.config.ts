import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const sharedDir = fileURLToPath(new URL('../shared', import.meta.url))

/**
 * Link previews need the image's full address. On Vercel the production
 * domain is known at build time; elsewhere set SITE_URL yourself. Without
 * either, the image path stays relative (fine for local builds).
 */
function siteUrl(): Plugin {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  const url = (process.env.SITE_URL ?? (vercel ? `https://${vercel}` : '')).replace(/\/$/, '')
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
