import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';
import { applyRows, newRow } from '../../src/lib/admin/ficha.ts';
import { buildPayload, emptyDraft } from '../../src/lib/admin/form.ts';

/**
 * De la ficha viva a la tienda: se arma el guardado con las mismas reglas del panel, se pone en un
 * catálogo simulado y se compra cada medida. Ninguna base real interviene.
 */
const row = (measure: string, price: string, contains = '') => ({ ...newRow(measure, price), contains });
const draft = applyRows({ ...emptyDraft('materials'), name: 'Limpiapipas metálico' }, [row('Unidad', '5'), row('Docena', '4.80', '12'), row('Medio cajón', '4.30', '100'), row('Cajón', '4', '200')]);
const saved = buildPayload(draft, 'limpiapipas-metalico') as unknown as { name: string; basePrice: number; priceTiers: { minQuantity: number; unitPrice: number; label: string }[] };
const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8'));
const id = 'aaaaaaaa-0000-4000-8000-000000000001';
snapshot.version = 987661;
snapshot.families.push({ ...snapshot.families.find((item: { slug: string }) => item.slug === 'alambre-floral'), id, slug: 'limpiapipas-metalico', name: saved.name, sale_unit: 'UNIDAD', base_price: saved.basePrice });
snapshot.familyPriceTiers.push(...saved.priceTiers.map((tier) => ({ family_id: id, min_qty: tier.minQuantity, unit_price: tier.unitPrice, label: tier.label })));

test.describe('un producto de la ficha viva en la tienda', () => {
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
		await page.route('**/rest/v1/catalog_metadata*', (route) => route.fulfill(json([{ version: snapshot.version }])));
		await page.route('**/rest/v1/rpc/get_storefront_snapshot*', (route) => route.fulfill(json(snapshot)));
		await page.route('**/rest/v1/product_popularity*', (route) => route.fulfill(json([])));
		await page.route('**/rest/v1/availability*', (route) => route.fulfill(json([])));
	});

	test('se ve suelto a S/ 5 y cada medida con su nombre, cantidad y ahorro', async ({ page }) => {
		await page.goto('/producto/limpiapipas-metalico');
		await expect(page.getByTestId('unit-price')).toHaveText('S/ 5.00', { timeout: 25_000 });
		await expect(page.getByTestId('tier-name')).toHaveText(['Docena', 'Medio cajón', 'Cajón']);
		await expect(page.getByTestId('tier-row').nth(3)).toContainText(/Cajón\s*200 unidades\s*S\/ 4\.00\s*−20%/);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
		await page.getByTestId('tiers').scrollIntoViewIfNeeded();
		await page.screenshot({ path: test.info().outputPath('tienda.png') });
	});

	for (const [name, each, total] of [['Docena', '4.80', '57.60'], ['Medio cajón', '4.30', '430.00'], ['Cajón', '4.00', '800.00']] as const) {
		test(`${name}: al tocarla paga S/ ${each} cada una y el carrito suma S/ ${total}`, async ({ page }) => {
			await page.goto('/producto/limpiapipas-metalico');
			await page.getByRole('button', { name: new RegExp(`^${name}: `) }).click({ timeout: 25_000 });
			await page.getByTestId('add-to-cart').click();
			await page.goto('/carrito');
			await expect(page.getByTestId('cart-line')).toContainText(`S/ ${each}`, { timeout: 25_000 });
			await expect(page.getByTestId('cart-subtotal')).toHaveText(`S/ ${total}`);
		});
	}
});
