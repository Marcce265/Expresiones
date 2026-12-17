import { deflateSync } from 'node:zlib';
import { expect, test } from './fixtures';
import { mockSupabase, signIn, webpSize } from './admin-mock';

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
			await expect(page.getByTestId('admin-shell')).toBeVisible();
			expect(state.logins).toEqual([{ email: 'admin@example.test', password: 'clave-de-prueba-123', gotrue_meta_security: {} }]);
			expect(state.verified).toEqual(['123456']);

			await page.getByRole('button', { name: 'Catálogo', exact: true }).last().click();
			await expect(page.getByTestId('admin-count')).toHaveText('33 materiales');
			await expect(page.getByTestId('admin-product-card')).toHaveCount(33);
			await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
			const editor = page.getByTestId('product-editor');
			await expect(editor).toBeVisible();
			await expect(editor.getByText('Variantes (34)')).toBeVisible();
			await expect(page.getByTestId('variant-tile')).toHaveCount(34);

			const name = page.getByTestId('variant-name').first();
			await expect(name).toHaveValue('VERDE MILITAR');
			await name.fill('verde militar oscuro');
			await expect(name).toHaveValue('VERDE MILITAR OSCURO');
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
			await page.getByRole('button', { name: 'Catálogo', exact: true }).last().click();
			await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
			const editor = page.getByTestId('product-editor');
			await expect(editor.getByText('EDITAR EN EL CATÁLOGO')).toBeVisible();
			await expect(page.getByTestId('product-name')).toHaveValue('LIMPIAPIPAS PREMIUM');
			await expect(page.getByTestId('product-base-price')).toHaveValue('5.00');
			await expect(page.getByTestId('tier-row')).toHaveCount(3);
			const hints = viewport.width >= 600 ? 'tier-hint' : 'tier-hint-narrow';
			await expect(page.getByTestId(hints).first()).toHaveText('Docena · Total S/ 54.00 (12 × S/ 4.50)');
			await expect(page.getByTestId(hints).nth(1)).toHaveText('Ciento · Total S/ 430.00 (100 × S/ 4.30)');
			await expect(page.getByTestId(hints).nth(2)).toHaveText('200 unidades · Total S/ 800.00 (200 × S/ 4.00)');
			await expect(editor.getByRole('button', { name: 'Docena' })).toBeDisabled();
			await expect(editor.getByRole('button', { name: 'Ciento' })).toBeDisabled();
			await editor.getByRole('button', { name: 'Otra cantidad' }).click();
			await expect(page.getByTestId('tier-row')).toHaveCount(4);
			await page.getByTestId('tier-price').last().fill('3,5');
			await expect(page.getByTestId(hints).last()).toHaveText('2 unidades · Total S/ 7.00 (2 × S/ 3.50)');
			await page.getByRole('button', { name: 'Quitar precio por cantidad' }).last().click();
			await expect(page.getByTestId('tier-row')).toHaveCount(3);
			await expect(editor.getByRole('switch', { name: 'Publicado en catálogo' })).toHaveAttribute('aria-checked', 'true');
			await expect(editor.getByRole('switch', { name: 'Producto destacado' })).toHaveAttribute('aria-checked', 'true');
			await expect(editor.getByRole('switch', { name: 'Precio por revisar' })).toHaveAttribute('aria-checked', 'false');
			await expect(page.getByTestId('product-status')).toHaveCount(0);
		});

		test('producto sin variantes: disponibilidad propia, aviso rosa y «Agregar variante»', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await page.getByRole('button', { name: 'Catálogo', exact: true }).last().click();
			await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
			const editor = page.getByTestId('product-editor');
			await expect(editor.getByText('Variantes (0)')).toBeVisible();
			await expect(editor.getByText('Opcional: déjalo vacío si es un producto único como una corona o artículo individual.')).toBeVisible();
			await expect(page.getByTestId('no-variants')).toContainText('Producto sin variantes');
			await expect(page.getByTestId('product-status')).toBeVisible();
			await editor.getByRole('button', { name: 'Agregar variante' }).click();
			await expect(editor.getByText('Variantes (1)')).toBeVisible();
			await expect(page.getByTestId('no-variants')).toHaveCount(0);
			await expect(page.getByTestId('product-status')).toHaveCount(0);
			await expect(editor.getByRole('button', { name: 'Agregar otra variante' })).toBeVisible();
			// Una variante sin nombre no se guarda.
			await page.getByTestId('save-product').click();
			await expect(editor.getByText('Este campo es obligatorio.')).toBeVisible();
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
			await page.getByRole('button', { name: 'Catálogo', exact: true }).last().click();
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
			await page.getByRole('button', { name: 'Catálogo', exact: true }).last().click();
			await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
			await page.getByRole('button', { name: 'Eliminar producto' }).click();
			const dialog = page.getByRole('alertdialog', { name: 'Eliminar producto' });
			await expect(dialog).toContainText('¿Quieres eliminar “CORONA 5CM PLATEADA” del catálogo? Esta acción también quitará sus variantes.');
			await dialog.getByRole('button', { name: 'Cancelar' }).click();
			expect(state.deletes).toEqual([]);
			await page.getByRole('button', { name: 'Eliminar producto' }).click();
			await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar', exact: true }).click();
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
		await expect(card).toContainText('Cuenta sin permiso de administración');
		await expect(card).toContainText('admin@example.test inició sesión, pero todavía no tiene el atributo admin.');
		await card.getByRole('button', { name: 'Usar otra cuenta' }).click();
		await expect(page.getByTestId('login-email')).toBeVisible();
		expect(state.signOuts).toBe(1);
	});

	test('código TOTP incorrecto y luego correcto', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page, '000000');
		await expect(page.getByRole('alert')).toHaveText('Código de verificación incorrecto o expirado.');
		await page.getByTestId('totp-code').fill('12');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByText('Ingresa los 6 dígitos del autenticador.')).toBeVisible();
		await page.getByTestId('totp-code').fill('123456');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByTestId('admin-shell')).toBeVisible();
	});

	test('sin factor TOTP se ofrece inscribirlo con QR y clave secreta', async ({ page }) => {
		const state = await mockSupabase(page, { hasFactor: false });
		await signIn(page, null);
		await expect(page.getByText('Configurar verificación en dos pasos')).toBeVisible();
		await expect(page.getByTestId('totp-qr')).toBeVisible();
		await expect(page.getByTestId('totp-secret')).toHaveText('JBSWY3DPEHPK3PXP');
		expect(state.enrolled).toBe(1);
		await page.getByTestId('totp-code').fill('123456');
		await page.getByRole('button', { name: 'Activar y entrar' }).click();
		await expect(page.getByTestId('admin-shell')).toBeVisible();
	});

	test('reordenar con el dedo: mantener presionado y arrastrar la tarjeta', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.getByRole('button', { name: 'Catálogo', exact: true }).last().click();
		await page.getByRole('button', { name: 'Reordenar' }).click();
		const source = page.locator('[data-slug="limpiapipas-premium-8mm"]');
		const target = page.locator('[data-slug="cinta-satinada-100m"]');
		const a = (await source.boundingBox())!;
		const b = (await target.boundingBox())!;
		const touch = (type: string, box: { x: number; y: number; width: number; height: number }) =>
			page.evaluate(
				({ type, x, y }) => {
					const element = document.elementFromPoint(x, y) ?? document.body;
					const init = { pointerType: 'touch', pointerId: 7, clientX: x, clientY: y, bubbles: true, isPrimary: true };
					(type === 'pointerdown' ? element : window).dispatchEvent(new PointerEvent(type, init));
				},
				{ type, x: box.x + box.width / 2, y: box.y + box.height / 2 }
			);
		await touch('pointerdown', a);
		await page.waitForTimeout(400);
		await touch('pointermove', b);
		await touch('pointerup', b);
		await expect.poll(() => state.reorders.length).toBe(1);
		expect(state.reorders[0].slice(0, 2)).toEqual(['cinta-satinada-100m', 'limpiapipas-premium-8mm']);
	});

	test('cerrar sesión desde el menú de la cuenta', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.getByRole('button', { name: /Cuenta administrativa/ }).click();
		await expect(page.getByText('admin@example.test').first()).toBeVisible();
		await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
		await expect(page.getByTestId('login-email')).toBeVisible();
		expect(state.signOuts).toBe(1);
	});
});

