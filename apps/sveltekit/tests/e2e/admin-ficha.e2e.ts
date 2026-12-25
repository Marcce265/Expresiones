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
const mover = (page: Page) => page.getByTestId('photo-mover');
/** Arrastra desde el centro de la foto (o de una esquina del marco) con el ratón. */
async function dragPhoto(page: Page, dx: number, dy: number, corner?: string) {
	const target = corner ? mover(page).locator(`[data-corner=${corner}]`) : mover(page);
	const box = (await target.boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 });
	await page.mouse.move(x + dx, y + dy, { steps: 3 });
	await page.mouse.up();
}
const zoomOf = async (page: Page) => Number(await mover(page).getAttribute('data-zoom'));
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
	await expect(mover(page)).toBeVisible();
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

		test('la foto se toca y se mueve sin acercarla; deshacer vuelve atrás y se sube lo que se ve', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			await expect(page.locator('.ed input[type=range]')).toHaveCount(0);
			await page.getByTestId('photo-move').click();
			await expect(page.getByTestId('photo-done')).toBeVisible();
			await page.screenshot({ path: test.info().outputPath('mover.png') });
			// Hacia abajo: se ve la franja blanca de arriba. Sin acercar.
			await dragPhoto(page, 0, 300);
			await expect(mover(page)).toHaveAttribute('data-y', '0');
			await expect(mover(page)).toHaveAttribute('data-zoom', '1');
			await page.getByTestId('ficha-undo').click();
			await expect(mover(page)).toHaveAttribute('data-y', '50');
			await expect(page.getByTestId('photo-done')).toBeVisible();
			await dragPhoto(page, 0, 300);
			await page.getByTestId('photo-done').click();
			await expect(page.getByTestId('photo-done')).toHaveCount(0);
			await page.getByTestId('ficha-name').fill('Movida');
			await price(page, 'unidad').fill('2');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			for (const upload of state.uploads) expect(webpSize(upload.bytes)).toMatchObject({ width: webpSize(upload.bytes).height });
			// 600×900 con el recorte arriba: la franja blanca (225 px) ocupa el 37 % del cuadrado.
			const rows = await page.evaluate(async (body) => {
				const image = await createImageBitmap(new Blob([Uint8Array.from(atob(body), (char) => char.charCodeAt(0))], { type: 'image/webp' }));
				const paint = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
				paint.drawImage(image, 0, 0);
				return [0.33, 0.42].map((y) => paint.getImageData(image.width / 2, Math.round(image.height * y), 1, 1).data[2]!);
			}, state.uploads[0]!.bytes.toString('base64'));
			expect(rows[0]).toBeGreaterThan(240);
			expect(rows[1]).toBeLessThan(120);
		});

		test('se acerca sobre la misma foto: rueda, esquinas y teclado', async ({ page }) => {
			await open(page);
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			await page.getByTestId('photo-move').click();
			await dragPhoto(page, 40, 40, 'se');
			const corner = await zoomOf(page);
			expect(corner).toBeGreaterThan(1.1);
			await dragPhoto(page, -60, -60, 'se');
			expect(await zoomOf(page)).toBeLessThan(corner);
			await mover(page).hover();
			const before = await zoomOf(page);
			await page.mouse.wheel(0, -300);
			await expect.poll(() => zoomOf(page)).toBeGreaterThan(before + 0.2);
			await page.keyboard.press('Enter');
			await expect(page.getByTestId('photo-done')).toHaveCount(0);
			// Tocar otra cosa también termina, y Escape sale del modo sin cerrar la ficha.
			await page.getByTestId('photo-move').click();
			await page.getByTestId('ficha-name').click();
			await expect(page.getByTestId('photo-done')).toHaveCount(0);
			await page.getByTestId('photo-move').click();
			await page.keyboard.press('Escape');
			await expect(page.getByTestId('photo-done')).toHaveCount(0);
			await expect(page.getByTestId('ficha')).toBeVisible();
		});

		test('una foto ya publicada se toca sin que cuente como cambio, y se mueve; una cuadrada se acerca sola', async ({ page }) => {
			const state = await open(page);
			const square = await photo('publicada.jpg', 700, 700)(page);
			await page.route('**/storage/v1/object/public/**', (route) => route.fulfill({ contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: square.buffer }));
			await editButton(page, 'LIMPIAPIPAS PREMIUM').click();
			await page.getByTestId('photo-move').click();
			await expect(page.getByTestId('photo-done')).toBeVisible();
			await page.getByTestId('photo-done').click();
			await expect(page.getByTestId('ficha-publish')).toBeDisabled();
			await page.getByTestId('photo-move').click();
			await expect(page.getByTestId('photo-done')).toBeVisible();
			await dragPhoto(page, 30, 0);
			const zoom = await zoomOf(page);
			expect(zoom).toBeGreaterThan(1.1);
			expect(zoom).toBeLessThan(1.4);
			await page.getByTestId('photo-done').click();
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			expect(state.uploads).toHaveLength(2);
		});

		test('la foto de una variante se mueve igual y se ve movida en la lista', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('catalog-add').click();
			await addPhoto(page);
			await page.getByTestId('ficha-name').fill('Con variante');
			await price(page, 'unidad').fill('3');
			const chooser = page.waitForEvent('filechooser');
			await page.getByTestId('ficha-add-photos').click();
			await (await chooser).setFiles([await photo('v.jpg')(page)]);
			const panel = page.getByTestId('ficha-variant');
			await page.getByTestId('ficha-variant-name').fill('Rojo');
			await page.getByTestId('variant-photo').click();
			const stage = panel.getByTestId('photo-mover');
			await expect(stage).toBeVisible();
			await page.screenshot({ path: test.info().outputPath('mover-variante.png') });
			const box = (await stage.boundingBox())!;
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			await page.mouse.down();
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 200, { steps: 5 });
			await page.mouse.up();
			await expect(stage).toHaveAttribute('data-y', '0');
			await page.keyboard.press('Escape');
			await expect(panel).toBeVisible();
			await expect(page.getByTestId('variant-photo').locator('img')).toHaveAttribute('style', /50% 0%/);
			await page.getByTestId('ficha-variant-done').click();
			await expect(page.getByTestId('ficha-color').locator('img')).toHaveAttribute('style', /50% 0%/);
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			for (const upload of state.uploads.filter((item) => item.path.includes('/variants/'))) expect(webpSize(upload.bytes)).toMatchObject({ width: webpSize(upload.bytes).height });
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

		test('el paquete dice cuántas trae y un producto publicado sin ese dato lo pide', async ({ page }) => {
			const state = await open(page);
			await editButton(page, 'GANCHOS PARA FOTO').click();
			const first = page.getByTestId('ficha-price-row').first();
			await expect(first).toContainText('Trae');
			await page.getByRole('button', { name: 'Docena', exact: true }).click();
			await price(page, 'cada paquete en docena').fill('11');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha-toast')).toHaveText('Solo falta cuántas unidades trae cada paquete');
			await page.getByLabel('Cuántas trae paquete').fill('100');
			await expect(first).toContainText('Sale a S/ 0.12 cada una');
			// El paquete trae unidades; la docena son paquetes.
			await expect(first.locator('.trae')).toHaveText(/^Trae\s*unidades/);
			await expect(page.getByTestId('ficha-price-row').nth(1).locator('.trae')).toHaveText(/^Son\s*paquetes/);
			await page.getByLabel('Cuántas trae paquete').scrollIntoViewIfNeeded();
			await page.screenshot({ path: test.info().outputPath('ficha-trae.png') });
			expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			expect(state.saves[0]).toMatchObject({ basePrice: 12, unitLabel: 'PAQUETE', attributes: { contenido: '100 UNIDADES' }, priceTiers: [{ minQuantity: 12, unitPrice: 11, label: 'DOCENA' }] });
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
			await expect(page.getByTestId('ficha-price-row').first()).toContainText('Trae 1 unidad');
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
			// Una bolsa trae varias: hay que decir cuántas.
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha-toast')).toHaveText('Solo falta cuántas unidades trae cada bolsa');
			await expect(page.getByLabel('Cuántas trae bolsa')).toBeFocused();
			await page.getByLabel('Cuántas trae bolsa').fill('50');
			await page.getByTestId('ficha-publish').click();
			await expect(page.getByTestId('ficha')).toHaveCount(0);
			expect(state.saves[0]).toMatchObject({ basePrice: 12, unitLabel: 'BOLSA', attributes: { contenido: '50 UNIDADES' }, priceTiers: [{ minQuantity: 12, unitPrice: 10, label: 'DOCENA' }] });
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

	test('con los dedos: uno mueve la foto sin bajar la página, dos la acercan', async ({ browser, page: _unused }, info) => {
		const context = await browser.newContext({ baseURL: info.project.use.baseURL, storageState: info.project.use.storageState, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		await open(page);
		await page.getByTestId('catalog-add').click();
		await addPhoto(page);
		const client = await context.newCDPSession(page);
		const box = (await mover(page).boundingBox())!;
		const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
		const touch = (type: string, points: [number, number][]) => client.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) });
		const swipe = async (from: [number, number][], to: [number, number][]) => {
			await touch('touchStart', from);
			for (let index = 1; index <= 8; index++) await touch('touchMove', from.map(([fx, fy], id) => [fx + ((to[id]![0] - fx) * index) / 8, fy + ((to[id]![1] - fy) * index) / 8]));
			await touch('touchEnd', []);
		};
		const scrolled = () => page.locator('.cuerpo').evaluate((node) => node.scrollTop);
		// Sin tocarla antes, el dedo sobre la foto baja la página, como siempre.
		await swipe([[x, y]], [[x, y - 120]]);
		await expect.poll(scrolled).toBeGreaterThan(20);
		await expect(mover(page)).toHaveAttribute('data-y', '50');
		// El deslizamiento sigue por inercia un momento: se espera a que pare antes de volver arriba.
		await page.locator('.cuerpo').evaluate(async (node) => {
			for (let last = -1, still = 0; still < 12; last = node.scrollTop) {
				await new Promise(requestAnimationFrame);
				still = node.scrollTop === last ? still + 1 : 0;
			}
			node.scrollTop = 0;
		});
		await page.getByTestId('photo-move').tap();
		await expect(page.getByTestId('photo-done')).toBeVisible();
		await swipe([[x, y]], [[x, y - 200]]);
		await expect(mover(page)).toHaveAttribute('data-y', '100');
		await expect(mover(page)).toHaveAttribute('data-zoom', '1');
		expect(await scrolled()).toBe(0);
		await swipe([[x - 40, y], [x + 40, y]], [[x - 80, y], [x + 80, y]]);
		await expect.poll(() => zoomOf(page)).toBeCloseTo(2, 1);
		expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
		await page.screenshot({ path: info.outputPath('mover-dedos.png') });
		await context.close();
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
		await expect(mover(page)).toBeVisible({ timeout: 20_000 });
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

	test('«Edición completa», «Destacar» y «Precio a consultar» no están; al guardar no se pierde lo que tenía el producto', async ({ page }) => {
		const state = await open(page);
		await editButton(page, 'LIMPIAPIPAS PREMIUM').click();
		await openMore(page);
		await expect(page.getByTestId('ficha-visible')).toBeVisible();
		for (const gone of ['Edición completa', /destacar/i, /a consultar/i]) await expect(page.getByTestId('ficha').getByText(gone)).toHaveCount(0);
		await page.getByTestId('ficha-description').fill('Otra descripción');
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		expect(state.saves[0]).toMatchObject({ isFeatured: true, priceIsEstimate: false });
	});

	test('en un producto por paquetes se puede ocultar un precio y cambiar cuántas trae', async ({ page }) => {
		const state = await open(page);
		await editButton(page, 'ALAMBRE FLORAL').click();
		await page.getByRole('button', { name: 'Ocultar el precio de paquete' }).first().click();
		await expect(page.getByText('Oculto en la tienda.')).toHaveCount(1);
		await page.getByLabel('Cuántas trae paquete').nth(1).fill('60');
		await page.getByTestId('ficha-publish').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		const packs = (state.saves[0] as unknown as { presentations: { key: string; label: string; contentUnit: string; isActive: boolean }[] }).presentations;
		expect(packs.map((pack) => [pack.label, pack.isActive])).toEqual([['1 kg', true], ['Paquete (25 varillas)', false], ['Paquete (60 varillas)', true], ['Paquete (100 varillas)', true]]);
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
