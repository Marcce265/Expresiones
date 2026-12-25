import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';

const viewports = [
	{ name: 'móvil', width: 390, height: 844 },
	{ name: 'tableta', width: 768, height: 1024 },
	{ name: 'escritorio', width: 1366, height: 768 }
];
const slow = { timeout: 20_000 };

async function openHome(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByTestId('home-grid')).toBeVisible(slow);
}

for (const vp of viewports) {
	test(`inicio ${vp.width}x${vp.height}: menú arriba, portada, vitrina y productos`, async ({ page }) => {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		await openHome(page);
		await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Encuentra lo que necesitas');
		await expect(page.locator('nav:visible').getByRole('link', { name: 'Productos' })).toBeVisible();
		// Un solo buscador: el de la portada.
		await expect(page.locator('[data-testid="open-search"]:visible')).toHaveCount(0);
		await expect(page.getByTestId('home-search')).toBeVisible();
		await expect(page.locator('[data-cart-target]:visible')).toHaveCount(1);
		// Un solo menú. En el celular no va nada arriba; en pantallas grandes, el logo sin letras a 2 px de los iconos.
		await expect(page.locator('nav[aria-label="Navegación principal"]:visible')).toHaveCount(1);
		if (vp.width <= 760) await expect(page.getByTestId('store-header')).toBeHidden();
		else {
			const logo = page.getByTestId('store-header').locator('img');
			await expect(logo).toHaveAttribute('src', '/images/brand/ramo.webp');
			expect((await logo.boundingBox())!.height).toBe(24);
		}
		// El producto estrella se ve entero en su tarjeta, con precio y botón.
		const star = page.getByTestId('home-hero').getByTestId('product-card');
		await expect(star).toContainText(/S\/ \d+\.\d{2}/);
		const [box, add] = await Promise.all([star.boundingBox(), star.getByRole('button', { name: 'Agregar' }).boundingBox()]);
		expect(add!.x + add!.width).toBeLessThanOrEqual(box!.x + box!.width);
		expect(await page.getByTestId('home-deals').getByRole('listitem').count()).toBeGreaterThanOrEqual(2);

		const cards = page.getByTestId('home-grid').getByTestId('product-card');
		expect(await cards.count()).toBeGreaterThanOrEqual(2);
		await expect(cards.first()).toContainText(/S\/ \d+\.\d{2}/);
		await expect(page.getByTestId('store-footer')).toBeAttached();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	});
}

test('el buscador se abre desde la portada, muestra precios y devuelve el foco al cerrar', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await openHome(page);
	await page.getByTestId('home-search').click();
	const box = page.getByRole('searchbox', { name: 'Buscar productos' });
	await expect(box).toBeFocused();
	await box.fill('floratape');
	const results = page.getByTestId('search-results');
	await expect(results.getByRole('link').first()).toContainText(/floratape/i);
	await expect(results.getByRole('link').first()).toContainText(/S\/ \d+\.\d{2}/);
	await page.keyboard.press('Escape');
	await expect(results).toHaveCount(0);
	await expect(page.getByTestId('home-search')).toBeFocused();
	await page.goto('/catalogo');
	await page.locator('[data-testid="open-search"]:visible').click();
	await box.fill('floratape');
	await results.getByRole('link').first().click();
	await expect(page).toHaveURL(/\/producto\//);
	await expect(results).toHaveCount(0);
	// El nombre de una familia lleva a su catálogo; con el color, directo a ese color.
	await page.locator('[data-testid="open-search"]:visible').click();
	await box.fill('limpiapipas verde militar');
	await expect(results.getByRole('link').first()).toHaveAttribute('href', /variante=verde-militar$/);
	await box.fill('limpiapipas');
	await results.getByRole('link').filter({ hasText: 'Limpiapipas premium' }).first().click();
	await expect(page.getByTestId('family-grid')).toBeVisible();
});

test('lo que la dueña cambia en «Portada» se ve en el inicio', async ({ page }) => {
	// La política de seguridad solo admite fotos del propio almacén.
	const photo = 'https://lxbylxsdiydmtnjwyjqt.supabase.co/storage/v1/object/public/catalog/site/home/mama.webp';
	const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8'));
	snapshot.version = 987670;
	snapshot.settings.texts = { ...snapshot.settings.texts, 'home.title': 'Regalos para mamá', 'home.subtitle': 'Todo listo para mayo.', 'home.heroImage': photo };
	const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
	await page.route('**/rest/v1/catalog_metadata*', (route) => route.fulfill(json([{ version: snapshot.version }])));
	await page.route('**/rest/v1/rpc/get_storefront_snapshot*', (route) => route.fulfill(json(snapshot)));
	await page.route(photo, (route) => route.fulfill({ path: 'static/images/tienda/papel.webp', contentType: 'image/webp' }));
	await page.setViewportSize({ width: 390, height: 844 });
	await openHome(page);
	const hero = page.getByTestId('home-hero');
	await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Regalos para mamá');
	await expect(hero).toContainText('Todo listo para mayo.');
	await expect(hero.locator('.propia img')).toHaveAttribute('src', photo);
	await page.screenshot({ path: test.info().outputPath('portada-propia.png') });
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.screenshot({ path: test.info().outputPath('portada-propia-pc.png') });
});
