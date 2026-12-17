// Capturas de la fase 3 (coordinación, revisión, ayuda, legales y guía de Jashy) en tres anchos.
// Uso: node tests/visual/capture-fase3.mjs (con `pnpm preview --port 4173` activo). Los nombres
// llevan el número de la captura original equivalente (Capturas/Original/tienda/<ancho>/NN-*.png).
// Nunca escribe en la base real: las métricas y los consentimientos se interceptan.
import { chromium } from '@playwright/test';

const base = 'http://localhost:4173';
const sizes = [
	[390, 844],
	[768, 1024],
	[1366, 768]
];
const out = 'tests/visual/fase3';
const browser = await chromium.launch();
const writes = [];

async function newContext(width, height, { seen = true } = {}) {
	const context = await browser.newContext({ viewport: { width, height } });
	await context.route('**/rest/v1/{rpc/record_*,legal_consents*}', (route) => {
		writes.push(`${route.request().method()} ${route.request().url()}`);
		return route.fulfill({ status: 204, body: '' });
	});
	if (seen) await context.addInitScript(() => window.localStorage.setItem('expresiones.guide.onboarding_seen.v2', 'true'));
	return context;
}

async function settle(page, ms = 700) {
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(ms);
}

async function addProduct(page, times = 1) {
	// Cada «Añadir al carrito» vuelve a la pantalla anterior, como en Flutter.
	for (let i = 0; i < times; i += 1) {
		await page.goto(`${base}/producto/limpiapipas-premium-8mm?variante=verde-militar`);
		await page.getByTestId('add-to-cart').click();
		await page.waitForTimeout(400);
	}
}

