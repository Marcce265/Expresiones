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

/** Nombres escritos en el mapa. */
const written = (page: Page, map: string) => page.getByTestId(map).locator('canvas[data-nombres]').evaluate((node) => Number((node as HTMLElement).dataset.nombres));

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
		// El crédito de los datos se lee al abrir y se retira solo.
		const credit = map.getByText('Mapa: OpenStreetMap');
		await expect(credit).toHaveCSS('opacity', '1');
		await expect.poll(() => colors(page, 'pickup-map')).toBeGreaterThan(3);
		await expect.poll(() => written(page, 'pickup-map')).toBeGreaterThan(3);
		await expect(page.getByTestId('map-failed')).toHaveCount(0);
		await expect(credit).toHaveCSS('opacity', '0', { timeout: 8000 });
		// Alejar al máximo no deja ver fuera de lo dibujado.
		await map.locator('.leaflet-container').focus();
		for (let i = 0; i < 6; i += 1) await page.keyboard.press('-');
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
		await expect.poll(() => written(page, 'pickup-map')).toBeGreaterThan(3);
		// Sin botones: se acerca con los dedos, la rueda o el teclado.
		await expect(map.getByRole('button', { name: /mapa$/ })).toHaveCount(0);
		/** Tinta cortada por el borde, tapada por el letrero o estirada (lo encimado lo vigila calles.test.ts). */
		const broken = () =>
			map.evaluate((node) => {
				const names = node.querySelector<HTMLCanvasElement>('canvas[data-nombres]')!;
				const sheet = names.getBoundingClientRect();
				const frame = node.querySelector('.leaflet-container')!.getBoundingClientRect();
				const ratio = names.width / sheet.width;
				const found: string[] = [];
				if (Math.abs(ratio - names.height / sheet.height) > 0.01 || Math.abs(sheet.width - parseFloat(names.style.width)) > 0.5) found.push('estirado');
				const inked = (left: number, top: number, width: number, height: number): boolean => {
					const { data } = names.getContext('2d')!.getImageData((left - sheet.left) * ratio, (top - sheet.top) * ratio, Math.max(1, width * ratio), Math.max(1, height * ratio));
					for (let i = 3; i < data.length; i += 4) if (data[i]! > 150) return true;
					return false;
				};
				if (inked(frame.left + 1, frame.top, 0, frame.height)) found.push('cortado a la izquierda');
				if (inked(frame.right - 1, frame.top, 0, frame.height)) found.push('cortado a la derecha');
				if (inked(frame.left, frame.top + 1, frame.width, 0)) found.push('cortado arriba');
				if (inked(frame.left, frame.bottom - 1, frame.width, 0)) found.push('cortado abajo');
				for (const cover of node.querySelectorAll('[data-tapa]')) {
					const box = cover.getBoundingClientRect();
					if (inked(box.left + 3, box.top + 3, box.width - 6, box.height - 6)) found.push('tapado');
				}
				return found;
			});
		const pin = map.locator('.expresiones-pin');
		// El letrero no tapa el pin.
		const sign = (await map.locator('[data-letrero]').boundingBox())!;
		expect((await pin.boundingBox())!.y).toBeGreaterThan(sign.y + sign.height);
		await map.locator('.leaflet-container').focus();
		for (const key of ['-', '+', '+', '-']) {
			await page.keyboard.press(key);
			await page.waitForTimeout(700);
			expect(await broken(), key).toEqual([]);
			await expect(pin).toBeInViewport();
		}
		const box = (await map.boundingBox())!;
		await page.mouse.move(box.x + 200, box.y + 250);
		await page.mouse.down();
		await page.mouse.move(box.x + 120, box.y + 190, { steps: 6 });
		await page.mouse.up();
		// Al soltar sigue de largo un momento: los nombres se miden con el mapa ya quieto.
		const seat = () => map.locator('.leaflet-map-pane').evaluate((node) => getComputedStyle(node).transform);
		await expect
			.poll(async () => {
				const before = await seat();
				await page.waitForTimeout(400);
				return before === (await seat());
			}, { timeout: 8000 })
			.toBe(true);
		expect(await broken(), 'al arrastrar').toEqual([]);
	});

	test('arrastrar no vuelve a pintar el plano: así no se traba en celulares lentos', async ({ page }) => {
		await page.addInitScript(() => {
			const count = { plano: 0, trazos: 0 };
			Object.assign(window, { __pintado: count });
			const { stroke } = CanvasRenderingContext2D.prototype;
			CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, ...args: []) {
				if (this.canvas.closest('.leaflet-calles-pane')) count.plano += 1;
				return stroke.apply(this, args);
			};
			window.Path2D = class extends Path2D {
				constructor(...args: []) {
					super(...args);
					count.trazos += 1;
				}
			};
		});
		await page.route(TILES, (route) => route.abort());
		await openPickup(page);
		const map = page.getByTestId('pickup-map');
		await expect(map).toHaveAttribute('data-base', 'streets', slow);
		await expect.poll(() => written(page, 'pickup-map')).toBeGreaterThan(3);
		await page.waitForTimeout(500);
		const painted = () => page.evaluate(() => ({ ...(window as unknown as { __pintado: { plano: number; trazos: number } }).__pintado }));
		const before = await painted();
		expect(before.plano).toBeGreaterThan(0);
		const box = (await map.boundingBox())!;
		await page.mouse.move(box.x + 200, box.y + 250);
		await page.mouse.down();
		await page.mouse.move(box.x + 140, box.y + 210, { steps: 12 });
		await page.waitForTimeout(150);
		await page.mouse.up();
		await page.waitForTimeout(700);
		expect((await painted()).plano).toBe(before.plano);
		// Al acercar se repinta una sola vez, al terminar, y con los trazos ya guardados.
		await map.locator('.leaflet-container').focus();
		await page.keyboard.press('+');
		await page.waitForTimeout(900);
		const after = await painted();
		expect(after.plano).toBeGreaterThan(before.plano);
		expect(after.plano - before.plano).toBeLessThanOrEqual(before.plano);
	});

	test('la rueda baja por la página y solo acerca el mapa cuando se elige', async ({ page, browserName, isMobile }) => {
		test.skip(browserName === 'webkit' && isMobile, 'El iPhone no tiene rueda.');
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.route(TILES, (route) => route.abort());
		await openPickup(page);
		const map = page.getByTestId('pickup-map');
		await expect(map).toHaveAttribute('data-base', 'streets', slow);
		await map.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
		const pane = map.locator('.leaflet-calles-pane canvas');
		const drawing = () => pane.evaluate((node) => (node as HTMLCanvasElement).toDataURL().length);
		await page.waitForTimeout(400);
		const still = await drawing();
		const box = (await map.boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.8);
		const from = await page.evaluate(() => scrollY);
		await page.mouse.wheel(0, 120);
		await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(from);
		expect(await drawing()).toBe(still);
		await map.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.8);
		const chosen = await page.evaluate(() => scrollY);
		await page.mouse.wheel(0, -240);
		await expect.poll(drawing).not.toBe(still);
		expect(await page.evaluate(() => scrollY)).toBe(chosen);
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
