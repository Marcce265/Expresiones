import { expect, test } from './fixtures';
import { mockSupabase, navigateAdmin, openCover, signIn } from './admin-mock';

const slow = { timeout: 25_000 };

test.describe('paridad · tienda', () => {
	test.use({ viewport: { width: 1366, height: 768 } });

	test('el calendario deja elegir fechas hasta 365 días desde hoy (no 120)', async ({ page }) => {
		await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
		await page.getByTestId('add-to-cart').click();
		await page.waitForTimeout(300);
		await page.goto('/coordinar');
		await expect(page.getByTestId('delivery-calendar')).toBeVisible(slow);
		await page.getByTestId('delivery-shalom').click();
		// Avanza mes a mes hasta que el botón se deshabilita y toma la última fecha elegible.
		const next = page.getByRole('button', { name: 'Mes siguiente' });
		for (let i = 0; i < 14 && (await next.isEnabled()); i += 1) await next.click();
		const dates = await page.locator('[data-testid="delivery-calendar"] button[data-date]:not([disabled])').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-date')!));
		expect(dates.length).toBeGreaterThan(0);
		const last = dates.at(-1)!;
		const days = (Date.parse(`${last}T00:00:00Z`) - Date.now()) / 86_400_000;
		expect(days).toBeGreaterThan(300);
		expect(days).toBeLessThanOrEqual(366);
	});

	test('libro de reclamaciones: abre WhatsApp de verdad (sin simular window.open) y confirma la hoja', async ({ page }) => {
		await page.goto('/libro-de-reclamaciones');
		await page.getByRole('textbox', { name: /Nombres y Apellidos/ }).fill('Ana Quispe');
		await page.getByRole('textbox', { name: /DNI/ }).fill('12345678');
		await page.getByRole('textbox', { name: /Teléfono/ }).fill('987654321');
		await page.getByRole('textbox', { name: /Detalle del Reclamo/ }).fill('El pedido llegó incompleto.');
		const popupPromise = page.waitForEvent('popup');
		await page.getByRole('button', { name: 'Generar y enviar Hoja de Reclamación' }).click();
		expect((await popupPromise).url()).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
		await expect(page.getByTestId('notice')).toContainText('Hoja de reclamación LR-');
		await expect(page.getByText('No pudimos abrir WhatsApp')).toHaveCount(0);
	});

	test('al abrir «Datos» vuelve a leer la disponibilidad si pasaron más de 2 minutos', async ({ page }) => {
		// Reloj adelantable sin detener los temporizadores de la página.
		await page.addInitScript(() => {
			const w = window as unknown as { __skew: number };
			w.__skew = 0;
			const realNow = Date.now.bind(Date);
			Date.now = () => realNow() + w.__skew;
		});
		const requests: string[] = [];
		page.on('request', (request) => {
			if (request.method() === 'GET' && request.url().includes('/rest/v1/availability')) requests.push(request.url());
		});
		await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
		await page.getByTestId('add-to-cart').click();
		await page.waitForTimeout(300);
		await page.goto('/carrito');
		await page.getByTestId('continue-quote').waitFor(slow);
		await page.getByTestId('continue-quote').click();
		await expect(page.getByTestId('coordination')).toBeVisible(slow);
		expect(requests).toHaveLength(0); // La carga de hace unos segundos sigue vigente.
		await page.goBack();
		await page.getByTestId('continue-quote').waitFor(slow);
		await page.evaluate(() => ((window as unknown as { __skew: number }).__skew = 3 * 60_000));
		await page.getByTestId('continue-quote').click();
		await expect(page.getByTestId('coordination')).toBeVisible(slow);
		await expect.poll(() => requests.length).toBe(1);
		expect(requests[0]).toContain('id=eq.public');
	});
});

test.describe('paridad · admin', () => {
	test.use({ viewport: { width: 1366, height: 768 }, timezoneId: 'America/Lima' });

	test('«Cambiar portada» avisa si no se pudo leer site_settings', async ({ page }) => {
		await mockSupabase(page, { settingsReadError: true });
		await signIn(page);
		await openCover(page);
		// Diseño aprobado: la portada es una pantalla; si no se lee site_settings muestra un bloque de error con Reintentar.
		await expect(page.getByTestId('ops-error')).toContainText('No se pudo cargar la configuración');
		await expect(page.getByTestId('cover-preview')).toHaveCount(0);
	});

	test('error al leer los días de entrega: mensaje propio', async ({ page }) => {
		await mockSupabase(page, { availabilityReadError: true });
		await signIn(page);
		await navigateAdmin(page, 'Entregas');
		await expect(page.getByTestId('ops-error')).toContainText('No se pudieron cargar los días de entrega');
	});

	test('eliminar un producto lo oculta al instante de la grilla', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Visible' }).click();
		await page.getByTestId('product-delete').click();
		await page.getByTestId('confirm-dialog').locator('.solid').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		await expect(page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' })).toHaveCount(0);
		expect(state.deletes).toEqual(['corona-perlada-plateada']);
	});

	test('tocar la foto de una variante abre el selector; arrastrarla no', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
		const tiles = page.getByTestId('variant-tile');
		const chooser = page.waitForEvent('filechooser');
		await tiles.first().locator('.thumb').click();
		const picked = await chooser;
		expect(picked.isMultiple()).toBe(false);
		// Arrastrar para reordenar no abre el selector.
		let opened = false;
		page.on('filechooser', () => (opened = true));
		await tiles.nth(1).locator('.thumb').dragTo(tiles.nth(0));
		await page.waitForTimeout(300);
		expect(opened).toBe(false);
	});

	test('los selectores de foto aceptan HEIC/HEIF', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		await expect(page.getByTestId('image-input')).toHaveAttribute('accept', /\.heic,\.heif/);
	});

	test('un HEIC dañado carga el decodificador WASM y dice «No se pudo leer la imagen seleccionada.»', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		const header = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(200)]);
		await page.getByTestId('image-input').setInputFiles({ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: header });
		await expect(page.getByTestId('editor-error')).toContainText('No se pudo subir la imagen: No se pudo leer la imagen seleccionada.', { timeout: 30_000 });
		expect(state.uploads).toEqual([]);
	});

	test('contenido: los campos largos crecen de 3 a 6 líneas y luego desplazan', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Contenido de la web');
		const area = page.getByTestId('text-home.subtitle');
		const height = async () => (await area.boundingBox())!.height;
		await area.fill('una línea');
		const base = await height();
		await area.fill(Array.from({ length: 5 }, (_, i) => `línea ${i + 1}`).join('\n'));
		const five = await height();
		await area.fill(Array.from({ length: 12 }, (_, i) => `línea ${i + 1}`).join('\n'));
		const twelve = await height();
		expect(five).toBeGreaterThan(base);
		expect(twelve).toBeGreaterThan(five);
		// Tope: con más líneas ya no crece, se desplaza por dentro.
		await area.fill(Array.from({ length: 24 }, (_, i) => `línea ${i + 1}`).join('\n'));
		expect(Math.abs((await height()) - twelve)).toBeLessThan(3);
		expect(await area.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
	});
});
