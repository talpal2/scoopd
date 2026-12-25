import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    // These use the practice database: npm run test:privacy
    exclude: ['tests/privacy/**'],
    // Made-up settings, so a test can never reach the real database
    env: {
      VITE_SUPABASE_URL: 'http://localhost:1',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'made-up-key',
    },
  },
})
