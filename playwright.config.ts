import { defineConfig } from '@playwright/test';

/** Set E2E_BASE_URL to run the specs against a deployed game instead of a local preview build. */
const deployedBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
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
  projects: [
    {
      name: 'chromium',
      testIgnore: /autoplay\.spec/,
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
