import { defineConfig, devices } from '@playwright/test';

// `npm test` = `playwright test`. If server (:4000) and client (:5173) are already running they are
// reused; otherwise Playwright starts them (PostgreSQL must be up and migrated/seeded).
export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.js$/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run dev --workspace=server',
      url: 'http://localhost:4000/api/rooms',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'npm run dev --workspace=client',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
