import { expect, test, type Page } from './fixtures';

const CODE = 'COT-K7M2-PQ4X';
const slow = { timeout: 25_000 };

/** Llega a /revisar con un limpiapipas (S/ 5.00 con recojo gratis). */
async function reachReview(page: Page): Promise<void> {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
	await page.getByTestId('add-to-cart').click();
	await page.waitForTimeout(300);
	await page.goto('/carrito');
	await page.getByTestId('continue-quote').click();
	await expect(page.getByTestId('coordination')).toBeVisible(slow);
	await page.getByRole('textbox', { name: /Nombre \*/i }).fill('Ana María');
	await page.getByRole('textbox', { name: /Apellidos \*/i }).fill('Quispe Rojas');
	await page.getByRole('textbox', { name: /Teléfono \*/i }).fill('987 654 321');
	const date = page.locator('[data-testid="delivery-calendar"] button[data-date]:not([disabled])').last();
	await date.scrollIntoViewIfNeeded();
	await date.click();
	await page.getByRole('radiogroup', { name: 'Horario' }).getByRole('radio').first().click();
	await page.getByLabel(/Términos y Condiciones \*/).check();
	await page.getByLabel(/Política de Privacidad \(Ley/).check();
	await page.getByTestId('submit-coordination').click();
	await expect(page).toHaveURL(/\/revisar/, slow);
	await expect(page.getByTestId('review-total')).toHaveText('S/ 5.00');
}

function okBody(totalCents: number): string {
	return JSON.stringify([{ code: CODE, created_at: '2026-12-20T15:00:00Z', subtotal_cents: totalCents, shipping_cents: 0, total_cents: totalCents, items: [] }]);
}

test.describe('cotización verificada', () => {
	test('guarda la cotización, abre WhatsApp con su código y ya no deja volver al pedido', async ({ page, sent }) => {
		await reachReview(page);
		await page.route('**/rest/v1/rpc/submit_quote', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: okBody(500) }));

		const first = page.waitForEvent('popup');
		await page.getByTestId('send-whatsapp').click();
		const popup = await first;
		await popup.waitForURL(/^https:\/\/wa\.me\/\d+\?text=/);
		const text = decodeURIComponent(popup.url().split('?text=')[1]!);
		expect(text).toContain(`Resumen de cotización - ${CODE}`);
		expect(text).toContain(`Código de verificación: ${CODE}`);
		expect(text.indexOf('Código de verificación')).toBeLessThan(text.indexOf('¿Me confirman'));
		// «¡Gracias!» con el código y el camino para reenviar.
		await expect(page.getByTestId('thanks')).toBeVisible();
		await expect(page.getByTestId('thanks-code')).toHaveText(CODE);
		// Es un botón: ningún enlace de la página lleva los datos del cliente (la analítica lee los enlaces que se tocan).
		await expect(page.locator('a[href*="COT-"]')).toHaveCount(0);

		// Lo que se guardó: carrito y datos tal cual, sin precios (los calcula la base).
		const quotes = sent.filter((write) => write.url.endsWith('/rpc/submit_quote'));
		expect(quotes).toHaveLength(1);
		expect(quotes[0]!.body).toMatchObject({
			p: {
				lines: [{ productId: 'limpiapipas-premium-8mm', variantId: 'verde-militar', quantity: 1 }],
				customer: { name: 'Ana María Quispe Rojas', phone: '987 654 321' },
				delivery: { method: 'pickup' }
			}
		});
		await popup.close();

		// El carrito ya se vació y no hay camino de regreso al pedido, ni con «atrás» ni recargando.
		await expect(page.getByTestId('thanks').getByRole('heading', { level: 1 })).toHaveText('¡Gracias, Ana!');
		await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveCount(0);
		await page.reload();
		await expect(page.getByTestId('thanks-code')).toHaveText(CODE, slow);
		await page.goBack();
		await expect(page).toHaveURL(/\/carrito/, slow);
		await expect(page.getByTestId('send-whatsapp')).toHaveCount(0);
		await page.goto('/coordinar');
		await expect(page).toHaveURL(/\/carrito/, slow);
		expect(sent.filter((write) => write.url.endsWith('/rpc/submit_quote'))).toHaveLength(1);
	});

	test('a quien vuelve a cotizar se le saluda por su nombre', async ({ page }) => {
		await page.route('**/rest/v1/rpc/submit_quote', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: okBody(500) }));
		await reachReview(page);
		await page.getByTestId('send-whatsapp').click();
		await expect(page.getByTestId('thanks').getByRole('heading', { level: 1 })).toHaveText('¡Gracias, Ana!');

		await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
		await page.getByTestId('add-to-cart').click();
		await page.waitForTimeout(300);
		await page.goto('/coordinar');
		await expect(page.getByTestId('welcome-back')).toContainText('¡Gracias por volver, Ana!', slow);
		await expect(page.getByRole('textbox', { name: /Teléfono \*/i })).toHaveValue('987 654 321');
		await page.getByRole('radiogroup', { name: 'Horario' }).getByRole('radio').first().click();
		await page.getByLabel(/Términos y Condiciones \*/).check();
		await page.getByLabel(/Política de Privacidad \(Ley/).check();
		await page.getByTestId('submit-coordination').click();
		await page.getByTestId('send-whatsapp').click();
		await expect(page.getByTestId('thanks').getByRole('heading', { level: 1 })).toHaveText('¡Gracias por volver, Ana!');
	});

	test('las casillas dicen qué escribir, no «Obligatorio»', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
		await page.getByTestId('add-to-cart').click();
		await page.waitForTimeout(300);
		await page.goto('/coordinar');
		await page.getByTestId('delivery-shalom').click();
		const hints = page.getByTestId('contact-fields').locator('input');
		await expect(hints).toHaveCount(4, slow);
		expect(await hints.evaluateAll((list) => list.map((item) => (item as HTMLInputElement).placeholder))).toEqual(['Como en tu DNI', 'Paterno y materno', '9 dígitos', '8 dígitos']);
	});

	test('tras el «¡Gracias!», el carrito queda vacío', async ({ page }) => {
		await reachReview(page);
		await page.route('**/rest/v1/rpc/submit_quote', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: okBody(500) }));
		await page.getByTestId('send-whatsapp').click();
		await page.getByTestId('keep-browsing').click();
		await expect(page).toHaveURL(/\/catalogo/);
		await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveCount(0);
	});

	test('si la base rechaza, muestra su mensaje y no abre WhatsApp', async ({ page, context }) => {
		await reachReview(page);
		await page.route('**/rest/v1/rpc/submit_quote', (route) =>
			route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ code: null, error: 'Limpiapipas premium está agotado. Quítalo del carrito para continuar.' }]) })
		);
		const waRequests: string[] = [];
		context.on('request', (request) => {
			if (request.url().startsWith('https://wa.me/')) waRequests.push(request.url());
		});

		const popupPromise = page.waitForEvent('popup');
		await page.getByTestId('send-whatsapp').click();
		const popup = await popupPromise;
		await expect(page.getByText('Limpiapipas premium está agotado.')).toBeVisible();
		await expect.poll(() => popup.isClosed()).toBe(true);
		expect(waRequests).toEqual([]);
		await expect(page.getByTestId('review-heading')).toHaveText('Resumen de cotización');
		await expect(page.getByTestId('send-whatsapp')).toBeEnabled();
	});

	test('sin conexión con la base: aviso claro y no abre WhatsApp', async ({ page }) => {
		await reachReview(page);
		await page.route('**/rest/v1/rpc/submit_quote', (route) => route.abort('failed'));
		const popupPromise = page.waitForEvent('popup');
		await page.getByTestId('send-whatsapp').click();
		const popup = await popupPromise;
		await expect(page.getByText('No pudimos guardar tu cotización. Revisa tu conexión e inténtalo nuevamente.')).toBeVisible();
		await expect.poll(() => popup.isClosed()).toBe(true);
	});

	test('si el total del servidor es distinto, avisa y no envía', async ({ page }) => {
		await reachReview(page);
		await page.route('**/rest/v1/rpc/submit_quote', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: okBody(625) }));
		const popupPromise = page.waitForEvent('popup');
		await page.getByTestId('send-whatsapp').click();
		const popup = await popupPromise;
		await expect(page.getByText('Los precios se actualizaron. Revisa tu carrito antes de enviar.')).toBeVisible();
		await expect.poll(() => popup.isClosed()).toBe(true);
		expect(popup.url()).not.toContain('wa.me');
		await expect(page.getByTestId('review-heading')).toHaveText('Resumen de cotización');
	});
});
