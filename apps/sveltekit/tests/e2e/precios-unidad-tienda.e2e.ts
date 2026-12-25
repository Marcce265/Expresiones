import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

/** Snapshot simulado (copia local, no toca ninguna base): el alambre vende 1 kg por KILO y el resto por paquete. */
const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8'));
snapshot.version = 987660;

test.describe('unidad de cada precio en la tienda', () => {
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
		await page.route('**/rest/v1/catalog_metadata*', (route) => route.fulfill(json([{ version: snapshot.version }])));
		await page.route('**/rest/v1/rpc/get_storefront_snapshot*', (route) => route.fulfill(json(snapshot)));
		await page.route('**/rest/v1/product_popularity*', (route) => route.fulfill(json([])));
		await page.route('**/rest/v1/availability*', (route) => route.fulfill(json([])));
	});

	test('la ficha dice que se vende por kilo en la de 1 kg y por paquete en las demás', async ({ page }) => {
		await page.goto('/producto/alambre-floral');
		const packs = page.getByTestId('presentations');
		await expect(packs).toBeVisible({ timeout: 25_000 });
		await packs.getByRole('radio', { name: /1 kg/ }).click();
		await expect(page.getByTestId('buy-box').getByText('Kilo', { exact: true })).toBeVisible();
		await expect(page.getByTestId('unit-price')).toHaveText('S/ 35.00');
		await packs.getByRole('radio', { name: /25 varillas/ }).click();
		await expect(page.getByTestId('buy-box').getByText('Paquete de 25 varillas', { exact: true })).toBeVisible();
		await expect(page.getByTestId('unit-price')).toHaveText('S/ 8.00');
	});

	test('el carrito dice «por kilo» y el total no cambia', async ({ page }) => {
		await page.goto('/producto/alambre-floral');
		await expect(page.getByTestId('presentations')).toBeVisible({ timeout: 25_000 });
		await page.getByRole('radio', { name: /1 kg/ }).click();
		await page.getByTestId('add-to-cart').click();
		await page.goto('/carrito');
		await expect(page.getByTestId('cart-line')).toHaveCount(1, { timeout: 25_000 });
		await expect(page.getByTestId('cart-line')).toContainText('S/ 35.00 por kilo');
		await expect(page.getByTestId('cart-subtotal')).toHaveText('S/ 35.00');
	});
});
