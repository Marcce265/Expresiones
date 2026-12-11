import { defineConfig, devices, type Project } from '@playwright/test';
import base from './playwright.config';

const releaseProjects: Project[] = [
  {
    name: 'release-chrome',
    use: {
      ...devices['Desktop Chrome'],
      channel: 'chrome',
      viewport: { width: 1440, height: 900 },
    },
  },
  {
    name: 'release-edge',
    use: {
      ...devices['Desktop Edge'],
      channel: 'msedge',
      viewport: { width: 1366, height: 768 },
    },
  },
  {
    name: 'release-firefox',
    use: {
      ...devices['Desktop Firefox'],
      viewport: { width: 1440, height: 900 },
    },
  },
  {
    name: 'release-webkit',
    use: {
      ...devices['Desktop Safari'],
      viewport: { width: 1920, height: 1080 },
    },
  },
  {
    name: 'release-iphone',
    use: {
      ...devices['iPhone 13'],
      viewport: { width: 390, height: 844 },
    },
  },
  ...[360, 412].map((width) => ({
    name: 'release-android-' + width,
    use: {
      ...devices['Pixel 7'],
      viewport: { width, height: width === 360 ? 800 : 915 },
      deviceScaleFactor: 1,
    },
  })),
  {
    name: 'release-tablet',
    use: {
      ...devices['iPad (gen 7)'],
      viewport: { width: 768, height: 1024 },
    },
  },
];

export default defineConfig({
  ...base,
  testIgnore: 'visual.spec.ts',
  projects: releaseProjects,
});
