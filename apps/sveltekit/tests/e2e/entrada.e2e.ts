import { expect, test } from './fixtures';

// Primera visita de verdad: sin la marca de «sello ya visto» ni catálogo guardado.
test.use({ firstVisit: true, storageState: { cookies: [], origins: [] } });
const seal = '[data-testid="store-loading"]';

test('el sello sale una vez por visita: al recargar, la tienda aparece de frente', async ({ page }) => {
	// El sello dura un segundo: se mira desde el primer instante, no cuando ya cargó todo.
	await page.goto('/', { waitUntil: 'commit' });
	await expect(page.locator(seal)).toBeVisible();
	await expect(page.locator(seal)).toHaveCount(0);
	for (const path of ['/', '/producto/limpiapipas-premium-8mm']) {
		await page.goto(path, { waitUntil: 'commit' });
		await expect(page.locator(seal)).toBeHidden();
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(page.locator(seal)).toHaveCount(0);
	}
});

test('un enlace directo a un producto muestra el sello sin esperar el código y luego abre la ficha', async ({ page }) => {
	let release = () => {};
	const hold = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/_app/immutable/**/*.js', async (route) => {
		await hold;
		await route.continue();
	});
	await page.goto('/producto/limpiapipas-premium-8mm', { waitUntil: 'commit' });
	await expect(page.locator(seal)).toBeVisible();
	await expect(page.locator(`${seal} .ramo`)).toBeVisible();
	release();
	await expect(page.getByRole('heading', { level: 1 })).toContainText(/limpiapipas/i);
	await expect(page.locator(seal)).toHaveCount(0);
});

test('el panel no muestra el sello de la tienda ni pide su catálogo', async ({ page }) => {
	const asked: string[] = [];
	page.on('request', (request) => {
		if (/get_storefront_snapshot/.test(request.url())) asked.push(request.url());
	});
	await page.goto('/admin');
	await expect(page.getByTestId('admin-loading')).toBeVisible();
	await expect(page.locator(seal)).toBeHidden();
	expect(asked).toEqual([]);
});

test('la primera visita pide el catálogo una sola vez, sin permiso previo, y no baja lo del panel', async ({ page }) => {
	const asked: string[] = [];
	const heavy: string[] = [];
	page.on('request', (request) => {
		if (/get_storefront_snapshot/.test(request.url())) asked.push(`${request.method()} ${request.headers()['apikey'] ? 'con' : 'sin'} cabecera`);
		if (/Montserrat|EE-|jashy_chibi_assistant/.test(request.url())) heavy.push(request.url());
	});
	await page.goto('/catalogo');
	await expect(page.getByTestId('product-card').first()).toBeVisible();
	await expect(page.locator(seal)).toHaveCount(0);
	expect(asked).toEqual(['GET sin cabecera']);
	expect(heavy).toEqual([]);
});
