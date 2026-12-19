import { deflateSync } from 'node:zlib';
import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { accountAction, mockSupabase, signIn, webpSize } from './admin-mock';

/** Catálogo desde la barra inferior (es la pantalla inicial; espera a que carguen las tarjetas). */
async function toCatalog(page: Page) {
	await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
	await expect(page.locator('.grid article').first()).toBeVisible({ timeout: 20_000 });
}
/** Pestaña del editor: Datos / Precios / Variantes / Visible. */
const tab = (page: Page, name: 'Datos' | 'Precios' | 'Variantes' | 'Visible') => page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name }).click();

const viewports = [
	{ name: '390x844', width: 390, height: 844 },
	{ name: '768x1024', width: 768, height: 1024 },
	{ name: '1366x768', width: 1366, height: 768 }
];

/** PNG de un solo color (RGB, 8 bits) para probar la subida de fotos grandes. */
function solidPng(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
	const crcTable = Array.from({ length: 256 }, (_, n) => {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		return c >>> 0;
	});
	const crc = (buffer: Buffer) => {
		let c = 0xffffffff;
		for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
		return (c ^ 0xffffffff) >>> 0;
	};
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
		const length = Buffer.alloc(4);
		length.writeUInt32BE(data.length);
		const check = Buffer.alloc(4);
		check.writeUInt32BE(crc(body));
		return Buffer.concat([length, body, check]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 2;
	const row = Buffer.alloc(1 + width * 3);
	for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3);
	const raw = Buffer.concat(Array.from({ length: height }, () => row));
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(raw)),
		chunk('IEND', Buffer.alloc(0))
	]);
}

