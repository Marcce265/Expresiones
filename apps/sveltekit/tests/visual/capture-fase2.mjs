// Capturas de las pantallas de la fase 2 del build local en tres anchos.
// Uso: node tests/visual/capture-fase2.mjs (con `pnpm preview --port 4173` activo).
import { chromium } from '@playwright/test';

const base = 'http://localhost:4173';
const sizes = [[390, 844], [768, 1024], [1366, 768]];
const out = 'tests/visual/fase2';
const browser = await chromium.launch();

async function settle(page) {
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(500);
}

for (const [width, height] of sizes) {
	const tag = `${width}x${height}`;
	const context = await browser.newContext({ viewport: { width, height } });
	await context.route('**/rest/v1/{rpc/record_*,legal_consents*}', (r) => r.fulfill({ status: 204, body: '' })); // nunca escribir métricas reales
	await context.addInitScript(() => window.localStorage.setItem('expresiones.guide.onboarding_seen.v2', 'true')); // la guía de Jashy no tapa las capturas

	const page = await context.newPage();
	const shot = async (name, full = false) => {
		await settle(page);
		await page.screenshot({ path: `${out}/${tag}-${name}.png`, fullPage: full });
	};

	await page.goto(`${base}/catalogo?categoria=materials`);
	await page.getByTestId('catalog-grid').waitFor();
	await shot('materiales-top');
	await page.evaluate(() => window.scrollBy(0, 700));
	await shot('materiales-scroll');

	await page.goto(`${base}/catalogo?categoria=korean_paper`);
	await page.getByTestId('catalog-grid').waitFor();
	await shot('papel-coreano-top');

	await page.goto(`${base}/catalogo?categoria=materials&familia=cinta-satinada-100m`);
	await page.getByTestId('family-overview').waitFor();
	await shot('familia-cinta-satinada');
	await page.evaluate(() => window.scrollBy(0, 600));
	await shot('familia-cinta-satinada-scroll');

	await page.goto(`${base}/catalogo?categoria=materials&familia=limpiapipas-premium-8mm`);
	await page.getByTestId('family-overview').waitFor();
	await shot('familia-limpiapipas');

	await page.goto(`${base}/producto/limpiapipas-premium-8mm?variante=verde-militar`);
	await page.getByTestId('buy-box').waitFor();
	await shot('detalle-limpiapipas-verde-militar');
	await page.evaluate(() => window.scrollBy(0, 600));
	await shot('detalle-scroll');

	await page.goto(`${base}/producto/alambre-floral`);
	await page.getByTestId('presentations').waitFor();
	await shot('detalle-alambre-floral');

	await page.goto(`${base}/producto/coronitas-decorativas`);
	await page.getByTestId('buy-box').waitFor();
	await shot('detalle-coronita-dorada');
	await page.getByTestId('add-to-cart').click();
	await page.getByTestId('notice').waitFor();
	await page.waitForTimeout(400);
	await page.screenshot({ path: `${out}/${tag}-aviso-agregado.png` });

	await page.goto(`${base}/carrito`);
	await page.getByTestId('cart-lines').waitFor();
	await shot('carrito-con-producto');

	await context.close();
	const empty = await browser.newPage({ viewport: { width, height } });
	await empty.route('**/rest/v1/{rpc/record_*,legal_consents*}', (r) => r.fulfill({ status: 204, body: '' })); // nunca escribir métricas reales
	await empty.addInitScript(() => window.localStorage.setItem('expresiones.guide.onboarding_seen.v2', 'true')); // la guía de Jashy no tapa las capturas

	await empty.goto(`${base}/carrito`);
	await empty.getByTestId('empty-state').waitFor();
	await empty.waitForLoadState('networkidle');
	await empty.waitForTimeout(400);
	await empty.screenshot({ path: `${out}/${tag}-carrito-vacio.png` });
	await empty.close();
}
await browser.close();
