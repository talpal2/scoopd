import { defineConfig, devices } from '@playwright/test'
import { PRACTICE_URL } from './tests/privacy/practice.js'

const APP = 'http://localhost:4199'
const APP_FOLDER = 'node_modules/.robot-app'

// The robot check: npm run test:robot
export default defineConfig({
  testDir: 'tests/robot',
  testMatch: '*.robot.js',
  // One at a time, since every run-through uses the same made-up member
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  // GitHub tries once more, so a slow moment on the internet isn't reported as a broken app
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: APP,
    serviceWorkers: 'block',
    actionTimeout: 15000,
    screenshot: 'only-on-failure',
  },
  // iPhones draw every page with Safari's engine (webkit), even in Chrome, so the robot
  // does everything on both kinds of phone
  projects: [
    { name: 'Android', use: devices['Pixel 7'] },
    { name: 'iPhone', use: devices['iPhone 15'] },
  ],
  // Builds the app the way the live site is built, but on the practice database.
  // These settings win over the ones in .env, which can point at the live database.
  webServer: {
    command: `npx vite build --outDir ${APP_FOLDER} --logLevel warn && npx vite preview --outDir ${APP_FOLDER} --port 4199 --strictPort`,
    url: APP,
    timeout: 120000,
    // Lets it close properly, or the next run is told that the app is already running
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    env: {
      VITE_SUPABASE_URL: PRACTICE_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: process.env.PRACTICE_KEY || '',
      // No map services, which have monthly limits
      VITE_GEOAPIFY_API_KEY: '',
      VITE_OVERTURE_API_KEY: '',
      VITE_CARTO_API_KEY: '',
    },
  },
})
