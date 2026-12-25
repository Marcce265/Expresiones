import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	// Sin ID de Clarity: las pruebas lo activan con su propio ID falso (el de .env es el real).
	webServer: { command: 'pnpm build && pnpm preview --port 4173', env: { PUBLIC_CLARITY_ID: '', PUBLIC_GOOGLE_ID: '' }, port: 4173, reuseExistingServer: true, timeout: 180_000 },
	testMatch: '**/*.e2e.{ts,js}',
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4173' } }]
});
