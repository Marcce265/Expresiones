import { expect, test, type Page } from './fixtures';

const viewports = [
	{ name: 'móvil', width: 390, height: 844 },
	{ name: 'tableta', width: 768, height: 1024 },
	{ name: 'escritorio', width: 1366, height: 768 }
];
const slow = { timeout: 25_000 };

async function addToCart(page: Page, times = 1): Promise<void> {
	for (let i = 0; i < times; i += 1) {
		await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
		await page.getByTestId('add-to-cart').click();
		await page.waitForTimeout(300);
	}
}

async function pickLastDate(page: Page): Promise<void> {
	const date = page.locator('[data-testid="delivery-calendar"] button[data-date]:not([disabled])').last();
	await date.scrollIntoViewIfNeeded();
	await date.click();
}

async function fillContact(page: Page): Promise<void> {
	await page.getByRole('textbox', { name: /Nombre \*/i }).fill('Ana María');
	await page.getByRole('textbox', { name: /Apellidos \*/i }).fill('Quispe Rojas');
	await page.getByRole('textbox', { name: /Teléfono \*/i }).fill('987 654 321');
}

async function accept(page: Page): Promise<void> {
	await page.getByLabel(/Términos y Condiciones \*/).check();
	await page.getByLabel(/Política de Privacidad \(Ley/).check();
}

/** Intercepta `window.open` para leer la URL de WhatsApp sin abrir nada. */
async function captureWhatsapp(page: Page): Promise<void> {
	await page.addInitScript(() => {
		(window as unknown as { __opened: string[] }).__opened = [];
		window.open = (url?: string | URL) => {
			(window as unknown as { __opened: string[] }).__opened.push(String(url));
			return {} as Window;
		};
	});
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);

for (const vp of viewports) {
	test.describe(`fase 3 · ${vp.name} ${vp.width}x${vp.height}`, () => {
		test.beforeEach(async ({ page }) => {
			await page.setViewportSize({ width: vp.width, height: vp.height });
		});

		test('recojo: errores visibles, revisión y mensaje de WhatsApp', async ({ page, sent }) => {
			await captureWhatsapp(page);
			await addToCart(page, 2);
			await page.goto('/carrito');
			await page.getByTestId('continue-quote').click();
			await expect(page.getByTestId('coordination')).toBeVisible(slow);

			// Sin datos: errores visibles y no avanza.
			await page.getByTestId('submit-coordination').click();
			await expect(page.getByRole('alert').first()).toBeVisible();
			await expect(page).toHaveURL(/\/coordinar/);

			await fillContact(page);
			await pickLastDate(page);
			await page.getByRole('radio', { name: /Gratis/ }).first().click();
			await page.getByTestId('submit-coordination').click();
			await expect(page.getByTestId('consent-box').getByRole('alert')).toBeVisible();

			await accept(page);
			await page.getByTestId('submit-coordination').click();
			await expect(page).toHaveURL(/\/revisar/, slow);
			await expect(page.getByTestId('review-total')).toHaveText('S/ 10.00');
			await expect(page.getByTestId('review-transport')).toHaveText('Recojo gratis');
			const message = await page.getByTestId('review-message').innerText();
			expect(message).toContain('Nombres y apellidos: Ana María Quispe Rojas');
			expect(message).toContain('Teléfono: 987 654 321');
			expect(message).toContain('Recojo en Huancayo (gratis)');

			await page.getByTestId('send-whatsapp').click();
			await expect.poll(async () => (await opened(page)).length).toBe(1);
			const url = (await opened(page))[0]!;
			expect(url).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
			expect(decodeURIComponent(url.split('?text=')[1]!)).toContain('Resumen de cotización - COT-');

			// El consentimiento y las métricas salieron, pero interceptados.
			await expect.poll(() => sent.length).toBeGreaterThanOrEqual(3);
			const consent = sent.find((write) => write.url.includes('/legal_consents'));
			expect(consent?.body).toMatchObject({ context: 'checkout_coordination', terms_accepted: true, privacy_accepted: true });
			expect(sent.map((write) => write.url.split('/').pop())).toEqual(
				expect.arrayContaining(['record_commerce_event', 'record_product_popularity'])
			);
			expect(sent.some((write) => JSON.stringify(write.body).includes('quote_sent'))).toBe(true);
		});

		test('Shalom: agencia manual, transporte S/ 5 y mensaje con la agencia', async ({ page }) => {
			await captureWhatsapp(page);
			await addToCart(page, 1);
			await page.goto('/coordinar');
			await page.getByTestId('delivery-shalom').click();
			await fillContact(page);
			await page.getByRole('textbox', { name: /DNI/i }).fill('12345678');
			await page.getByTestId('submit-coordination').click();
			await expect(page.getByRole('alert').first()).toBeVisible();

			await page.getByLabel('Departamento').selectOption('CUSCO');
			await page.getByLabel('Provincia').selectOption({ index: 1 });
			await page.getByLabel('Distrito').selectOption({ index: 1 });
			await page.getByTestId('agency-results').getByRole('radio').first().check({ force: true });
			await pickLastDate(page);
			await page.getByRole('radio', { name: /Gratis|Salida|Shalom/ }).first().click().catch(() => undefined);
			await accept(page);
			await page.getByTestId('submit-coordination').click();
			await expect(page).toHaveURL(/\/revisar/, slow);
			await expect(page.getByTestId('review-transport')).toHaveText('S/ 5.00');
			await expect(page.getByTestId('review-total')).toHaveText('S/ 10.00');
			expect(await page.getByTestId('review-message').innerText()).toContain('Shalom');
			await page.getByTestId('send-whatsapp').click();
			await expect.poll(async () => (await opened(page)).length).toBe(1);
		});

		test('ayuda y los cinco legales cargan', async ({ page }) => {
			await page.goto('/ayuda');
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible(slow);
			await expect(page.getByTestId('faq-card')).toHaveCount(5);
			await page.getByTestId('faq-card').first().getByRole('button').click();
			await expect(page.getByText('Elige productos y cantidades.')).toBeVisible();
			for (const route of ['/terminos', '/privacidad', '/entrega-devolucion', '/cookies', '/libro-de-reclamaciones']) {
				await page.goto(route);
				await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible(slow);
			}
			// El diálogo desde el pie de página.
			await page.goto('/');
			await page.getByTestId('store-footer').getByRole('link', { name: 'Términos y condiciones' }).click();
			await expect(page.getByTestId('legal-dialog')).toContainText('Identificación del Proveedor');
		});

		test('guía de Jashy: 6 pasos, se cierra y recuerda que ya se vio', async ({ page, showTour }) => {
			void showTour;
			// Quita la marca «vista» solo en la primera carga; después debe persistir lo que haga la app.
			await page.addInitScript(() => {
				if (window.sessionStorage.getItem('test.tour.reset') !== null) return;
				window.sessionStorage.setItem('test.tour.reset', '1');
				window.localStorage.removeItem('expresiones.guide.onboarding_seen.v2');
			});
			await page.goto('/');
			await expect(page.getByTestId('jashy-guide')).toBeVisible({ timeout: 30_000 });
			await expect(page.getByTestId('jashy-tour-counter')).toContainText('1/6');
			for (let step = 2; step <= 6; step += 1) {
				await page.getByRole('button', { name: 'Siguiente' }).click();
				await expect(page.getByTestId('jashy-tour-counter')).toContainText(`${step}/6`);
			}
			await page.getByRole('button', { name: 'Listo' }).click();
			await expect(page.getByTestId('jashy-tour')).toHaveCount(0);
			await page.reload();
			await page.getByTestId('featured-grid').waitFor(slow);
			await page.waitForTimeout(1500);
			await expect(page.getByTestId('jashy-tour')).toHaveCount(0);
		});
	});
}

test('búsqueda sin resultados en el inicio se reporta (interceptada)', async ({ page, sent }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto('/');
	await page.getByTestId('featured-grid').waitFor(slow);
	const box = page.getByRole('searchbox').or(page.getByPlaceholder(/Buscar/)).first();
	await box.fill('zzzxqwv');
	await box.press('Enter');
	await expect.poll(() => sent.some((write) => JSON.stringify(write.body).includes('zero_result_search'))).toBe(true);
});
