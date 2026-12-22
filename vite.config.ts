import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    // Agent worktrees live under .claude/ and carry their own copies of the tests
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
