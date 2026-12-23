import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { mockSupabase, openFullEditor, signIn, webpSize, type MockOptions, type MockState } from './admin-mock';

/** Ficha viva: el producto se edita sobre su propia tarjeta. Nada sale a la red real. */
type Pack = { key: string; label: string; price: number; contentQuantity: number | null; saleUnit: string | null; active: boolean };
type Save = { id: string; name: string; category: string; basePrice: number; unitLabel: string; priceTiers: { minQuantity: number; unitPrice: number }[]; presentations: Pack[] | null; images: unknown; colors?: { name: string }[]; variants?: { name: string }[] };

const photo = (name: string, width = 600, height = 900) => async (page: Page) => ({
	name,
	mimeType: 'image/jpeg',
	buffer: Buffer.from(
		await page.evaluate(([w, h]) => {
			const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
			const paint = canvas.getContext('2d')!;
			paint.fillStyle = '#c85';
			paint.fillRect(0, 0, w!, h!);
			paint.fillStyle = '#fff';
			paint.fillRect(0, 0, w!, h! / 4);
			return canvas.toDataURL('image/jpeg').split(',')[1]!;
		}, [width, height]),
		'base64'
	)
});
const price = (page: Page, measure: string) => page.getByRole('textbox', { name: `Precio de ${measure}`, exact: true });
const editButton = (page: Page, name: string) => page.getByRole('button', { name: `Editar ${name}`, exact: true });

async function open(page: Page, options: MockOptions = {}): Promise<MockState> {
	const state = await mockSupabase(page, options);
	await signIn(page);
	await expect(page.getByTestId('catalog-add')).toBeVisible();
	return state;
}
async function openMore(page: Page) {
	const more = page.getByTestId('ficha-more');
	if (!(await more.evaluate((node) => (node as HTMLDetailsElement).open))) await more.locator('summary').click();
}
async function addPhoto(page: Page, name = 'foto.jpg') {
	await page.getByTestId('ficha-input').setInputFiles(await photo(name)(page));
	await expect(page.getByTestId('ficha-zoom')).toBeVisible();
}
/** Suelta fotos sobre la pantalla, como al arrastrarlas desde la carpeta de descargas. */
async function drop(page: Page, count: number) {
	const files = await Promise.all(Array.from({ length: count }, (_, index) => photo(`w${index}.jpg`, 300 + index, 300)(page)));
	await page.evaluate((list) => {
		const data = new DataTransfer();
		for (const item of list) data.items.add(new File([Uint8Array.from(atob(item.body), (char) => char.charCodeAt(0))], item.name, { type: 'image/jpeg' }));
		window.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
	}, files.map((file) => ({ name: file.name, body: file.buffer.toString('base64') })));
}

