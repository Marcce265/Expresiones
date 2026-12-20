import { expect, test, type Page } from './fixtures';

// Reestilo de la tienda: celular y tableta usan la barra inferior flotante en cápsula; ya no hay cabecera superior con logo.
const viewports = [
	{ name: 'móvil', width: 390, height: 844, header: false, bar: true, sidebar: false },
	{ name: 'tableta', width: 768, height: 1024, header: false, bar: true, sidebar: false },
	{ name: 'escritorio', width: 1366, height: 768, header: false, bar: false, sidebar: true }
];

async function openHome(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByTestId('featured-grid')).toBeVisible({ timeout: 20_000 });
}

for (const vp of viewports) {
	test(`inicio ${vp.width}x${vp.height}: navegación, título, buscador y tarjetas`, async ({ page }) => {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		await openHome(page);

		await expect(page.getByRole('heading', { level: 1 })).toContainText(/Encuentra lo que/);
		await expect(page.getByRole('searchbox', { name: 'Buscar productos' })).toBeVisible();

		await expect(page.locator('header').first()).toBeVisible({ visible: vp.header });
		await expect(page.getByRole('navigation', { name: 'Navegación principal' }).first()).toBeVisible({
			visible: vp.bar || vp.sidebar
		});
		if (vp.sidebar) await expect(page.locator('aside')).toBeVisible();
		else await expect(page.locator('aside')).toBeHidden();
		if (vp.bar) await expect(page.locator('nav.fixed')).toBeVisible();
		else await expect(page.locator('nav.fixed')).toBeHidden();

		const cards = page.getByTestId('featured-grid').getByTestId('product-card');
		expect(await cards.count()).toBeGreaterThanOrEqual(2);
		await expect(cards.first()).toContainText(/S\/ \d+\.\d{2}/);
		await expect(page.getByTestId('store-footer')).toBeAttached();
	});
}

test('el buscador filtra con el dominio y muestra precios', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await openHome(page);
	await page.getByRole('searchbox', { name: 'Buscar productos' }).fill('floratape');
	await page.getByRole('button', { name: 'Buscar', exact: true }).click();
	await expect(page.getByTestId('search-results')).toBeVisible();
	await expect(page.getByTestId('search-results').getByTestId('product-card').first()).toContainText(/S\/ \d+\.\d{2}/);
});
