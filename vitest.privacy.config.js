import { defineConfig } from 'vitest/config'

// The privacy tests, which use the practice database. `npm test` leaves them out.
export default defineConfig({
  test: {
    include: ['tests/privacy/**/*.test.js'],
    testTimeout: 30000,
    hookTimeout: 60000,
  },
})