for (const [width, height] of sizes) {
	const tag = `${width}x${height}`;
	const context = await newContext(width, height);
	const page = await context.newPage();
	const shot = async (name, { full = false, ms } = {}) => {
		await settle(page, ms);
		await page.screenshot({ path: `${out}/${tag}-${name}.png`, fullPage: full });
	};
	const scrollTo = async (y) => {
		await page.evaluate((top) => window.scrollTo(0, top === 'end' ? document.body.scrollHeight : top), y);
		await page.waitForTimeout(400);
	};

	// --- Recojo: 24-27 ---------------------------------------------------------------
	await addProduct(page, 1);
	await page.goto(`${base}/carrito`);
	await page.getByTestId('continue-quote').click();
	await page.getByTestId('coordination').waitFor();
	await shot('24-coordinar-recojo-top', { ms: 2500 });
	await scrollTo(height * 0.8);
	await shot('25-coordinar-recojo-scroll-1');
	await scrollTo('end');
	await shot('26-coordinar-recojo-scroll-2');
	await shot('27-coordinar-recojo-fin');

	// --- Llenado: 28-31 y errores: 32 ---------------------------------------------------
	await scrollTo(0);
	await page.getByRole('textbox', { name: /Nombre \*/i }).fill('Ana María');
	await page.getByRole('textbox', { name: /Apellidos \*/i }).fill('Quispe Rojas');
	await page.getByRole('textbox', { name: /Teléfono \*/i }).fill('987 654 321');
	await page.getByTestId('section-contact').scrollIntoViewIfNeeded();
	await shot('28-coordinar-llenado-1');
	const enabledDate = page.locator('[data-testid="delivery-calendar"] button[data-date]:not([disabled])').last();
	await enabledDate.scrollIntoViewIfNeeded();
	await enabledDate.click();
	await shot('29-coordinar-llenado-2');
	await page.getByRole('radio', { name: /Gratis/ }).first().click();
	await shot('30-coordinar-llenado-3');
	await page.getByLabel(/Términos y Condiciones/).first().check();
	await page.getByLabel(/Política de Privacidad \(Ley/).check();
	await shot('31-coordinar-llenado-4');
	await page.getByLabel(/Términos y Condiciones/).first().uncheck();
	await page.getByLabel(/Política de Privacidad \(Ley/).uncheck();
	await page.getByTestId('submit-coordination').click();
	await shot('32-coordinar-errores');
	await page.getByLabel(/Términos y Condiciones/).first().check();
	await page.getByLabel(/Política de Privacidad \(Ley/).check();
	await page.getByTestId('submit-coordination').click();
	await page.getByTestId('review').waitFor();
	await page.getByTestId('review-message').waitFor();
	await scrollTo(0);
	await shot('32b-revision-top', { ms: 1500 });
	await scrollTo('end');
	await shot('32c-revision-fin');

	await context.close();

	// --- Shalom: 33-36 -----------------------------------------------------------------
	const shalomContext = await newContext(width, height);
	const shalom = await shalomContext.newPage();
	const shalomShot = async (name, ms) => {
		await settle(shalom, ms);
		await shalom.screenshot({ path: `${out}/${tag}-${name}.png` });
	};
	const shalomScroll = async (y) => {
		await shalom.evaluate((top) => window.scrollTo(0, top === 'end' ? document.body.scrollHeight : top), y);
		await shalom.waitForTimeout(400);
	};
	await addProduct(shalom, 2);
	await shalom.goto(`${base}/coordinar`);
	await shalom.getByTestId('coordination').waitFor();
	await shalom.getByTestId('delivery-shalom').click();
	await shalom.getByTestId('shalom-picker').getByLabel('Departamento').waitFor();
	await shalomShot('33-coordinar-shalom-top', 2500);
	await shalomScroll(height * 0.8);
	await shalomShot('34-coordinar-shalom-scroll-1');
	await shalomScroll('end');
	await shalomShot('35-coordinar-shalom-scroll-2');
	await shalomShot('36-coordinar-shalom-fin');
	await shalomScroll(0);
	await shalom.getByLabel('Departamento').selectOption('CUSCO');
	await shalom.getByLabel('Provincia').selectOption({ index: 1 });
	await shalom.getByLabel('Distrito').selectOption({ index: 1 });
	await shalom.getByTestId('agency-results').getByRole('radio').first().check({ force: true });
	await shalomShot('36b-coordinar-shalom-agencia', 2500);
	await shalomContext.close();

	// --- Ayuda: 37-38 ------------------------------------------------------------------
	const helpContext = await newContext(width, height);
	const help = await helpContext.newPage();
	await addProduct(help, 2);
	await help.goto(`${base}/ayuda`);
	await settle(help, 1200);
	await help.screenshot({ path: `${out}/${tag}-37-ayuda.png` });
	await help.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await help.waitForTimeout(500);
	await help.screenshot({ path: `${out}/${tag}-38-ayuda-scroll.png` });
	await help.getByTestId('faq-card').first().getByRole('button').click();
	await help.waitForTimeout(300);
	await help.evaluate(() => window.scrollTo(0, 0));
	await help.screenshot({ path: `${out}/${tag}-37b-ayuda-pregunta-abierta.png` });
	await helpContext.close();

	// --- Legales: 39-43 (diálogo sobre el inicio) -------------------------------------
	const legalContext = await newContext(width, height);
	const legal = await legalContext.newPage();
	const documents = [
		['39-legal-terminos', 'Términos y condiciones'],
		['40-legal-privacidad', 'Política de privacidad'],
		['41-legal-entrega-devolucion', 'Políticas de entrega y devolución'],
		['42-legal-cookies', 'Política de cookies'],
		['43-legal-reclamaciones', 'Libro de reclamaciones']
	];
	for (const [name, link] of documents) {
		await legal.goto(`${base}/`);
		await legal.getByTestId('featured-grid').waitFor();
		await legal.getByTestId('store-footer').getByRole('link', { name: link }).click();
		await legal.getByTestId('legal-dialog').waitFor();
		await settle(legal, 600);
		await legal.screenshot({ path: `${out}/${tag}-${name}.png` });
	}
	await legalContext.close();

	// --- Guía de Jashy: 01-06 ------------------------------------------------------------
	const tourContext = await newContext(width, height, { seen: false });
	const tourPage = await tourContext.newPage();
	await tourPage.goto(`${base}/`);
	await tourPage.getByTestId('jashy-guide').waitFor({ timeout: 20_000 });
	for (let step = 1; step <= 6; step += 1) {
		await settle(tourPage, 500);
		await tourPage.screenshot({ path: `${out}/${tag}-0${step}-inicio-guia-${step}.png` });
		if (step < 6) await tourPage.getByRole('button', { name: 'Siguiente' }).click();
	}
	await tourContext.close();
}

await browser.close();
const real = writes.filter((line) => !/record_|legal_consents/.test(line));
console.log(`Escrituras interceptadas: ${writes.length}; no esperadas: ${real.length}`);
