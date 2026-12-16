import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4180'

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: 3,
  use: { baseURL, trace: 'retain-on-failure', actionTimeout: 10_000 },
  webServer: { command: 'corepack yarn preview --host 127.0.0.1 --port 4180 --strictPort', url: baseURL, timeout: 20_000 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'touch', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
})
