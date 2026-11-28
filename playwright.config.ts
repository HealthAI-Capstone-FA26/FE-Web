import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.USABILITY_BASE_URL || 'http://localhost:5173';

export default defineConfig({
  testDir: './tests/usability',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 210_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report/usability', open: 'never' }],
    ['json', { outputFile: 'playwright-report/usability-results.json' }],
  ],
  use: {
    baseURL,
    viewport: { width: 1366, height: 768 },
    screenshot: 'on',
    trace: 'retain-on-failure',
    actionTimeout: 15_000,
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } },
    },
  ],
  webServer: process.env.USABILITY_BASE_URL
    ? undefined
    : {
        command: 'npm run dev -- --port 5173',
        url: 'http://localhost:5173',
        reuseExistingServer: true,
        timeout: 60_000,
      },
});
