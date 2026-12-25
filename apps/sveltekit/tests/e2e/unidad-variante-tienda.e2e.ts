import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

/** Snapshot simulado (no toca ninguna base): una variante de LIMPIAPIPAS se vende por KILO. */
const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-small.json', 'utf8'));
snapshot.version = 987655;
const family = snapshot.families.find((row: { slug: string }) => row.slug === 'limpiapipas-premium-8mm');
for (const variant of snapshot.variants) {
	if (variant.family_id === family.id && variant.slug === 'verde-pasto') variant.sale_unit = 'kilo';
}

test.describe('unidad de venta por variante en la tienda', () => {
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
		await page.route('**/rest/v1/catalog_metadata*', (route) => route.fulfill(json([{ version: snapshot.version }])));
		await page.route('**/rest/v1/rpc/get_storefront_snapshot*', (route) => route.fulfill(json(snapshot)));
		await page.route('**/rest/v1/product_popularity*', (route) => route.fulfill(json([])));
		await page.route('**/rest/v1/availability*', (route) => route.fulfill(json([])));
	});

	test('la ficha y el carrito dicen «kilo» solo en esa variante', async ({ page }) => {
		await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
		await expect(page.getByTestId('buy-box').getByText('por paquete de 100 unidades', { exact: true })).toBeVisible({ timeout: 25_000 });
		await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-pasto');
		await expect(page.getByTestId('buy-box').getByText('por kilo', { exact: true })).toBeVisible({ timeout: 25_000 });
		await expect(page.getByTestId('unit-price')).toHaveText('S/ 5.00');
		await page.getByTestId('add-to-cart').click();
		await page.goto('/carrito');
		await expect(page.getByTestId('cart-line')).toHaveCount(1, { timeout: 25_000 });
		await expect(page.getByTestId('cart-line')).toContainText('por kilo');
		await expect(page.getByTestId('cart-subtotal')).toHaveText('S/ 5.00');
	});
});
