import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * The benchmark page. `pnpm bench` builds it for production and serves the
 * build; `pnpm bench:dev` serves it in development, to look at, with React's
 * slower development build.
 */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  logLevel: 'warn',
  build: { outDir: 'dist', emptyOutDir: true },
})
