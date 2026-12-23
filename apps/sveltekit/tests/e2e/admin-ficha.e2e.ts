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
			if (tried.length === 1 && route.request().method() === 'POST') return route.abort('connectionreset');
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
		expect(tried).toEqual(['cinta-nueva', 'cinta-nueva']);
		expect(state.uploads).toHaveLength(uploaded);
	});

	test('si un intento quedó sin respuesta y el siguiente da conflicto, no se borran las fotos que la tienda puede estar usando', async ({ page }) => {
		await open(page, { saveError: { code: '40001', message: 'stale' } });
		let tries = 0;
		const removed: string[] = [];
		await page.route('**/rest/v1/rpc/admin_save_catalog_family', async (route) => {
			if (route.request().method() === 'POST' && ++tries === 1) return route.abort('connectionreset');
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
			await expect.poll(() => tries).toBe(attempt);
			await expect(page.getByTestId('ficha-error')).toBeVisible();
			await expect(page.getByTestId('ficha-publish')).toBeEnabled();
		}
		await page.getByTestId('ficha-close').click();
		await expect(page.getByTestId('ficha')).toHaveCount(0);
		await page.waitForTimeout(500);
		expect(removed).toEqual([]);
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

	test('«Edición completa» lleva lo escrito y la foto, y al guardar desaparece el borrador', async ({ page }) => {
		const state = await open(page);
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
