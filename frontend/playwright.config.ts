import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (T-003/T-105/T-206/T-305/T-406/T-504).
 * - Default: Vite dev server with MSW (`VITE_MOCKS=1`) on :5173, plus a production build served by
 *   `vite preview` on :4173 for the offline/PWA spec (the MSW worker and the PWA service worker can't
 *   share a scope, so that spec mocks /api with Playwright routing instead).
 * - `E2E_BASE_URL=http://localhost:8080` (make e2e-real): run against an already-running BFF; no web
 *   server is started and MSW-scenario specs are skipped (see e2e/support.ts → isRealBackend()).
 */
const realBase = process.env.E2E_BASE_URL;
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 2 : undefined,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: realBase ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    locale: 'en-GB',
    timezoneId: 'Europe/Athens',
  },
  projects: [
    {
      name: 'mobile',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: realBase
    ? undefined
    : [
        {
          command: 'pnpm exec vite --port 5173 --strictPort',
          url: 'http://localhost:5173/plan',
          env: { VITE_MOCKS: '1' },
          reuseExistingServer: !ci,
          timeout: 120_000,
        },
        {
          command:
            'pnpm exec vite build --outDir dist-e2e && pnpm exec vite preview --outDir dist-e2e --port 4173 --strictPort',
          url: 'http://localhost:4173/plan',
          reuseExistingServer: !ci,
          timeout: 180_000,
        },
      ],
});
