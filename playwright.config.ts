import { defineConfig } from '@playwright/test';

/** Set E2E_BASE_URL to run the specs against a deployed game instead of a local preview build. */
const deployedBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  // In CI, annotations for failures plus the list, so the log shows each test's time.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: deployedBaseUrl ?? 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  webServer: deployedBaseUrl
    ? undefined
    : {
        command: 'npm run build && npm run preview -- --port 4173 --strictPort',
        port: 4173,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
  // Two workers, and the soak first in its own project: it starts at once on one worker while the
  // other runs every other spec, instead of running alone at the end.
  workers: 2,
  projects: [
    {
      name: 'soak',
      testMatch: /soak\.spec/,
      use: {
        browserName: 'chromium',
        launchOptions: {
          args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader'],
        },
      },
    },
    {
      name: 'chromium',
      testIgnore: [/autoplay\.spec/, /soak\.spec/],
      use: {
        browserName: 'chromium',
        launchOptions: {
          args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader'],
        },
      },
    },
    {
      // No autoplay override: Chromium enforces its real policy, so audio has to wait for a gesture.
      name: 'chromium-real-autoplay',
      testMatch: /autoplay\.spec/,
      use: {
        browserName: 'chromium',
        launchOptions: { args: ['--use-gl=swiftshader'] },
      },
    },
  ],
});
