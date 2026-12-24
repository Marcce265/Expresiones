import { expect, test, type Page } from './fixtures';

const slow = { timeout: 25_000 };
const TILES = 'https://tile.openstreetmap.org/**';

async function openPickup(page: Page): Promise<void> {
	await page.goto('/producto/coronitas-decorativas');
	await page.getByTestId('add-to-cart').click(slow);
	await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveText('1');
	await page.goto('/coordinar');
	await page.getByTestId('pickup-map').scrollIntoViewIfNeeded(slow);
}
const painted = (page: Page) => page.locator('.leaflet-tile').evaluateAll((list) => list.filter((item) => (item as HTMLImageElement).naturalWidth > 0).length);

test.describe('mapa de entrega', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('pide las imágenes diciendo de qué web vienen y las pinta', async ({ page }) => {
		const referers: (string | undefined)[] = [];
		await page.route(TILES, async (route) => {
			referers.push((await route.request().allHeaders())['referer']);
			await route.fulfill({ path: 'static/favicon.png', contentType: 'image/png' });
		});
		await openPickup(page);
		await expect.poll(() => painted(page)).toBeGreaterThan(0);
		await expect(page.getByTestId('map-failed')).toHaveCount(0);
		expect(referers.length).toBeGreaterThan(0);
		expect(referers.every((item) => item?.startsWith('http://localhost'))).toBe(true);
	});

	test('un tropiezo momentáneo se reintenta solo', async ({ page }) => {
		let down = true;
		await page.route(TILES, (route) => (down ? route.abort() : route.fulfill({ path: 'static/favicon.png', contentType: 'image/png' })));
		page.once('requestfailed', () => setTimeout(() => (down = false), 600));
		await openPickup(page);
		await expect.poll(() => painted(page), { timeout: 8000 }).toBeGreaterThan(0);
		await expect(page.getByTestId('map-failed')).toHaveCount(0);
	});

	test('si no carga, ofrece Google Maps y «Reintentar» lo recupera', async ({ page }) => {
		let down = true;
		await page.route(TILES, (route) => (down ? route.abort() : route.fulfill({ path: 'static/favicon.png', contentType: 'image/png' })));
		await openPickup(page);
		const notice = page.getByTestId('map-failed');
		await expect(notice).toBeVisible({ timeout: 10_000 });
		await expect(notice.getByRole('link', { name: 'Abrir en Google Maps' })).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=-1\d\.\d+,-7\d\.\d+$/);
		down = false;
		await notice.getByRole('button', { name: 'Reintentar' }).click();
		await expect.poll(() => painted(page)).toBeGreaterThan(0);
		await expect(notice).toHaveCount(0);
	});
});