for (const [device, viewport] of [['celular', { width: 390, height: 844 }], ['computadora', { width: 1280, height: 800 }]] as const) {
	test.describe(`ficha viva en ${device}`, () => {
		test.use({ viewport });

		test('un producto nuevo: foto, nombre y cada precio con su medida', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('catalog-add').click();
			await expect(page.getByTestId('ficha')).toBeVisible();
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha-toast')).toHaveText('Solo falta la foto');
			await addPhoto(page);
			await expect(page.getByTestId('ficha-toast')).toHaveCount(0);
			await page.getByTestId('ficha-name').fill('Limpiapipas metálico');
			await price(page, 'unidad').fill('5');
			for (const [measure, value, quantity] of [['Docena', '4.80', '12'], ['Medio cajón', '4.30', '100'], ['Cajón', '4', '200']] as const) {
				await page.getByRole('button', { name: measure, exact: true }).click();
				await price(page, `cada unidad en ${measure.toLowerCase()}`).fill(value);
				await page.getByLabel(`Cuántas trae ${measure.toLowerCase()}`).fill(quantity);
			}
			await expect(page.getByText('Total S/ 800.00 · 20% menos')).toBeVisible();
			await price(page, 'cada unidad en cajón').fill('800');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha-toast')).toContainText('Pon el precio de cada unidad, no el total');
			await price(page, 'cada unidad en cajón').fill('4');
			await page.screenshot({ path: test.info().outputPath('ficha-precios.png') });
			expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			const save = state.saves[0] as unknown as Save;
			expect(state.saves).toHaveLength(1);
			expect(save).toMatchObject({ id: 'limpiapipas-metalico', category: 'materials', basePrice: 5, unitLabel: 'UNIDAD' });
			expect(save.presentations ?? []).toEqual([]);
			expect(save.priceTiers).toEqual([{ minQuantity: 12, unitPrice: 4.8, label: 'DOCENA' }, { minQuantity: 100, unitPrice: 4.3, label: 'MEDIO CAJÓN' }, { minQuantity: 200, unitPrice: 4, label: 'CAJÓN' }]);
			// Las dos fotos subidas son cuadradas (la original era vertical).
			expect(state.uploads.length).toBeGreaterThanOrEqual(2);
			await expect(page.getByTestId('ficha-badge')).toHaveCount(0);
		});

		test('acercar y mover la foto cambia lo que se sube; deshacer vuelve atrás', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			const image = page.getByTestId('ficha-photo').locator('img');
			await page.getByTestId('ficha-zoom').fill('2');
			await expect(image).toHaveAttribute('style', /scale\(2\)/);
			await page.getByTestId('ficha-photo').scrollIntoViewIfNeeded();
			const box = (await page.getByTestId('ficha-photo').boundingBox())!;
			await page.mouse.move(box.x + 150, box.y + 120);
			await page.mouse.down();
			await page.mouse.move(box.x + 190, box.y + 160, { steps: 3 });
			await page.mouse.up();
			await expect(image).not.toHaveAttribute('style', /object-position:\s*50% 50%/);
			await page.getByTestId('ficha-undo').click();
			await expect(image).toHaveAttribute('style', /object-position:\s*50% 50%/);
			await page.getByTestId('ficha-name').fill('Con zoom');
			await price(page, 'unidad').fill('2');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			for (const upload of state.uploads) {
				const size = webpSize(upload.bytes);
				expect(size.width).toBe(size.height);
			}
		});

		test('el borrador sobrevive a cerrar la página y solo se ve en el panel', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			await page.getByTestId('ficha-name').fill('Caja a medias');
			await expect(page.getByTestId('ficha-status')).toHaveText('Borrador guardado en este equipo');
			await page.reload();
			await signInAgain(page);
			await expect(page.getByTestId('ficha-badge')).toHaveText('Borrador');
			await editButton(page, 'Caja a medias').click();
			await expect(page.getByTestId('ficha-photo').locator('img')).toHaveAttribute('src', /^blob:/);
			await expect(page.getByTestId('ficha-name')).toHaveValue('Caja a medias');
			expect(state.saves).toHaveLength(0);
		});

		test('varias fotos crean un borrador por foto y al publicar sigue con el siguiente', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('admin-category-tabs').getByRole('button', { name: /Papel Coreano/ }).click();
			await drop(page, 3);
			await expect(page.getByTestId('ficha-toast')).toHaveText('3 fotos listas. Ponles nombre y precio');
			await page.getByTestId('ficha-name').fill('Papel uno');
			await price(page, 'unidad').fill('5');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha-toast')).toContainText('«Papel uno» publicado');
			await expect(page.getByTestId('ficha-name')).toHaveValue('');
			expect(state.saves[0]).toMatchObject({ category: 'korean_paper' });
			await page.getByTestId('ficha-close').click();
			await expect(page.getByTestId('ficha-badge')).toHaveCount(2);
		});

		test('un producto con descuentos por cantidad conserva su forma de cobrar', async ({ page }) => {
			const state = await open(page);
			await editButton(page, 'LIMPIAPIPAS PREMIUM').click();
			await expect(page.getByTestId('ficha-price-row').first()).toBeVisible();
			await expect(page.getByTestId('ficha-publish')).toBeDisabled();
			const before = await page.getByTestId('ficha-price-row').count();
			await price(page, 'unidad').or(page.locator('[data-testid="ficha-price-row"] .precio')).first().fill('9.90');
			await expect(page.getByTestId('ficha-status')).toHaveText('Cambios sin publicar');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			const save = state.saves[0] as unknown as Save;
			expect(save.basePrice).toBe(9.9);
			expect(save.priceTiers).toHaveLength(before - 1);
			expect(save.presentations ?? []).toEqual([]);
		});

		test('arriba se elige lo que se vende suelto y abajo se cuenta con esa palabra', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			await page.getByTestId('ficha-name').fill('Cinta');
			const base = page.getByTestId('ficha-price-row').first().getByLabel('Medida', { exact: true });
			await expect(base.locator('option')).toHaveText(['Unidad', 'Paquete', 'Rollo', 'Kilo', 'Metro', 'Plancha', 'Set', 'Otra medida…']);
			await price(page, 'unidad').fill('12');
			await page.getByRole('button', { name: 'Docena', exact: true }).click();
			const pack = page.getByTestId('ficha-price-row').nth(1);
			await expect(pack).toContainText('unidades');
			await base.selectOption('Rollo');
			await expect(pack).toContainText('rollos');
			await expect(page.getByText('Precio de cada rollo, según la cantidad')).toBeVisible();
			await base.selectOption({ label: 'Otra medida…' });
			await page.getByTestId('ficha-price-row').first().getByLabel('Medida', { exact: true }).fill('Medio cajón');
			await expect(pack).toContainText('unidades');
			await expect(page.getByTestId('ficha-base-note')).toContainText('agrega medio cajón abajo');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha-toast')).toContainText('Arriba va lo que cuesta una sola');
			await page.getByTestId('ficha-price-row').first().getByLabel('Medida', { exact: true }).fill('Bolsa');
			await expect(pack).toContainText('bolsas');
			await price(page, 'cada bolsa en docena').fill('10');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			expect(state.saves[0]).toMatchObject({ basePrice: 12, unitLabel: 'BOLSA', priceTiers: [{ minQuantity: 12, unitPrice: 10, label: 'DOCENA' }] });
		});

		test('agregar una variante: foto, nombre, cantidad, código y unidad, sin salir de la ficha', async ({ page }) => {
			const state = await open(page);
			await editButton(page, 'LIMPIAPIPAS PREMIUM').click();
			const total = Number(/\d+/.exec(await page.getByTestId('ficha-variants').locator('.titulo').innerText())![0]);
			await expect(page.getByTestId('ficha-color')).toHaveCount(12);
			await page.getByTestId('ficha-all-variants').click();
			await expect(page.getByTestId('ficha-color')).toHaveCount(total);
			await page.getByTestId('ficha-add-color').click();
			const panel = page.getByTestId('ficha-variant');
			await expect(panel).toContainText(`Variante ${total + 1} de ${total + 1}`);
			await expect(page.getByTestId('ficha-variant-name')).toBeFocused();
			await page.getByTestId('ficha-variant-done').click();
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('variant-problem')).toHaveText('Solo falta el nombre de esta variante');
			await page.getByTestId('ficha-variant-name').fill('Rojo coral');
			await expect(page.getByTestId('variant-problem')).toHaveCount(0);
			const chooser = page.waitForEvent('filechooser');
			await page.getByTestId('variant-photo').click();
			await (await chooser).setFiles(await photo('coral.jpg')(page));
			await expect(page.getByTestId('variant-photo').locator('img')).toBeVisible();
			await page.getByTestId('ficha-variant-stock').fill('0');
			await page.getByTestId('ficha-variant-sku').fill('lp-99');
			await expect(panel.getByText('Se vende por')).toHaveCount(0);
			await page.getByRole('button', { name: 'Mover antes' }).click();
			await expect(panel).toContainText(`Variante ${total} de ${total + 1}`);
			expect(await panel.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
			await page.screenshot({ path: test.info().outputPath('variante.png') });
			await page.keyboard.press('Escape');
			await expect(panel).toHaveCount(0);
			await expect(page.getByTestId('ficha')).toBeVisible();
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('variant-problem')).toContainText('márcalo como Agotado');
			await page.getByTestId('ficha-variant-stock').fill('7');
			await page.getByTestId('ficha-variant-done').click();
			await expect(page.getByRole('button', { name: 'Variante Rojo coral (quedan 7)' })).toBeVisible();
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			const variants = (state.saves[0] as unknown as { variants: Record<string, unknown>[] }).variants;
			expect(variants).toHaveLength(total + 1);
			expect(variants[total - 1]).toMatchObject({ name: 'ROJO CORAL', sku: 'LP-99', stock: 7, isActive: true, stockStatus: 'in_stock' });
			expect(variants[total - 1]).not.toHaveProperty('saleUnit');
			expect(JSON.stringify(variants[total - 1])).toContain(state.uploads[0]!.path);
		});

		test('varias fotos crean una variante por foto; se nombran seguidas y se pueden quitar y recuperar', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			await page.getByTestId('ficha-name').fill('Cinta nueva');
			await price(page, 'unidad').fill('6');
			const chooser = page.waitForEvent('filechooser');
			await page.getByTestId('ficha-add-photos').click();
			await (await chooser).setFiles(await Promise.all(['a.jpg', 'b.jpg', 'c.jpg'].map((name) => photo(name)(page))));
			await expect(page.getByTestId('ficha-variant')).toContainText('Variante 1 de 3');
			for (const name of ['Rojo', 'Azul']) {
				await page.getByTestId('ficha-variant-name').fill(name);
				await page.getByTestId('ficha-variant-next').click();
			}
			await page.getByTestId('ficha-variant-name').fill('Verde');
			await page.getByTestId('ficha-variant-done').click();
			await expect(page.getByTestId('ficha-color')).toHaveText(['Rojo', 'Azul', 'Verde']);
			await page.getByRole('button', { name: 'Variante Azul' }).click();
			await page.getByTestId('ficha-variant-remove').click();
			await expect(page.getByTestId('ficha-color')).toHaveCount(2);
			await page.getByTestId('ficha-undo').click();
			await expect(page.getByTestId('ficha-color')).toHaveText(['Rojo', 'Azul', 'Verde']);
			await page.getByRole('button', { name: 'Variante Azul' }).click();
			await page.getByRole('button', { name: 'Agotada' }).click();
			await page.getByTestId('ficha-variant-done').click();
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			const variants = (state.saves[0] as unknown as { variants: Record<string, unknown>[] }).variants;
			expect(variants.map((item) => [item.name, item.stockStatus])).toEqual([['ROJO', 'in_stock'], ['AZUL', 'out_of_stock'], ['VERDE', 'in_stock']]);
			expect(new Set(variants.map((item) => item.imageUrl)).size).toBe(3);
			expect(new Set(variants.map((item) => item.id)).size).toBe(3);
		});

		test('arrastrar una variante cambia el orden', async ({ page }) => {
			const state = await open(page);
			await editButton(page, 'CORONA 5CM PLATEADA').click();
			for (const name of ['Uno', 'Dos', 'Tres']) {
				await page.getByTestId('ficha-add-color').click();
				await page.getByTestId('ficha-variant-name').fill(name);
				await page.getByTestId('ficha-variant-done').click();
			}
			await page.getByRole('button', { name: 'Variante Tres' }).dragTo(page.getByRole('button', { name: 'Variante Uno' }));
			await expect(page.getByTestId('ficha-color')).toHaveText(['Tres', 'Uno', 'Dos']);
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			expect((state.saves[0] as unknown as Save).variants!.map((item) => item.name)).toEqual(['TRES', 'UNO', 'DOS']);
		});

		test('Agotado, duplicar y eliminar', async ({ page }) => {
			const state = await open(page);
			await editButton(page, 'LIMPIAPIPAS PREMIUM').click();
			await openMore(page);
			await page.getByTestId('ficha-duplicate').click();
			await expect(page.getByTestId('ficha-name')).toHaveValue(/\(copia\)$/i);
			await openMore(page);
			await page.getByTestId('ficha-delete').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			expect(state.deletes).toHaveLength(0);
			await page.getByTestId('notice').getByRole('button', { name: 'Deshacer' }).click();
			await expect(page.getByTestId('ficha-badge')).toHaveCount(1);
			await editButton(page, 'LIMPIAPIPAS PREMIUM').click();
			await openMore(page);
			await page.getByTestId('ficha-delete').click();
			await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Eliminar' }).click();
			await expect.poll(() => state.deletes).toHaveLength(1);
			await expect(page.getByTestId('ficha')).toHaveCount(0);
		});
	});
}

