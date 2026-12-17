import { deflateSync } from 'node:zlib';
import { expect, test } from './fixtures';
import { mockSupabase, signIn, webpSize } from './admin-mock';

const viewports = [
	{ name: '390x844', width: 390, height: 844 },
	{ name: '768x1024', width: 768, height: 1024 },
	{ name: '1366x768', width: 1366, height: 768 }
];

function solidPng(width: number, height: number): Buffer {
	const table = Array.from({ length: 256 }, (_, n) => {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		return c >>> 0;
	});
	const crc = (b: Buffer) => {
		let c = 0xffffffff;
		for (const byte of b) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
		return (c ^ 0xffffffff) >>> 0;
	};
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
		const len = Buffer.alloc(4);
		len.writeUInt32BE(data.length);
		const check = Buffer.alloc(4);
		check.writeUInt32BE(crc(body));
		return Buffer.concat([len, body, check]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 2;
	const row = Buffer.alloc(1 + width * 3);
	for (let x = 0; x < width; x++) row.set([200, 80, 120], 1 + x * 3);
	const raw = Buffer.concat(Array.from({ length: height }, () => row));
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const open = async (page: import('@playwright/test').Page, name: 'Carrito' | 'Auditoría') => {
	await page.getByRole('button', { name, exact: true }).last().click();
};

for (const viewport of viewports) {
	test.describe(`panel · fase 2 · ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height }, timezoneId: 'America/Lima' });

		test('inicio: los atajos y accesos rápidos llevan a su destino', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await expect(page.getByTestId('admin-home')).toBeVisible();
			await page.getByRole('button', { name: 'Configurar fechas' }).click();
			await expect(page.getByTestId('admin-cart')).toBeVisible();
			await page.getByRole('button', { name: 'Inicio', exact: true }).last().click();
			await page.getByRole('button', { name: 'Formulario del carrito' }).click();
			await expect(page.getByTestId('admin-cart')).toBeVisible();
			await page.getByRole('button', { name: 'Inicio', exact: true }).last().click();
			await page.getByRole('button', { name: 'Buscar producto' }).click();
			await expect(page.getByTestId('admin-count')).toBeVisible();
			await page.getByRole('button', { name: 'Inicio', exact: true }).last().click();
			await page.getByRole('button', { name: /^Contenido de la web\. / }).click();
			await expect(page.getByTestId('admin-content')).toBeVisible();
			await page.getByRole('button', { name: 'Atrás' }).click();
			await page.getByRole('button', { name: /^Actividad\. / }).click();
			await expect(page.getByTestId('admin-analytics')).toBeVisible();
			await page.getByRole('button', { name: 'Atrás' }).click();
			await page.getByRole('button', { name: /^Carrito y entrega\. / }).click();
			await expect(page.getByTestId('admin-cart')).toBeVisible();
			await page.getByRole('button', { name: 'Inicio', exact: true }).last().click();
			await page.getByRole('button', { name: /^Catálogo\. / }).click();
			await expect(page.getByTestId('admin-count')).toBeVisible();
		});

		test('portada: editar texto, subir imagen WebP 2000 px a site/home/ y guardar', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await page.getByRole('button', { name: 'Cambiar portada', exact: true }).click();
			const dialog = page.getByTestId('hero-editor');
			await expect(dialog).toBeVisible();
			await expect(page.getByTestId('hero-title')).toHaveValue('Encuentra lo que necesitas');
			await page.getByTestId('hero-title').fill('');
			await page.getByTestId('hero-save').click();
			await expect(dialog.getByRole('alert')).toHaveText('Completa el título y las descripciones.');
			await page.getByTestId('hero-title').fill('Nuevo título');
			await page.getByTestId('hero-file').setInputFiles({ name: 'Mi Portada.png', mimeType: 'image/png', buffer: solidPng(2400, 1200) });
			await expect(dialog.getByText('Imagen elegida: Mi Portada.png')).toBeVisible();
			await page.getByTestId('hero-save').click();
			await expect(dialog).toBeHidden();
			await expect(page.getByTestId('notice')).toContainText('Portada actualizada.');
			expect(state.uploads).toHaveLength(1);
			expect(state.uploads[0].path).toMatch(/^site\/home\/\d+-mi-portada\.webp$/);
			expect(state.uploads[0].type).toBe('image/webp');
			expect(webpSize(state.uploads[0].bytes)).toEqual({ width: 2000, height: 1000 });
			expect(state.settingsWrites).toHaveLength(1);
			const texts = state.settingsWrites[0].data.texts as Record<string, string>;
			expect(texts['home.title']).toBe('Nuevo título');
			expect(texts['home.heroImage']).toMatch(/\/storage\/v1\/object\/public\/catalog\/site\/home\/\d+-mi-portada\.webp$/);
			expect(texts['brand.name']).toBe('Expresiones');
			await expect(page.getByTestId('admin-home').getByRole('heading', { name: 'Nuevo título' })).toBeVisible();
		});

		test('portada: cerrar con cambios pide confirmar y no guarda', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await page.getByRole('button', { name: 'Cambiar portada', exact: true }).click();
			await page.getByTestId('hero-eyebrow').fill('Otro');
			await page.getByRole('button', { name: 'Cerrar' }).click();
			await expect(page.getByRole('alertdialog')).toBeVisible();
			await page.getByRole('button', { name: 'Sí, cancelar' }).click();
			await expect(page.getByTestId('hero-editor')).toBeHidden();
			expect(state.settingsWrites).toHaveLength(0);
		});

		test('carrito: días, horario, campo nuevo y publicar; no toca los textos', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await open(page, 'Carrito');
			await expect(page.getByTestId('admin-cart')).toBeVisible();
			await expect(page.getByTestId('pickup-address')).toHaveValue('Pje. Porvenir 149, Huancayo 12001');
			await expect(page.getByTestId('pickup-map')).toBeVisible();
			await expect(page.getByTestId('pickup-days').getByRole('button', { name: 'Miércoles' })).toHaveAttribute('aria-pressed', 'true');
			await page.getByTestId('pickup-days').getByRole('button', { name: 'Viernes' }).click();
			await page.getByTestId('pickup-hours-5').click();
			await page.getByTestId('time-start').fill('09:00');
			await page.getByTestId('time-end').fill('12:00');
			await page.getByTestId('time-apply').click();
			await expect(page.getByTestId('pickup-hours-5')).toContainText('09:00 – 12:00');
			await page.getByTestId('shalom-days').getByRole('button', { name: 'Martes' }).click();

			await page.getByTestId('add-field').click();
			await page.getByTestId('field-label').fill('Color preferido');
			await page.getByRole('button', { name: 'Solo recojo' }).click();
			await page.getByTestId('field-apply').click();
			await expect(page.getByTestId('checkout-field').filter({ hasText: 'Color preferido' })).toContainText('Solo recojo · Obligatorio · Respuesta corta');

			await page.getByTestId('cart-publish').click();
			await expect(page.getByTestId('notice')).toContainText('Entrega, días y formulario actualizados.');
			expect(state.availabilityWrites).toHaveLength(1);
			const schedule = state.availabilityWrites[0].data as Record<string, any>;
			expect(schedule.deliveryWeekdays).toEqual({ pickup: [3, 5, 7], shalom: [1, 2, 6] });
			expect(schedule.pickupTimeSlotsByWeekday['5']).toEqual(['09:00 - 10:00', '10:00 - 11:00', '11:00 - 12:00']);
			expect(schedule.weeklyCapacityPoints['1']).toBe(24);
			expect(state.settingsWrites).toHaveLength(1);
			const saved = state.settingsWrites[0].data as Record<string, any>;
			expect(saved.checkoutFields.map((f: { label: string }) => f.label)).toEqual(['Nombre', 'Apellidos', 'Teléfono', 'DNI', 'Color preferido']);
			expect(saved.checkoutFields.at(-1)).toMatchObject({ scope: 'pickup', required: true, enabled: true, inputType: 'any' });
			expect(saved.pickupLocation.address).toBe('Pje. Porvenir 149, Huancayo 12001');
			expect(saved.texts['brand.name']).toBe('Expresiones');
		});

		test('carrito: validaciones y error de guardado', async ({ page }) => {
			const state = await mockSupabase(page, { blockConfigWrites: true });
			await signIn(page);
			await open(page, 'Carrito');
			await page.getByTestId('pickup-address').fill('');
			await page.getByTestId('cart-publish').click();
			await expect(page.getByText('Este campo es obligatorio.')).toBeVisible();
			await page.getByTestId('pickup-address').fill('Jr. Nuevo 123');
			await page.getByTestId('add-field').click();
			await page.getByTestId('cart-publish').click();
			await expect(page.getByTestId('notice')).toContainText('Aplica o cancela el campo que estás editando antes de publicar.');
			await page.getByTestId('field-label').fill('fecha de nacimiento');
			await page.getByTestId('field-apply').click();
			await expect(page.getByTestId('notice')).toContainText('Ese nombre está reservado para el sistema.');
			await page.getByTestId('field-label').fill('nombre');
			await page.getByTestId('field-apply').click();
			await expect(page.getByTestId('notice')).toContainText('Ya existe un campo con ese nombre.');
			await page.getByRole('button', { name: 'Cancelar' }).click();
			await page.getByRole('button', { name: 'Sí, cancelar' }).click();
			for (const day of ['Lunes', 'Sábado']) await page.getByTestId('shalom-days').getByRole('button', { name: day }).click();
			await page.getByTestId('cart-publish').click();
			await expect(page.getByTestId('notice')).toContainText('Selecciona al menos un día para cada forma de entrega.');
			await page.getByTestId('shalom-days').getByRole('button', { name: 'Lunes' }).click();
			await page.getByTestId('time-start').count();
			await page.getByTestId('pickup-hours-3').click();
			await page.getByTestId('time-start').fill('10:00');
			await page.getByTestId('time-end').fill('10:00');
			await page.getByTestId('time-apply').click();
			await expect(page.getByTestId('notice')).toContainText('La hora final debe ser posterior a la hora inicial.');
			await page.getByTestId('cart-publish').click();
			await expect(page.getByTestId('notice')).toContainText('No se pudo guardar:');
			expect(state.settingsWrites.length + state.availabilityWrites.length).toBeGreaterThan(0);
		});

		test('auditoría: acciones agrupadas, filtros, detalle antes/después y error', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await open(page, 'Auditoría');
			const entries = page.getByTestId('audit-entry');
			await expect(entries).toHaveCount(4);
			await expect(entries.first()).toContainText('Actualizó LIMPIAPIPAS PREMIUM');
			await expect(entries.first()).toContainText('admin@example.test · 15/12/2026');
			await expect(entries.first()).toContainText('variantes o precios');
			await expect(entries.nth(2)).toContainText('Administrador');
			await page.getByRole('button', { name: 'Entrega', exact: true }).click();
			await expect(entries).toHaveCount(1);
			await expect(entries.first()).toContainText('Actualizó Fechas de entrega');
			await page.getByRole('button', { name: 'Productos', exact: true }).click();
			await expect(entries).toHaveCount(2);
			await entries.first().click();
			const detail = page.getByTestId('audit-detail');
			await expect(detail).toContainText('base_price');
			await expect(detail).toContainText('3 → 4');
			await detail.getByRole('button', { name: 'Cerrar' }).click();
			await expect(detail).toBeHidden();
			await page.getByRole('button', { name: 'Actualizar' }).click();
			await expect(entries).toHaveCount(2);
		});

		test('auditoría: vacío', async ({ page }) => {
			await mockSupabase(page, { audit: [] });
			await signIn(page);
			await open(page, 'Auditoría');
			await expect(page.getByTestId('audit-empty')).toContainText('Aún no hay acciones registradas');
		});

		test('auditoría: error de lectura con reintento', async ({ page }) => {
			await mockSupabase(page, { readError: true });
			await signIn(page);
			await open(page, 'Auditoría');
			await expect(page.getByTestId('admin-error')).toContainText('No se pudo leer el historial');
			await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
		});

		test('contenido de la web: abrir, validar, editar y publicar', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await page.getByRole('button', { name: 'Contenido de la web', exact: true }).click();
			await expect(page.getByTestId('admin-content')).toBeVisible();
			await expect(page.getByTestId('content-brand')).toHaveValue('Expresiones');
			await expect(page.getByTestId('content-whatsapp')).toHaveValue('51956744914');
			await expect(page.getByTestId('text-home.title')).toHaveValue('Encuentra lo que necesitas');
			await page.getByTestId('content-whatsapp').fill('123');
			await page.getByTestId('content-brand').fill('');
			await page.getByTestId('content-publish').click();
			await expect(page.getByText('Ingresa entre 8 y 15 dígitos.')).toBeVisible();
			await expect(page.getByText('Este campo es obligatorio.')).toBeVisible();
			expect(state.settingsWrites).toHaveLength(0);
			await page.getByTestId('content-whatsapp').fill('+51 999 888 777');
			await page.getByTestId('content-brand').fill('Expresiones Eternas');
			await page.getByTestId('text-home.title').fill('Título nuevo');
			await page.getByRole('button', { name: /^Catálogo/ }).click();
			await page.getByTestId('text-catalog.emptyTitle').fill('Sin resultados');
			await page.getByTestId('content-publish').click();
			await expect(page.getByTestId('notice')).toContainText('Contenido actualizado.');
			const saved = state.settingsWrites[0].data as Record<string, any>;
			expect(saved.whatsappNumber).toBe('51999888777');
			expect(saved.texts['brand.name']).toBe('Expresiones Eternas');
			expect(saved.texts['home.title']).toBe('Título nuevo');
			expect(saved.texts['catalog.emptyTitle']).toBe('Sin resultados');
			expect(saved.texts['help.title']).toBe('Preguntas frecuentes');
			await page.getByRole('button', { name: 'Atrás' }).click();
			await expect(page.getByTestId('admin-home')).toBeVisible();
		});

		test('contenido de la web: sin permiso muestra el error', async ({ page }) => {
			await mockSupabase(page, { blockConfigWrites: true });
			await signIn(page);
			await page.getByRole('button', { name: 'Contenido de la web', exact: true }).click();
			await page.getByTestId('text-home.title').fill('Otro');
			await page.getByTestId('content-publish').click();
			await expect(page.getByTestId('notice')).toContainText('No se pudo guardar:');
		});

		const stats = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Actividad del catálogo', exact: true }).click();

		test('actividad: ceros sin datos', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await stats(page);
			await expect(page.getByTestId('admin-analytics')).toContainText('0 eventos válidos incluidos en este resumen.');
			await expect(page.getByTestId('analytics-metric')).toHaveCount(6);
			await expect(page.getByText('Todavía no hay vistas registradas.')).toBeVisible();
			await expect(page.getByText('0.0%')).toBeVisible();
		});

		test('actividad: datos reales de commerce_event_counts', async ({ page }) => {
			await mockSupabase(page, {
				counts: [
					{ day: '2026-12-15', event: 'product_view', item_key: 'limpiapipas-premium-8mm', count: 5 },
					{ day: '2026-12-16', event: 'product_view', item_key: 'limpiapipas-premium-8mm', count: 2 },
					{ day: '2026-12-16', event: 'product_added', item_key: 'cinta-satinada-100m', count: 3 },
					{ day: '2026-12-16', event: 'zero_result_search', item_key: 'cinta roja', count: 4 },
					{ day: '2026-12-16', event: 'quote_sent', item_key: '', count: 1 },
					{ day: '2026-12-16', event: 'quote_abandoned', item_key: '', count: 3 }
				]
			});
			await signIn(page);
			await stats(page);
			const panel = page.getByTestId('admin-analytics');
			await expect(panel).toContainText('18 eventos válidos');
			await expect(panel).toContainText('LIMPIAPIPAS PREMIUM');
			await expect(panel).toContainText('CINTA SATINADA 100 M');
			await expect(panel).toContainText('cinta roja');
			await expect(page.getByText('25.0%')).toBeVisible();
		});

		test('actividad: error de lectura', async ({ page }) => {
			await mockSupabase(page, { readError: true });
			await signIn(page);
			await stats(page);
			await expect(page.getByTestId('admin-error')).toContainText('No se pudieron leer las métricas');
		});

		test('cambiar contraseña y cerrar sesión funcionan contra Supabase simulado', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await page.getByRole('button', { name: /^Cuenta administrativa/ }).click();
			await page.getByRole('menuitem', { name: 'Cambiar contraseña' }).click();
			await page.getByLabel('Nueva contraseña').fill('una-clave-larga-123');
			await page.getByLabel('Repite la contraseña').fill('una-clave-larga-123');
			await page.getByRole('button', { name: 'Guardar contraseña' }).click();
			await expect(page.getByTestId('notice')).toContainText('Contraseña actualizada.');
			expect(state.passwordUpdates).toBe(1);
			await page.getByRole('button', { name: /^Cuenta administrativa/ }).click();
			await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
			await expect(page.getByTestId('login-email')).toBeVisible();
			expect(state.signOuts).toBe(1);
		});
	});
}
