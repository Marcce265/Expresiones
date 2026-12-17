// Captura `/` del build local en tres anchos. Uso: node tests/visual/capture-fase1.mjs (con `pnpm preview --port 4173` activo).
import { chromium } from '@playwright/test';
const sizes = [[390, 844], [768, 1024], [1366, 768]];
const browser = await chromium.launch();
for (const [width, height] of sizes) {
	const page = await browser.newPage({ viewport: { width, height } });
	await page.route('**/rest/v1/{rpc/record_*,legal_consents*}', (r) => r.fulfill({ status: 204, body: '' })); // nunca escribir métricas reales

	await page.addInitScript(() => window.localStorage.setItem('expresiones.guide.onboarding_seen.v2', 'true')); // la guía de Jashy no tapa las capturas
	await page.goto('http://localhost:4173/');
	await page.getByTestId('featured-grid').waitFor();
	await page.waitForLoadState('networkidle');
	await page.screenshot({ path: `tests/visual/fase1/${width}x${height}-inicio-top.png` });
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await page.waitForTimeout(600);
	await page.screenshot({ path: `tests/visual/fase1/${width}x${height}-inicio-pie.png` });
	await page.close();
}
await browser.close();
