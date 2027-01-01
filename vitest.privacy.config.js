import { defineConfig } from 'vitest/config'

// The privacy tests, which use the practice database. `npm test` leaves them out.
export default defineConfig({
  test: {
    include: ['tests/privacy/**/*.test.js'],
    // Deleting an account takes many steps, and the free practice database can be slow
    testTimeout: 90000,
    hookTimeout: 60000,
  },
})