/** Tras recargar, la sesión puede seguir viva o pedir los datos otra vez. */
async function signInAgain(page: Page) {
	const ready = page.getByTestId('catalog-add');
	const login = page.getByTestId('login-email');
	await expect(ready.or(login)).toBeVisible();
	if (await login.isVisible()) await signIn(page);
	await expect(ready).toBeVisible();
}

test.describe('ficha viva: casos difíciles', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('si la base rechaza el guardado, nada se pierde; en un conflicto se ofrece ver lo último', async ({ page }) => {
		await open(page, { saveError: { code: '40001', message: 'stale' } });
		await editButton(page, 'CORONA 5CM PLATEADA').or(editButton(page, 'LIMPIAPIPAS PREMIUM')).first().click();
		const name = await page.getByTestId('ficha-name').inputValue();
		await page.getByTestId('ficha-name').fill('Otro nombre');
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha-error')).toContainText('No se publicó');
		await expect(page.getByTestId('ficha-name')).toHaveValue('Otro nombre');
		await page.getByTestId('ficha-reload').click();
		await expect(page.getByTestId('ficha-name')).toHaveValue(name);
		await expect(page.getByTestId('ficha-publish')).toBeDisabled();
	});

	test('sin respuesta al publicar: el reintento usa el mismo identificador y no vuelve a subir la foto', async ({ page }) => {
		const state = await open(page);
		const tried: string[] = [];
		await page.route('**/rest/v1/rpc/admin_save_catalog_family', async (route) => {
			if (route.request().method() === 'POST') tried.push((route.request().postDataJSON() as { payload: Save }).payload.id);
			// El panel insiste solo tres veces; sin señal en ninguna, lo dice y conserva todo.
			if (tried.length <= 3 && route.request().method() === 'POST') return route.abort('connectionreset');
			return route.fallback();
		});
		await page.getByTestId('catalog-add').click();
		await addPhoto(page);
		await page.getByTestId('ficha-name').fill('Cinta nueva');
		await price(page, 'unidad').fill('4');
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha-error')).toContainText('Lo que escribiste sigue aquí');
		const uploaded = state.uploads.length;
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		expect(tried).toEqual(Array(4).fill('cinta-nueva'));
		expect(state.uploads).toHaveLength(uploaded);
	});

	test('si un intento quedó sin respuesta y el siguiente da conflicto, no se borran las fotos que la tienda puede estar usando', async ({ page }) => {
		await open(page, { saveError: { code: '40001', message: 'stale' } });
		let tries = 0;
		const removed: string[] = [];
		await page.route('**/rest/v1/rpc/admin_save_catalog_family', async (route) => {
			if (route.request().method() === 'POST' && ++tries <= 3) return route.abort('connectionreset');
			return route.fallback();
		});
		await page.route('**/storage/v1/object/catalog', async (route) => {
			if (route.request().method() === 'DELETE') removed.push(route.request().postData() ?? '');
			return route.fallback();
		});
		await page.getByTestId('catalog-add').click();
		await addPhoto(page);
		await page.getByTestId('ficha-name').fill('Cinta nueva');
		await price(page, 'unidad').fill('4');
		for (const attempt of [1, 2]) {
			await page.getByTestId('ficha-publish').click();
			await expect.poll(() => tries).toBe(attempt + 2);
			await expect(page.getByTestId('ficha-error')).toBeVisible();
			await expect(page.getByTestId('ficha-publish')).toBeEnabled();
		}
		await page.getByTestId('ficha-close').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		await page.waitForTimeout(500);
		expect(removed).toEqual([]);
	});

	test('iPhone: aunque Safari no sabe crear WebP, un JPG y un PNG transparente se convierten solos a WebP', async ({ page }) => {
		// Como Safari: el canvas no sabe crear WebP y devuelve un PNG sin avisar.
		await page.addInitScript(() => {
			const native = HTMLCanvasElement.prototype.toBlob;
			HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
				return native.call(this, done, type === 'image/webp' ? 'image/png' : type, quality);
			};
		});
		const state = await open(page);
		await page.getByTestId('catalog-add').click();
		await page.getByTestId('ficha-input').setInputFiles(await photo('IMG_2034.JPG', 3024, 4032)(page));
		await expect(page.getByTestId('ficha-zoom')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByTestId('ficha-error')).toHaveCount(0);
		await page.getByTestId('ficha-name').fill('Cinta de seda');
		await price(page, 'unidad').fill('4');
		const chooser = page.waitForEvent('filechooser');
		await page.getByTestId('ficha-add-photos').click();
		const png = Buffer.from(await page.evaluate(() => Object.assign(document.createElement('canvas'), { width: 60, height: 60 }).toDataURL('image/png').split(',')[1]!), 'base64');
		await (await chooser).setFiles([{ name: 'transparente.png', mimeType: 'image/png', buffer: png }]);
		await page.getByTestId('ficha-variant-name').fill('Rojo');
		await page.getByTestId('ficha-variant-done').click();
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0, { timeout: 30_000 });
		expect(state.uploads.map((item) => [item.type, item.path.split('.').pop(), item.bytes.toString('latin1', 0, 4), item.bytes.toString('latin1', 8, 12)])).toEqual(Array(4).fill(['image/webp', 'webp', 'RIFF', 'WEBP']));
		// La foto sale igual: mismo tamaño que en los demás equipos, colores correctos y transparencia conservada.
		const look = (index: number) => page.evaluate(async (body) => {
			const image = await createImageBitmap(new Blob([Uint8Array.from(atob(body), (char) => char.charCodeAt(0))], { type: 'image/webp' }));
			const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
			context.drawImage(image, 0, 0);
			const at = (y: number) => [...context.getImageData(image.width / 2, Math.floor(image.height * y), 1, 1).data];
			return { size: [image.width, image.height], top: at(0.1), bottom: at(0.9) };
		}, state.uploads[index]!.bytes.toString('base64'));
		const cover = await look(0);
		expect(cover.size).toEqual([1500, 2000]);
		expect(cover.top.every((value) => value > 250)).toBe(true);
		for (const [channel, value] of [0xcc, 0x88, 0x55].entries()) expect(Math.abs(cover.bottom[channel]! - value)).toBeLessThan(6);
		expect((await look(2)).top[3]).toBe(0);
	});

	for (const lost of ['el navegador reenvía la foto', 'se corta la señal'] as const) {
		test(`mala señal al subir seis fotos (${lost}): el producto se publica igual`, async ({ page }) => {
			const state = await open(page);
			const sent = new Map<string, number>();
			const messages: string[] = [];
			await page.exposeFunction('seen', (text: string) => messages.push(text));
			// Como Supabase: la foto se guarda aunque su respuesta no llegue, y enviarla otra vez contesta «ya existe».
			await page.route('**/storage/v1/object/catalog/**', async (route) => {
				if (route.request().method() !== 'POST') return route.fallback();
				const path = new URL(route.request().url()).pathname;
				const times = (sent.get(path) ?? 0) + 1;
				sent.set(path, times);
				const unlucky = sent.size % 3 === 0;
				if (!unlucky) return route.fallback();
				if (lost === 'se corta la señal' && times === 1) return route.abort('connectionreset');
				return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }) });
			});
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			await page.getByTestId('ficha-name').fill('Cinta nueva');
			await price(page, 'unidad').fill('4');
			const chooser = page.waitForEvent('filechooser');
			await page.getByTestId('ficha-add-photos').click();
			await (await chooser).setFiles(await Promise.all(Array.from({ length: 5 }, (_, index) => photo(`v${index}.jpg`, 300 + index, 300)(page))));
			for (const name of ['Rojo', 'Azul', 'Verde', 'Negro', 'Rosa']) {
				await page.getByTestId('ficha-variant-name').fill(name);
				await page.getByTestId(name === 'Rosa' ? 'ficha-variant-done' : 'ficha-variant-next').click();
			}
			await page.evaluate(() => {
				const node = document.querySelector('[data-testid=ficha-status]')!;
				new MutationObserver(() => (window as unknown as { seen(text: string): void }).seen(node.textContent ?? '')).observe(node, { childList: true, characterData: true, subtree: true });
			});
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0, { timeout: 20_000 });
			expect(state.saves).toHaveLength(1);
			const saved = state.saves[0] as unknown as { imageUrl: string; variants: { name: string; imageUrl: string; thumbPath: string }[] };
			expect(saved.variants.map((item) => item.name)).toEqual(['ROJO', 'AZUL', 'VERDE', 'NEGRO', 'ROSA']);
			expect(new Set([saved.imageUrl, ...saved.variants.flatMap((item) => [item.imageUrl, item.thumbPath])]).size).toBe(11);
			expect(messages.join(' ')).toContain('Subiendo foto 6 de 6');
		});
	}

	test('si una foto no se puede subir, se dice cuál y nada se pierde', async ({ page }) => {
		const state = await open(page);
		await page.route('**/storage/v1/object/catalog/**', (route) => (route.request().method() === 'POST' ? route.abort('connectionreset') : route.fallback()));
		await page.getByTestId('catalog-add').click();
		await addPhoto(page);
		await page.getByTestId('ficha-name').fill('Cinta nueva');
		await price(page, 'unidad').fill('4');
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha-error')).toContainText('No se pudo subir la foto del producto: no hay conexión a internet', { timeout: 15_000 });
		await expect(page.getByTestId('ficha-name')).toHaveValue('Cinta nueva');
		expect(state.saves).toHaveLength(0);
	});

	test('a un producto que ya tiene descuentos se le agrega «Cajón» sin perder los demás, y se puede deshacer', async ({ page }) => {
		const state = await open(page);
		await editButton(page, 'LIMPIAPIPAS PREMIUM').click();
		const before = await page.getByTestId('ficha-price-row').count();
		await page.getByRole('button', { name: 'Cajón', exact: true }).click();
		await expect(page.getByLabel('Cuántas trae cajón')).toBeFocused();
		await expect(page.getByTestId('ficha-price-row')).toHaveCount(before + 1);
		await page.getByTestId('ficha-undo').click();
		await expect(page.getByTestId('ficha-price-row')).toHaveCount(before);
		await page.getByRole('button', { name: 'Cajón', exact: true }).click();
		await page.getByLabel('Cuántas trae cajón').fill('500');
		await price(page, 'cada paquete en cajón').fill('3');
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		const save = state.saves[0] as unknown as Save;
		expect(save.priceTiers).toHaveLength(before);
		expect(save.priceTiers.at(-1)).toEqual({ minQuantity: 500, unitPrice: 3, label: 'CAJÓN' });
	});

	test('«Edición completa» no está a la vista; destacar y precio a consultar se cambian en la ficha', async ({ page }) => {
		const state = await open(page);
		await editButton(page, 'CORONA 5CM PLATEADA').click();
		await openMore(page);
		await expect(page.getByText('Edición completa')).toHaveCount(0);
		const featured = await page.getByTestId('ficha-featured').isChecked();
		await page.getByTestId('ficha-featured').setChecked(!featured);
		await page.getByTestId('ficha-estimate').check();
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		expect(state.saves[0]).toMatchObject({ isFeatured: !featured, priceIsEstimate: true });
	});

	test('en un producto por paquetes se puede ocultar un precio y decir qué trae', async ({ page }) => {
		const state = await open(page);
		await editButton(page, 'ALAMBRE FLORAL').click();
		await page.getByRole('button', { name: 'Ocultar el precio de paquete' }).first().click();
		await expect(page.getByText('Oculto en la tienda.')).toHaveCount(1);
		await page.getByLabel('Qué trae paquete').nth(1).fill('tallos');
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		const packs = (state.saves[0] as unknown as { presentations: { key: string; label: string; contentUnit: string; isActive: boolean }[] }).presentations;
		expect(packs.map((pack) => [pack.label, pack.isActive])).toEqual([['1 kg', true], ['Paquete (25 varillas)', false], ['Paquete (50 tallos)', true], ['Paquete (100 varillas)', true]]);
	});

	test('«Edición completa» lleva lo escrito y la foto, y al guardar desaparece el borrador', async ({ page }) => {
		const state = await open(page);
		await page.evaluate(() => (location.hash = '#edicion-completa'));
		await page.waitForFunction(() => location.hash === '');
		await page.getByTestId('catalog-add').click();
		await addPhoto(page);
		await page.getByTestId('ficha-name').fill('Desde la ficha');
		await price(page, 'unidad').fill('6');
		await openMore(page);
		await page.getByTestId('ficha-full').click();
		await expect(page.getByTestId('product-name')).toHaveValue('Desde la ficha');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves[0]).toMatchObject({ basePrice: 6 });
		expect(JSON.stringify(state.saves[0])).toContain(state.uploads[0]!.path);
		await expect(page.getByTestId('ficha-badge')).toHaveCount(0);
	});

	test('abrir y cerrar «Edición completa» sin tocar nada no pregunta ni deja cambios', async ({ page }) => {
		await open(page);
		await openFullEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('product-editor')).toBeHidden();
		await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
		await expect(page.getByTestId('ficha-badge')).toHaveCount(0);
	});

	test('«Catálogo nuevo» crea el catálogo, lo abre y agrega ahí', async ({ page }) => {
		const state = await open(page);
		await page.getByTestId('new-catalog').click();
		await page.getByTestId('new-catalog-name').fill('Cajas');
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('admin-category-tabs').getByRole('button', { name: /Cajas/ })).toHaveAttribute('aria-pressed', 'true');
		expect(state.categoryWrites[0]!.body).toMatchObject({ slug: 'cajas' });
		await expect(page.getByTestId('catalog-add')).toContainText('Agregar a Cajas');
		await page.getByTestId('catalog-add').click();
		await openMore(page);
		await expect(page.getByTestId('ficha-category')).toHaveValue('cajas');
	});

	test('el botón atrás del teléfono cierra la ficha y conserva el borrador', async ({ page }) => {
		await open(page);
		await page.getByTestId('catalog-add').click();
		await page.getByTestId('ficha-name').fill('Con atrás');
		await page.goBack();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		await expect(editButton(page, 'Con atrás')).toBeVisible();
	});
});
