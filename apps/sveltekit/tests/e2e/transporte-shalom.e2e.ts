import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';
import { mockSupabase } from './admin-mock';
import { demoAvailability } from './admin-demo-html';

/** El transporte de Shalom se cambia en Entregas y la tienda cobra ese monto: no va escrito a mano. */
const base = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as { version: number; availability: Record<string, unknown> };
const slow = { timeout: 25_000 };
const sizes = [
	{ name: 'celular', width: 390, height: 844 },
	{ name: 'celular angosto', width: 320, height: 700 },
	{ name: 'computadora', width: 1366, height: 768 }
];

for (const size of sizes) {
	test(`panel · ${size.name}: cambia los montos y rechaza los imposibles`, async ({ page }, info) => {
		await page.setViewportSize(size);
		const state = await mockSupabase(page, { startAal2: true, availability: demoAvailability });
		await page.goto('/admin');
		await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible(slow);
		await page.getByRole('button', { name: 'Entregas', exact: true }).and(page.locator(':visible')).first().click();
		const box = page.getByTestId('shalom-cost');
		const last = () => state.availabilityWrites.at(-1)!.data;

		// Sin nada guardado se ve lo de siempre.
		await expect(box.getByTestId('cost-cents')).toHaveValue('5.00');
		await expect(box.getByTestId('cost-bulkCents')).toHaveValue('7.00');
		await expect(box.getByTestId('cost-from')).toHaveValue('100');

		await box.getByTestId('cost-cents').fill('8,5');
		await box.getByTestId('cost-cents').blur();
		await expect.poll(() => state.availabilityWrites.length).toBe(1);
		expect(last()).toEqual({ ...demoAvailability, shalomCost: { price: 8.5, bulkPrice: 7, bulkFrom: 100 } });
		await expect(box.getByTestId('cost-cents')).toHaveValue('8.50');
		await expect(page.getByTestId('notice')).toContainText('Transporte actualizado');

		await box.getByTestId('cost-from').fill('50');
		await box.getByTestId('cost-from').blur();
		await expect.poll(() => state.availabilityWrites.length).toBe(2);
		await expect(box).toContainText('Hasta 49 unidades');

		// Vacío, letras o negativo: avisa, vuelve a lo guardado y no escribe.
		for (const bad of ['', 'abc', '-3', '5000']) {
			await box.getByTestId('cost-bulkCents').fill(bad);
			await box.getByTestId('cost-bulkCents').blur();
			await expect(page.getByTestId('notice').last()).toContainText('Escribe un monto entre 0 y 1000 soles.');
			await expect(box.getByTestId('cost-bulkCents')).toHaveValue('7.00');
		}
		expect(state.availabilityWrites.length).toBe(2);

		// Nada se sale del recuadro.
		await box.scrollIntoViewIfNeeded();
		const outside = await box.evaluate((el) => [...el.querySelectorAll('*')].some((child) => child.getBoundingClientRect().right > el.getBoundingClientRect().right + 1));
		expect(outside).toBe(false);
		await box.locator('xpath=..').screenshot({ path: info.outputPath('transporte.png') });
	});
}

async function serve(page: Page, shalomCost: unknown): Promise<void> {
	const availability = { ...base.availability, shalomCost };
	const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
	await page.route('**/rest/v1/catalog_metadata*', (route) => route.fulfill(json([{ version: 900_100 }])));
	await page.route('**/rest/v1/rpc/get_storefront_snapshot*', (route) => route.fulfill(json({ ...base, version: 900_100, availability })));
	await page.route('**/rest/v1/availability*', (route) => route.fulfill(json([{ data: availability }])));
}

test('tienda: el resumen, la revisión y el mensaje cobran el monto guardado; si la base no coincide, no se envía', async ({ page }, info) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await serve(page, { price: 8.5, bulkPrice: 12, bulkFrom: 50 });
	await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
	await page.getByTestId('add-to-cart').click();
	await page.goto('/coordinar');
	await page.getByTestId('delivery-shalom').click();
	await expect(page.getByTestId('review-transport')).toHaveText('S/ 8.50', slow);

	await page.getByRole('textbox', { name: /Nombre \*/i }).fill('Ana María');
	await page.getByRole('textbox', { name: /Apellidos \*/i }).fill('Quispe Rojas');
	await page.getByRole('textbox', { name: /Teléfono \*/i }).fill('987 654 321');
	await page.getByRole('textbox', { name: /DNI/i }).fill('12345678');
	for (const name of ['Departamento', 'Provincia', 'Distrito']) {
		await page.getByRole('combobox', { name }).click();
		await page.getByRole('option').first().click();
	}
	await page.getByTestId('agency-results').getByRole('radio').first().check({ force: true });
	const date = page.locator('[data-testid="delivery-calendar"] button[data-date]:not([disabled])').last();
	await date.scrollIntoViewIfNeeded();
	await date.click();
	await page.getByLabel(/Términos y Condiciones \*/).check();
	await page.getByLabel(/Política de Privacidad \(Ley/).check();
	await page.getByTestId('submit-coordination').click();
	await expect(page).toHaveURL(/\/revisar/, slow);
	await expect(page.getByTestId('review-transport')).toHaveText('S/ 8.50');
	await expect(page.getByTestId('review-total')).toHaveText('S/ 13.50');
	expect(await page.getByTestId('review-message').innerText()).toContain('Transporte y embalaje: S/ 8.50');
	await page.screenshot({ path: info.outputPath('revision.png') });

	// La base cobró otro monto: no se abre WhatsApp con un total equivocado.
	await page.route('**/rest/v1/rpc/submit_quote', (route) =>
		route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ code: 'COT-AB3D-9XYZ', created_at: '2026-12-25T15:00:00Z', subtotal_cents: 500, shipping_cents: 500, total_cents: 1000, items: [] }]) })
	);
	await page.getByTestId('send-whatsapp').click();
	await expect(page.getByText('Los precios se actualizaron')).toBeVisible();
	await expect(page.getByTestId('thanks-code')).toHaveCount(0);
});

test('tienda: con el transporte en cero dice «Gratis»', async ({ page }) => {
	await serve(page, { price: 0, bulkPrice: 0, bulkFrom: 100 });
	await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
	await page.getByTestId('add-to-cart').click();
	await page.goto('/coordinar');
	await page.getByTestId('delivery-shalom').click();
	await expect(page.getByTestId('review-transport')).toHaveText('Gratis', slow);
	await expect(page.getByTestId('review-total')).toHaveText('S/ 5.00');
});
