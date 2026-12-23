import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const sharedDir = fileURLToPath(new URL('../shared', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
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
