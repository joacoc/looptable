import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Interactive showcase for looptable.
 * Run `pnpm showcase` for development or `pnpm showcase:build` to bundle.
 */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [tailwindcss(), react()],
  resolve: {
    alias: {
      looptable: path.resolve(
        import.meta.dirname,
        '../../packages/looptable/src/index.ts',
      ),
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
})
