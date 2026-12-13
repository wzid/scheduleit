import { defineConfig, devices } from '@playwright/test';
import { E2E_DB_FILE, E2E_PORT } from './e2e/env';

// Projects:
//  - desktop-*: mouse + keyboard on all three engines
//  - pixel:     Chromium mobile emulation; real touch input via CDP Input.dispatchTouchEvent
//  - iphone:    WebKit mobile emulation; tap is real (page.tap), drags are SYNTHETIC
//               pointer events (weaker evidence, see e2e/helpers/input.ts)
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${E2E_PORT}`,
    trace: 'retain-on-failure'
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'desktop-webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'pixel', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } }
  ],
  webServer: {
    command: `npx tsx e2e/create-db.ts && npx vite build --mode e2e && npx vite preview --mode e2e --port ${E2E_PORT} --strictPort`,
    port: E2E_PORT,
    reuseExistingServer: !process.env.CI,
    stdout: process.env.CI ? 'pipe' : 'ignore', // shows where the build got to if it hangs
    timeout: 240_000,
    env: {
      // Explicit values win over anything in a local .env file.
      TURSO_DB_URL: 'file:' + E2E_DB_FILE,
      TURSO_DB_AUTH_TOKEN: 'e2e',
      UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:9',
      UPSTASH_REDIS_REST_TOKEN: 'e2e',
      DISABLE_RATE_LIMIT: '1',
      TZ: 'UTC', // like production (Vercel), so server and viewer zones differ
      PUBLIC_DEBUG_ROUTES: '1'
    }
  }
});
