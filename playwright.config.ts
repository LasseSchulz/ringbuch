import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:4173', locale: 'de-DE', timezoneId: 'Europe/Berlin' },
  webServer: [
    {
      // VITE_SYNC_* point to the local test backend, never to a real project.
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      env: { VITE_SYNC_URL: 'http://localhost:4174', VITE_SYNC_KEY: 'test' },
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    { command: 'node tests/syncBackend.mjs 4174', url: 'http://localhost:4174', reuseExistingServer: true, timeout: 60_000 },
  ],
  projects: [
    { name: 'mobile-375', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, hasTouch: true } },
    { name: 'mobile-390', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'tablet-768', use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'desktop-1280', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'desktop-1920', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
  ],
})
