import { defineConfig, devices } from '@playwright/test';

// Same source of truth as vite.config.ts: BASE_PATH overrides the GitHub Pages default.
// Normalised to "/segment/" so the baseURL always ends in a slash (page URLs in tests are relative).
const rawBase = process.env.BASE_PATH ?? '/Closet/';
const trimmed = rawBase.replace(/^\/+|\/+$/g, '');
const base = trimmed ? `/${trimmed}/` : '/';
const PORT = 4173;
const baseURL = `http://localhost:${PORT}${base}`;

export default defineConfig({
  testDir: 'e2e',
  // *.e2e.ts (not *.spec.ts) so `npm test` (vitest, default glob *.spec.ts / *.test.ts) never picks these up.
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1, // IndexedDB isolation is simpler and the suite is small
  retries: 0,
  forbidOnly: true,
  reporter: 'list',
  timeout: 30_000,
  expect: { timeout: 7_500 },
  use: {
    baseURL,
    serviceWorkers: 'block', // never let the PWA service worker cache or intercept anything
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Build the current code, then serve the production bundle exactly as GitHub Pages would.
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: baseURL,
    env: { BASE_PATH: base },
    reuseExistingServer: false, // always test a fresh build; a stale server on the port fails loudly
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
