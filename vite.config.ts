import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import { appInfoDefine } from './scripts/app-info.mjs'

// https://vite.dev/config/
export default defineConfig({
  define: appInfoDefine,
  plugins: [react(), tailwindcss()],
  // The dev scanner does not look into the PDF worker: without this the page reloads on the first export
  optimizeDeps: { include: ['pdfmake/build/pdfmake', 'pdfmake/build/vfs_fonts'] },
  test: {
    // Agent worktrees live under .claude/ and carry their own copies of the tests
    exclude: [...configDefaults.exclude, '.claude/**', 'dist-electron/**', 'release/**'],
  },
})
