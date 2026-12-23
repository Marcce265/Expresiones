import { expect, test, type Page } from './fixtures';

/**
 * Llega un catálogo más nuevo (la dueña publicó algo) mientras el cliente usa la tienda: no se pierde nada
 * de lo que estaba haciendo. La copia guardada se marca como vieja y la nueva se retiene hasta `release`.
 */
async function openWithOldCopy(page: Page, path: string, ready: () => Promise<void>): Promise<() => Promise<void>> {
	await page.goto(path);
	await ready();
	await page.waitForFunction(() => localStorage.getItem('expresiones.catalog.snapshot.v1') !== null);
	await page.evaluate(() => {
		const key = 'expresiones.catalog.snapshot.v1';
		const entry = JSON.parse(localStorage.getItem(key)!) as { version: number; snapshot: { version: number } };
		entry.version = entry.snapshot.version = 1;
		localStorage.setItem(key, JSON.stringify(entry));
	});
	let open = () => {};
	const gate = new Promise<void>((resolve) => (open = resolve));
	await page.route(/\/rest\/v1\/catalog_metadata/, async (route) => {
		await gate;
		await route.fallback();
	});
	await page.reload();
	await ready();
	return async () => {
		open();
		await page.waitForFunction(() => (JSON.parse(localStorage.getItem('expresiones.catalog.snapshot.v1')!) as { version: number }).version !== 1);
		// Un par de cuadros para que la tienda pinte el catálogo nuevo.
		await page.waitForTimeout(300);
	};
}
const slow = { timeout: 25_000 };

test('la búsqueda del cliente sigue ahí cuando llega un catálogo más nuevo', async ({ page }) => {
	const cards = page.getByTestId('catalog-grid').getByTestId('product-card');
	const release = await openWithOldCopy(page, '/catalogo?categoria=materials&familia=limpiapipas-premium-8mm', () => expect(cards.first()).toBeVisible(slow));
	const box = page.getByRole('searchbox', { name: 'Buscar en el catálogo' });
	await box.fill('verde militar');
	await expect(cards).toHaveCount(1);
	await release();
	await expect(box).toHaveValue('verde militar');
	await expect(cards).toHaveCount(1);
});

test('la cantidad elegida sigue ahí cuando llega un catálogo más nuevo', async ({ page }) => {
	const add = page.getByTestId('add-to-cart');
	const release = await openWithOldCopy(page, '/producto/coronitas-decorativas', () => expect(add).toContainText('S/ 4.00', slow));
	await page.getByRole('button', { name: 'Aumentar cantidad' }).click();
	await expect(add).toContainText('S/ 8.00');
	await release();
	await expect(add).toContainText('S/ 8.00');
});
