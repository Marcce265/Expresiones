import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';
const ubuntuBaseline = process.env.GITHUB_ACTIONS === 'true';

export default defineConfig({
  testDir: './tests/browser',
  ...(ubuntuBaseline
    ? {
        snapshotPathTemplate:
          '{testDir}/{testFilePath}-snapshots/ubuntu-24.04/{arg}-{projectName}{ext}',
      }
    : {}),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    reducedMotion: 'reduce',
    colorScheme: 'light',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'webkit-images',
      testMatch: 'admin-images.spec.ts',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'chromium-desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'chromium-mobile',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
      },
    },
    {
      name: 'chromium-small',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 320, height: 568 },
        deviceScaleFactor: 1,
      },
    },
    {
      name: 'chromium-tablet',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 768, height: 1024 },
        deviceScaleFactor: 1,
      },
    },
  ],
  webServer: {
    // Playwright owns and terminates this foreground preview process.
    command:
      'pnpm exec astro preview --ignore-lock --host 127.0.0.1 --port 4173',
    url: baseURL,
    reuseExistingServer: false,
  },
});
