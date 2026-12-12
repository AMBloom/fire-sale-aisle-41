import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  webServer: {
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