for (const viewport of viewports) {
	test.describe(`panel de administración · ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height } });

		test('inicio de sesión → MFA → catálogo → editar variante de Limpiapipas → guardar', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await expect(page.getByTestId('admin-nav')).toBeVisible();
			expect(state.logins).toEqual([{ email: 'admin@example.test', password: 'clave-de-prueba-123', gotrue_meta_security: {} }]);
			expect(state.verified).toEqual(['123456']);

			await toCatalog(page);
			await expect(page.getByTestId('admin-count')).toHaveText('33 materiales');
			await expect(page.locator('.grid article')).toHaveCount(33);
			await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
			const editor = page.getByTestId('product-editor');
			await expect(editor).toBeVisible();
			await tab(page, 'Variantes');
			await expect(editor.getByText('34 variantes')).toBeVisible();
			await expect(page.getByTestId('variant-tile')).toHaveCount(34);

			const name = page.getByTestId('variant-name').first();
			await expect(name).toHaveValue('VERDE MILITAR');
			await name.fill('verde militar oscuro');
			// El panel pone el nombre en mayúsculas al guardar (se comprueba abajo en lo enviado).
			await expect(name).toHaveValue('verde militar oscuro');
			await page.getByTestId('save-product').click();
			await expect(page.getByTestId('product-editor')).toBeHidden();
			await expect(page.getByTestId('notice')).toContainText('Producto actualizado.');

			expect(state.saves).toHaveLength(1);
			const payload = state.saves[0] as Record<string, unknown> & { variants: Record<string, unknown>[] };
			expect(payload).toMatchObject({
				id: 'limpiapipas-premium-8mm',
				name: 'LIMPIAPIPAS PREMIUM',
				category: 'materials',
				basePrice: 5,
				sku: 'XS',
				isNew: false,
				isFeatured: true,
				expectedUpdatedAt: '2026-12-16T13:23:38.304932+00:00'
			});
			expect(payload.variants).toHaveLength(34);
			expect(payload.variants[0]).toMatchObject({ id: 'verde-militar', name: 'VERDE MILITAR OSCURO', sku: 'XS-1', stockStatus: 'in_stock', isActive: true });
			expect(payload.variants[0]).not.toHaveProperty('imageUrl');
			expect(payload.priceTiers).toEqual([
				{ minQuantity: 12, unitPrice: 4.5, label: 'DESDE 12' },
				{ minQuantity: 100, unitPrice: 4.3, label: 'DESDE 100' },
				{ minQuantity: 200, unitPrice: 4, label: 'DESDE 200' }
			]);
		});

		test('editor de Limpiapipas: precios por cantidad, visibilidad y totales', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await toCatalog(page);
			await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
			const editor = page.getByTestId('product-editor');
			await expect(editor.locator('.top')).toContainText('LIMPIAPIPAS PREMIUM');
			await expect(page.getByTestId('product-name')).toHaveValue('LIMPIAPIPAS PREMIUM');
			await tab(page, 'Precios');
			await expect(page.getByTestId('product-base-price')).toHaveValue('5.00');
			await expect(page.getByTestId('tier-row')).toHaveCount(3);
			// El diseño aprobado ya no muestra el total «Docena · Total S/ …» ni los atajos Docena/Ciento:
			// la cantidad y el precio de cada escala se editan directamente.
			expect(await page.getByTestId('tier-quantity').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['12', '100', '200']);
			expect(await page.getByTestId('tier-price').evaluateAll((els) => els.map((e) => Number((e as HTMLInputElement).value)))).toEqual([4.5, 4.3, 4]);
			await editor.getByRole('button', { name: 'Agregar cantidad' }).click();
			await expect(page.getByTestId('tier-row')).toHaveCount(4);
			await page.getByTestId('tier-price').last().fill('3,5');
			await expect(page.getByTestId('tier-price').last()).toHaveValue('3,5');
			await page.getByRole('button', { name: 'Quitar cantidad' }).last().click();
			await expect(page.getByTestId('tier-row')).toHaveCount(3);
			await expect(page.getByTestId('product-estimate')).toHaveAttribute('aria-pressed', 'false');
			await tab(page, 'Visible');
			await expect(page.getByTestId('product-visible')).toHaveAttribute('aria-pressed', 'true');
			await expect(page.getByTestId('product-featured')).toHaveAttribute('aria-pressed', 'true');
			// En el diseño aprobado la disponibilidad general siempre se ve (se deriva de las variantes).
			await expect(page.getByTestId('product-status')).toBeVisible();
		});

		test('producto sin variantes: disponibilidad propia y «Agregar variante»', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await toCatalog(page);
			await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
			const editor = page.getByTestId('product-editor');
			await tab(page, 'Variantes');
			await expect(editor.getByText('0 variantes')).toBeVisible();
			await expect(page.getByTestId('variant-tile')).toHaveCount(0);
			await tab(page, 'Visible');
			await expect(page.getByTestId('product-status')).toBeVisible();
			await tab(page, 'Variantes');
			await editor.getByTestId('add-variant').click();
			await expect(editor.getByText('1 variante', { exact: true })).toBeVisible();
			await expect(page.getByTestId('variant-tile')).toHaveCount(1);
			// Una variante sin nombre no se guarda.
			await page.getByTestId('save-product').click();
			await expect(page.getByTestId('save-hint')).toHaveText('Indica el color o modelo.');
			expect(state.saves).toHaveLength(0);
			await page.getByTestId('variant-name').fill('Rojo');
			await page.getByTestId('variant-sku').fill('cr-1');
			await page.getByTestId('save-product').click();
			await expect(page.getByTestId('product-editor')).toBeHidden();
			const payload = state.saves[0] as { id: string; variants: Record<string, unknown>[] };
			expect(payload.id).toBe('corona-perlada-plateada');
			expect(payload.variants).toHaveLength(1);
			expect(payload.variants[0]).toMatchObject({ name: 'ROJO', sku: 'CR-1', isActive: true, stockStatus: 'in_stock' });
			expect(String(payload.variants[0].id)).toMatch(/^variante-\d+$/);
		});

		test('conflicto de revisión 40001: mensaje y recarga', async ({ page }) => {
			await mockSupabase(page, { saveError: { code: '40001', message: 'Otro administrador modificó este producto. Recarga antes de guardar.' } });
			await signIn(page);
			await toCatalog(page);
			await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
			await page.getByTestId('product-name').fill('limpiapipas nuevo');
			await page.getByTestId('save-product').click();
			await expect(page.getByTestId('editor-error')).toContainText('Otro administrador modificó este producto. Recarga antes de guardar.');
			await expect(page.getByTestId('product-editor')).toBeVisible();
			await page.getByTestId('editor-reload').click();
			await expect(page.getByTestId('product-name')).toHaveValue('LIMPIAPIPAS PREMIUM');
			await expect(page.getByTestId('editor-error')).toHaveCount(0);
		});

		test('eliminar producto pide confirmación', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await toCatalog(page);
			await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
			await tab(page, 'Visible');
			await page.getByTestId('product-delete').click();
			const dialog = page.getByTestId('confirm-dialog');
			await expect(dialog).toContainText('CORONA 5CM PLATEADA se quitará del catálogo junto con sus variantes.');
			await dialog.getByRole('button', { name: 'Cancelar' }).click();
			expect(state.deletes).toEqual([]);
			await page.getByTestId('product-delete').click();
			await page.getByTestId('confirm-dialog').locator('.solid').click();
			await expect(page.getByTestId('product-editor')).toBeHidden();
			await expect(page.getByTestId('notice')).toContainText('Producto eliminado.');
			expect(state.deletes).toEqual(['corona-perlada-plateada']);
		});
	});
}

test.describe('acceso y seguridad', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('contraseña incorrecta y validaciones del formulario', async ({ page }) => {
		const state = await mockSupabase(page);
		await page.goto('/admin');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByText('Ingresa un correo válido.')).toBeVisible();
		await expect(page.getByText('Ingresa tu contraseña.')).toBeVisible();
		await page.getByTestId('login-email').fill('admin@example.test');
		await page.getByTestId('login-password').fill('mala');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.');
		expect(state.logins).toHaveLength(1);
	});

	test('cuenta sin permiso de administración', async ({ page }) => {
		const state = await mockSupabase(page, { admin: false });
		await signIn(page, null);
		const card = page.getByTestId('admin-denied');
		await expect(card).toContainText('Esta cuenta no tiene acceso al panel');
		await expect(card).toContainText('admin@example.test');
		await card.getByRole('button', { name: 'Usar otra cuenta' }).click();
		await expect(page.getByTestId('login-email')).toBeVisible();
		expect(state.signOuts).toBe(1);
	});

	test('código TOTP incorrecto y luego correcto', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page, '000000');
		await expect(page.getByRole('alert')).toHaveText('Código incorrecto o vencido. Escribe el que muestra tu app ahora.');
		await page.getByTestId('totp-code').fill('12');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByText('Ingresa los 6 dígitos de tu app autenticadora.')).toBeVisible();
		await page.getByTestId('totp-code').fill('123456');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByTestId('admin-nav')).toBeVisible();
	});

	test('sin factor TOTP se ofrece inscribirlo con QR y clave secreta', async ({ page }) => {
		const state = await mockSupabase(page, { hasFactor: false });
		await signIn(page, null);
		await expect(page.getByText('Configurar verificación en dos pasos')).toBeVisible();
		await expect(page.getByTestId('totp-qr')).toBeVisible();
		await expect(page.getByTestId('totp-secret')).toHaveText('JBSW Y3DP EHPK 3PXP');
		expect(state.enrolled).toBe(1);
		await page.getByTestId('totp-code').fill('123456');
		await page.getByRole('button', { name: 'Activar y entrar' }).click();
		await expect(page.getByTestId('admin-nav')).toBeVisible();
	});

	test('reordenar con el dedo: mantener presionado y arrastrar la tarjeta', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await toCatalog(page);
		const source = page.locator('.grid [data-slug="limpiapipas-premium-8mm"] .photo');
		const target = page.locator('.grid [data-slug="cinta-satinada-100m"] .photo');
		const a = (await source.boundingBox())!;
		const b = (await target.boundingBox())!;
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
		await page.mouse.down();
		await page.waitForTimeout(450);
		await page.mouse.move(b.x + b.width * 0.8, b.y + b.height / 2, { steps: 12 });
		await page.mouse.up();
		await expect.poll(() => state.reorders.length).toBe(1);
		expect(state.reorders[0].slice(0, 2)).toEqual(['cinta-satinada-100m', 'limpiapipas-premium-8mm']);
	});

	test('cerrar sesión desde el menú de la cuenta', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await accountAction(page, 'Cerrar sesión');
		await expect(page.getByTestId('login-email')).toBeVisible();
		expect(state.signOuts).toBe(1);
	});
});

test.describe('editor: cambios, imágenes y orden', () => {
	test.use({ viewport: { width: 1366, height: 768 } });

	test('avisa al cerrar con cambios sin guardar', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await toCatalog(page);
		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		const editor = page.getByTestId('product-editor');
		await editor.getByRole('button', { name: 'Cerrar' }).click();
		await expect(editor).toBeHidden();
		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		await page.getByTestId('product-sku').fill('xs2');
		await editor.getByRole('button', { name: 'Cerrar' }).click();
		const dialog = page.getByTestId('confirm-dialog');
		await expect(dialog).toContainText('¿Descartar los cambios?');
		await dialog.getByRole('button', { name: 'Seguir editando' }).click();
		await expect(page.getByTestId('product-sku')).toHaveValue('xs2');
		await editor.getByRole('button', { name: 'Cerrar' }).click();
		await page.getByTestId('confirm-dialog').locator('.solid').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves).toEqual([]);
	});

	test('quitar y ocultar variantes; el orden se cambia arrastrando la foto', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await toCatalog(page);
		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		await tab(page, 'Variantes');
		const first = page.getByTestId('variant-tile').first();
		await first.getByTestId('variant-visible').click();
		await expect(first.getByRole('button', { name: /^Mostrar variante/ })).toBeVisible();
		await page.getByTestId('variant-tile').nth(1).getByTestId('variant-remove').click();
		const dialog = page.getByTestId('confirm-dialog');
		await expect(dialog).toContainText('«VERDE PASTO» se quitará cuando guardes.');
		await dialog.locator('.solid').click();
		await expect(page.getByTestId('variant-tile')).toHaveCount(33);
		await page.getByTestId('variant-tile').nth(1).locator('[draggable="true"]').dragTo(page.getByTestId('variant-tile').nth(0));
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		const variants = (state.saves[0] as { variants: { id: string; isActive: boolean }[] }).variants;
		expect(variants).toHaveLength(33);
		expect(variants.find((variant) => variant.id === 'verde-pasto')).toBeUndefined();
		expect(variants.find((variant) => variant.id === 'verde-militar')?.isActive).toBe(false);
		expect(variants[1].id).toBe('verde-militar');
	});

	test('subir foto: WebP 2000 px y miniatura de 480 px bajo products/<slug>/', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await toCatalog(page);
		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		await page.getByTestId('image-input').setInputFiles({ name: 'Mi Foto.png', mimeType: 'image/png', buffer: solidPng(3000, 2000, [200, 80, 120]) });
		await expect(page.getByTestId('save-hint')).toHaveText('Cambios sin guardar');
		await expect.poll(() => state.uploads.length).toBe(2);
		const [detail, thumb] = state.uploads;
		expect(detail.path).toMatch(/^products\/corona-perlada-plateada\/\d+-mi-foto\.webp$/);
		expect(thumb.path).toMatch(/^products\/corona-perlada-plateada\/thumbnails\/\d+-mi-foto\.webp$/);
		expect(detail.type).toContain('image/webp');
		expect(webpSize(detail.bytes)).toEqual({ width: 2000, height: 1333 });
		expect(webpSize(thumb.bytes)).toEqual({ width: 480, height: 320 });
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves[0]).toMatchObject({ imageUrl: detail.path, coverDetailPath: detail.path, coverThumbPath: thumb.path });
	});

	test('rechaza fotos de más de 30 MB y archivos no permitidos', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await toCatalog(page);
		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		await page.getByTestId('image-input').setInputFiles({ name: 'grande.png', mimeType: 'image/png', buffer: Buffer.alloc(30 * 1024 * 1024 + 1) });
		await expect(page.getByTestId('editor-error')).toContainText('No se pudo subir la imagen: La imagen no puede superar 30 MB.');
		await page.getByTestId('image-input').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('<svg onload=alert(1)></svg>') });
		await expect(page.getByTestId('editor-error')).toContainText('Archivo rechazado por seguridad');
		expect(state.uploads).toEqual([]);
	});

	test('reordenar con flechas guarda el orden completo', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await toCatalog(page);
		await page.getByTestId('module-header').getByRole('button', { name: 'Reordenar' }).click();
		const dialog = page.getByTestId('admin-reorder-dialog');
		await expect(dialog).toBeVisible();
		await dialog.getByRole('button', { name: 'Bajar LIMPIAPIPAS PREMIUM' }).click();
		await dialog.getByRole('button', { name: 'Guardar orden' }).click();
		await expect.poll(() => state.reorders.length).toBe(1);
		const slugs = state.reorders[0];
		expect(slugs).toHaveLength(49);
		expect(slugs.slice(0, 2)).toEqual(['cinta-satinada-100m', 'limpiapipas-premium-8mm']);
	});

	test('búsqueda y módulos del catálogo', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await toCatalog(page);
		const search = page.getByLabel('Buscar por nombre, color o código');
		await search.fill('verde militar');
		// El recuento de la cabecera es del módulo; el resultado son las tarjetas. La búsqueda nueva mira nombre, color,
		// código y variantes (ya no la descripción): quedan 2 (Limpiapipas y Floratape).
		await expect(page.locator('.grid article')).toHaveCount(2);
		await search.fill('zzzz');
		await expect(page.locator('.grid article')).toHaveCount(0);
		await expect(page.getByText(/No hay|Sin resultados|No encontramos/).first()).toBeVisible();
		await page.getByRole('button', { name: 'Borrar búsqueda' }).click();
		await page.locator('.category').getByRole('button', { name: 'Papel coreano' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Catálogo' })).toBeVisible();
		await expect(page.getByTestId('admin-count')).toHaveText('16 papeles');
	});
});

test.describe('aislamiento de la tienda', () => {
	test('la tienda no descarga código del panel ni supabase-js, y enlaza a /admin', async ({ page }) => {
		const scripts: string[] = [];
		page.on('response', async (response) => {
			if (response.url().includes('/_app/') && response.url().endsWith('.js')) scripts.push(await response.text());
		});
		await page.goto('/ayuda');
		await expect(page.getByTestId('admin-login')).toHaveAttribute('href', '/admin');
		await page.goto('/catalogo');
		await page.waitForLoadState('networkidle');
		expect(scripts.length).toBeGreaterThan(0);
		for (const script of scripts) {
			for (const marker of ['admin_save_catalog_family', 'signInWithPassword', 'GoTrueClient']) {
				expect(script.includes(marker), marker).toBe(false);
			}
		}
	});
});