test.describe('editor: cambios, imágenes y orden', () => {
	test.use({ viewport: { width: 1366, height: 768 } });

	test('avisa al cerrar con cambios sin guardar', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.getByRole('button', { name: 'Catálogo', exact: true }).first().click();
		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		await page.getByRole('button', { name: 'Cerrar' }).click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		await page.getByTestId('product-sku').fill('xs2');
		await page.getByRole('button', { name: 'Cerrar' }).click();
		const dialog = page.getByRole('alertdialog', { name: '¿Cancelar los cambios?' });
		await expect(dialog).toContainText('Se descartarán los cambios que todavía no guardaste.');
		await dialog.getByRole('button', { name: 'Seguir aquí' }).click();
		await expect(page.getByTestId('product-sku')).toHaveValue('XS2');
		await page.getByRole('button', { name: 'Cerrar' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, cancelar' }).click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves).toEqual([]);
	});

	test('quitar y ocultar variantes; el orden se cambia arrastrando la foto', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.getByRole('button', { name: 'Catálogo', exact: true }).first().click();
		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		const first = page.getByTestId('variant-tile').first();
		await first.getByRole('button', { name: 'Ocultar del catálogo' }).click();
		await expect(first.getByRole('button', { name: 'Mostrar en el catálogo' })).toBeVisible();
		await page.getByTestId('variant-tile').nth(1).getByRole('button', { name: /Quitar esta opción/ }).click();
		const dialog = page.getByRole('alertdialog', { name: 'Quitar variante' });
		await expect(dialog).toContainText('¿Quieres quitar “VERDE PASTO” de este producto? El cambio se aplicará cuando guardes.');
		await dialog.getByRole('button', { name: 'Quitar variante' }).click();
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
		await page.getByRole('button', { name: 'Catálogo', exact: true }).first().click();
		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		await page.getByTestId('image-input').setInputFiles({ name: 'Mi Foto.png', mimeType: 'image/png', buffer: solidPng(3000, 2000, [200, 80, 120]) });
		await expect(page.getByTestId('editor-image').getByRole('img', { name: 'CORONA 5CM PLATEADA' })).toBeVisible();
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

	test('rechaza fotos de más de 5 MB y archivos no permitidos', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.getByRole('button', { name: 'Catálogo', exact: true }).first().click();
		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		await page.getByTestId('image-input').setInputFiles({ name: 'grande.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
		await expect(page.getByTestId('editor-error')).toContainText('No se pudo subir la imagen: La imagen no puede superar 5 MB.');
		await page.getByTestId('image-input').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('<svg onload=alert(1)></svg>') });
		await expect(page.getByTestId('editor-error')).toContainText('Archivo rechazado por seguridad');
		expect(state.uploads).toEqual([]);
	});

	test('reordenar con flechas guarda el orden completo', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.getByRole('button', { name: 'Catálogo', exact: true }).first().click();
		await page.getByRole('button', { name: 'Reordenar' }).click();
		await expect(page.getByText('Arrastra una tarjeta o usa las flechas.')).toBeVisible();
		await page.getByRole('button', { name: 'Bajar LIMPIAPIPAS PREMIUM' }).click();
		await expect.poll(() => state.reorders.length).toBe(1);
		const slugs = state.reorders[0];
		expect(slugs).toHaveLength(49);
		expect(slugs.slice(0, 2)).toEqual(['cinta-satinada-100m', 'limpiapipas-premium-8mm']);
		await page.getByRole('button', { name: 'Listo' }).click();
	});

	test('búsqueda y módulos del catálogo', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await page.getByRole('button', { name: 'Catálogo', exact: true }).first().click();
		await page.getByLabel('Buscar en el catálogo').fill('verde militar');
		await expect(page.getByTestId('admin-count')).toHaveText('3 materiales');
		await page.getByLabel('Buscar en el catálogo').fill('zzzz');
		await expect(page.getByText('No hay resultados')).toBeVisible();
		await page.getByRole('button', { name: 'Limpiar búsqueda' }).click();
		await page.getByRole('button', { name: 'Papel Coreano' }).click();
		await expect(page.getByRole('heading', { name: 'Catálogo de Papel Coreano' })).toBeVisible();
		await expect(page.getByTestId('admin-count')).toHaveText('16 papeles coreanos');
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
