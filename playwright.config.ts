import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 45_000,
  use: {
    baseURL: process.env.CIVIC_TEST_URL ?? 'http://127.0.0.1:3000',
    launchOptions: process.env.CIVIC_CHROMIUM ? { executablePath: process.env.CIVIC_CHROMIUM } : undefined,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
