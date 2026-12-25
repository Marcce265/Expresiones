import { expect, test, type Page } from './fixtures';

const slow = { timeout: 25_000 };
const TILES = 'https://tile.openstreetmap.org/**';
const STREETS = '**/data/calles/**';

async function openPickup(page: Page): Promise<void> {
	await page.goto('/producto/coronitas-decorativas');
	await page.getByTestId('add-to-cart').click(slow);
	await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveText('1');
	await page.goto('/coordinar');
	await page.getByTestId('pickup-map').scrollIntoViewIfNeeded(slow);
}
const painted = (page: Page) => page.locator('.leaflet-tile').evaluateAll((list) => list.filter((item) => (item as HTMLImageElement).naturalWidth > 0).length);
/** Colores distintos que hay de verdad en el dibujo: un cuadro vacío tendría uno solo. */
const colors = (page: Page, map: string) =>
	page.getByTestId(map).locator('canvas').first().evaluate((node) => {
		const canvas = node as HTMLCanvasElement;
		const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
		const found = new Set<number>();
		for (let i = 0; i < data.length; i += 40) found.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
		return found.size;
	});

test.describe('mapa de entrega', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('abre con calles propias, sin pedir nada a otra web', async ({ page }) => {
		const outside: string[] = [];
		await page.route(TILES, (route) => {
			outside.push(route.request().url());
			return route.abort();
		});
		await openPickup(page);
		const map = page.getByTestId('pickup-map');
		await expect(map).toHaveAttribute('data-base', 'streets', slow);
		await expect.poll(() => colors(page, 'pickup-map')).toBeGreaterThan(3);
		await expect(map.locator('.mapa-nombre span').first()).toBeVisible();
		await expect(page.getByTestId('map-failed')).toHaveCount(0);
		// El crédito de los datos se lee al abrir y se retira solo.
		const credit = map.getByText('Mapa: OpenStreetMap');
		await expect(credit).toHaveCSS('opacity', '1');
		await expect(credit).toHaveCSS('opacity', '0', { timeout: 8000 });
		// Alejar al máximo no deja ver fuera de lo dibujado.
		for (let i = 0; i < 6; i += 1) await map.getByRole('button', { name: 'Alejar mapa' }).click();
		await expect.poll(() => colors(page, 'pickup-map')).toBeGreaterThan(3);
		expect(outside).toEqual([]);
	});

	test('si la señal falla un momento, insiste solo y no avisa nada', async ({ page }) => {
		let drops = 0;
		await page.route(TILES, (route) => route.abort());
		await page.route(STREETS, (route) => (++drops <= 2 ? route.abort() : route.continue()));
		await openPickup(page);
		await expect(page.getByTestId('pickup-map')).toHaveAttribute('data-base', 'streets', slow);
		expect(drops).toBeGreaterThan(2);
		await expect(page.getByTestId('map-failed')).toHaveCount(0);
	});

	test('Shalom: el Perú antes de elegir y las calles de la agencia elegida', async ({ page }) => {
		const outside: string[] = [];
		await page.route(TILES, (route) => {
			outside.push(route.request().url());
			return route.abort();
		});
		await openPickup(page);
		await page.getByTestId('delivery-shalom').click();
		await page.getByRole('button', { name: 'Ver mapa' }).click(slow);
		const map = page.getByTestId('shalom-map');
		await expect(map).toHaveAttribute('data-base', 'peru', slow);
		await expect.poll(() => colors(page, 'shalom-map')).toBeGreaterThan(2);
		for (const [name, option] of [['Departamento', 'Áncash'], ['Provincia', 'Casma'], ['Distrito', 'Casma']] as const) {
			await page.getByRole('combobox', { name }).click();
			await page.getByRole('option', { name: new RegExp(`^${option.replace('Á', '[ÁA]')}$`, 'i') }).click();
		}
		await page.getByTestId('agency-results').getByRole('radio').first().check({ force: true });
		await expect(map).toHaveAttribute('data-base', 'streets', slow);
		await expect.poll(() => colors(page, 'shalom-map')).toBeGreaterThan(3);
		// Un solo lienzo, aunque se cambie de agencia.
		await expect(map.locator('.leaflet-calles-pane canvas')).toHaveCount(1);
		await expect(page.getByTestId('map-failed')).toHaveCount(0);
		expect(outside).toEqual([]);
	});

	test('los nombres y los iconos se leen enteros al acercar, alejar y arrastrar', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await page.route(TILES, (route) => route.abort());
		await openPickup(page);
		const map = page.getByTestId('pickup-map');
		await expect(map).toHaveAttribute('data-base', 'streets', slow);
		/** Lo que esté cortado por el borde, encimado, tapado por el letrero o con la letra deformada. */
		const broken = () =>
			map.evaluate((node) => {
				const frame = node.getBoundingClientRect();
				const covers = [...node.querySelectorAll('[data-tapa]')].map((item) => item.getBoundingClientRect());
				const meets = (a: DOMRect, b: DOMRect) => a.left < b.right - 1.5 && a.right > b.left + 1.5 && a.top < b.bottom - 1.5 && a.bottom > b.top + 1.5;
				const words = [...node.querySelectorAll('.mapa-nombre.lugar b, .mapa-nombre.lugar svg')]
					.map((item) => ({ box: item.getBoundingClientRect(), text: item.closest('span')!.textContent ?? '', size: getComputedStyle(item).fontSize, icon: item.tagName === 'svg' }))
					.filter(({ box }) => meets(box, frame));
				const found: string[] = [];
				words.forEach(({ box, text, size, icon }, index) => {
					if (box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom) found.push(`cortado: ${text}`);
					if (covers.some((cover) => meets(box, cover))) found.push(`tapado: ${text}`);
					if (!icon && size !== '11px') found.push(`deforme: ${text}`);
					for (const other of words.slice(index + 1)) if (meets(box, other.box)) found.push(`encimado: ${text} / ${other.text}`);
				});
				return found;
			});
		await expect(map.locator('.mapa-nombre.lugar svg').first()).toBeVisible();
		const pin = map.locator('.expresiones-pin');
		// El letrero no tapa el pin.
		const sign = (await map.locator('[data-letrero]').boundingBox())!;
		expect((await pin.boundingBox())!.y).toBeGreaterThan(sign.y + sign.height);
		for (const button of ['Alejar mapa', 'Acercar mapa', 'Acercar mapa', 'Alejar mapa']) {
			await map.getByRole('button', { name: button }).click();
			await page.waitForTimeout(700);
			expect(await broken(), button).toEqual([]);
			await expect(pin).toBeInViewport();
		}
		const box = (await map.boundingBox())!;
		await page.mouse.move(box.x + 200, box.y + 250);
		await page.mouse.down();
		await page.mouse.move(box.x + 120, box.y + 190, { steps: 6 });
		await page.mouse.up();
		await page.waitForTimeout(900);
		expect(await broken(), 'al arrastrar').toEqual([]);
	});

	test('un lugar sin calles propias usa el respaldo, diciendo de qué web se pide', async ({ page }) => {
		const referers: (string | undefined)[] = [];
		await page.route(STREETS, (route) => route.fulfill({ status: 404, body: '' }));
		let down = true;
		await page.route(TILES, async (route) => {
			referers.push((await route.request().allHeaders())['referer']);
			await (down ? route.abort() : route.fulfill({ path: 'static/favicon.png', contentType: 'image/png' }));
		});
		// Un tropiezo momentáneo se reintenta solo.
		page.once('requestfailed', () => setTimeout(() => (down = false), 600));
		await openPickup(page);
		await expect(page.getByTestId('pickup-map')).toHaveAttribute('data-base', 'tiles', slow);
		await expect.poll(() => painted(page), { timeout: 8000 }).toBeGreaterThan(0);
		await expect(page.getByTestId('map-failed')).toHaveCount(0);
		await expect(page.getByTestId('pickup-map').getByText('Mapa: OpenStreetMap')).toHaveCSS('opacity', '1');
		expect(referers.every((item) => item?.startsWith('http://localhost'))).toBe(true);
	});

	test('solo sin nada de señal avisa, ofrece Google Maps y «Reintentar» lo recupera', async ({ page }) => {
		let down = true;
		await page.route(STREETS, (route) => (down ? route.abort() : route.continue()));
		await page.route(TILES, (route) => route.abort());
		await openPickup(page);
		const notice = page.getByTestId('map-failed');
		await expect(notice).toBeVisible({ timeout: 25_000 });
		await expect(notice.getByRole('link', { name: 'Abrir en Google Maps' })).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=-1\d\.\d+,-7\d\.\d+$/);
		down = false;
		await notice.getByRole('button', { name: 'Reintentar' }).click();
		await expect(page.getByTestId('pickup-map')).toHaveAttribute('data-base', 'streets', slow);
		await expect(notice).toHaveCount(0);
	});
});
