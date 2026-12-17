import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	webServer: { command: 'pnpm build && pnpm preview --port 4173', port: 4173, reuseExistingServer: true, timeout: 180_000 },
	testMatch: '**/*.e2e.{ts,js}',
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4173' } }]
});
