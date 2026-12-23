import { deflateSync } from 'node:zlib';
import { expect, test } from './fixtures';
import { accountAction, mockSupabase, navigateAdmin, openCover, signIn, webpSize } from './admin-mock';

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

const open = (page: import('@playwright/test').Page, name: 'Entrega y formulario' | 'Auditoría') => navigateAdmin(page, name);

for (const viewport of viewports) {
	test.describe(`panel · fase 2 · ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height }, timezoneId: 'America/Lima' });

		test('menú: dock con Catálogo y Entregas a la vista y menú rápido (Categorías, Portada, Actividad, Reclamos, Salir)', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await expect(page.getByTestId('admin-count')).toBeVisible();
			const bar = page.getByTestId('admin-nav');
			await expect(bar.getByRole('button', { name: 'Catálogo', exact: true })).toHaveAttribute('aria-current', 'page');
			await expect(bar.getByRole('button', { name: 'Entregas', exact: true })).toBeVisible();
			for (const name of ['Inicio', 'Contenido de la web', 'Actividad', 'Auditoría', 'Más opciones']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
			const trigger = page.locator('.menu-button');
			await trigger.click();
			const menu = page.getByTestId('admin-menu');
			await expect(menu.getByRole('button')).toHaveText([/Categorías/, /Portada/, /Actividad/, /Reclamos/, /Salir/]);
			const box = (await menu.boundingBox())!;
			expect(box.width).toBeLessThanOrEqual(320);
			expect(box.height).toBeLessThan(viewport.height * 0.65);
			expect(box.y).toBeGreaterThanOrEqual(0);
			// Tocar fuera cierra; con Escape el foco vuelve al botón.
			await page.mouse.click(5, 5);
			await expect(menu).toBeHidden();
			await trigger.click();
			await expect(menu).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(menu).toBeHidden();
			await expect(trigger).toBeFocused();
			await navigateAdmin(page, 'Actividad');
			await expect(page.getByTestId('admin-activity')).toBeVisible();
			await trigger.click();
			await page.getByTestId('admin-menu').getByRole('button', { name: 'Salir', exact: true }).click();
			await expect(page.getByTestId('admin-count')).toBeVisible();
			await expect(bar.getByRole('button', { name: 'Catálogo', exact: true })).toHaveAttribute('aria-current', 'page');
		});

		test('portada: editar texto, subir imagen WebP 2000 px a site/home/ y guardar', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await openCover(page);
			const cover = page.getByTestId('admin-cover');
			await expect(cover).toBeVisible();
			await expect(page.getByTestId('hero-title')).toHaveValue('Encuentra lo que necesitas');
			await page.getByTestId('hero-title').fill('');
			await expect(page.getByTestId('hero-save')).toBeDisabled();
			await page.getByTestId('hero-title').fill('Nuevo título');
			await page.getByTestId('hero-subtitle').fill('');
			await page.getByTestId('hero-save').click();
			await expect(cover.getByRole('alert')).toHaveText('Escribe el texto de la portada.');
			await page.getByTestId('hero-subtitle').fill('Texto nuevo');
			await page.getByTestId('hero-file').setInputFiles({ name: 'Mi Portada.png', mimeType: 'image/png', buffer: solidPng(2400, 1200) });
			await expect(page.getByTestId('hero-preview')).toBeVisible();
			await page.getByTestId('hero-save').click();
			await expect(page.getByTestId('notice')).toContainText('Portada guardada');
			expect(state.uploads).toHaveLength(1);
			expect(state.uploads[0].path).toMatch(/^site\/home\/\d+-mi-portada\.webp$/);
			expect(state.uploads[0].type).toBe('image/webp');
			expect(webpSize(state.uploads[0].bytes)).toEqual({ width: 2000, height: 1125 });
			expect(state.settingsWrites).toHaveLength(1);
			const texts = state.settingsWrites[0].data.texts as Record<string, string>;
			expect(texts['home.title']).toBe('Nuevo título');
			expect(texts['home.heroImage']).toMatch(/\/storage\/v1\/object\/public\/catalog\/site\/home\/\d+-mi-portada\.webp$/);
			expect(texts['brand.name']).toBe('Expresiones');
		});

		test('portada: salir con cambios pide confirmar y no guarda', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await openCover(page);
			await page.getByTestId('hero-title').fill('Otro título');
			await expect(page.getByTestId('hero-save')).toBeEnabled();
			await page.locator('.dock-nav button[aria-label="Entregas"]').click();
			await expect(page.getByRole('alertdialog')).toBeVisible();
			await page.getByRole('alertdialog').getByRole('button', { name: 'Seguir editando' }).click();
			await expect(page.getByTestId('hero-title')).toHaveValue('Otro título');
			await page.locator('.dock-nav button[aria-label="Entregas"]').click();
			await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar cambios y salir' }).click();
			await expect(page.getByTestId('admin-delivery')).toBeVisible();
			expect(state.settingsWrites).toHaveLength(0);
		});

		test('entregas: días y horario se guardan al momento', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await navigateAdmin(page, 'Entregas');
			await expect(page.getByTestId('admin-delivery')).toBeVisible();
			await page.getByRole('button', { name: 'Viernes de recojo' }).click();
			await expect(page.getByTestId('notice')).toContainText('Días actualizados');
			expect(state.availabilityWrites).toHaveLength(1);
			const schedule = state.availabilityWrites[0].data as Record<string, any>;
			expect(schedule.deliveryWeekdays.pickup).toContain(5);
			await page.getByTestId('pickup-from').fill('09:00');
			await page.getByTestId('pickup-from').blur();
			await expect.poll(() => state.availabilityWrites.length).toBeGreaterThan(1);
		});

		test('carrito: días, horario, campo nuevo y publicar; no toca los textos', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await open(page, 'Entrega y formulario');
			await expect(page.getByTestId('admin-cart')).toBeVisible();
			await expect(page.getByTestId('pickup-address')).toHaveValue('Pje. Porvenir 149, Huancayo 12001');
			await expect(page.getByTestId('pickup-map')).toBeVisible();
			await expect(page.getByTestId('pickup-days').getByRole('button', { name: 'Miércoles' })).toHaveAttribute('aria-pressed', 'true');
			await page.getByTestId('pickup-days').getByRole('button', { name: 'Viernes' }).click();
			await page.getByTestId('pickup-hours-5').click();
			await page.getByTestId('time-start').fill('09:00');
			await page.getByTestId('time-end').fill('12:00');
			await page.getByTestId('time-apply').click();
			// El horario por defecto tiene una pausa: antes de unirla se pide confirmar (ENT-09).
			await expect(page.getByTestId('time-apply')).toHaveText('Reemplazar y aceptar');
			await page.getByTestId('time-apply').click();
			await expect(page.getByTestId('pickup-hours-5')).toContainText('09:00 – 12:00');
			await page.getByTestId('shalom-days').getByRole('button', { name: 'Martes' }).click();

			await page.getByTestId('add-field').click();
			await page.getByTestId('field-label').fill('Color preferido');
			await page.getByRole('button', { name: 'Solo recojo' }).click();
			await page.getByTestId('field-apply').click();
			await expect(page.getByTestId('checkout-field').filter({ hasText: 'Color preferido' })).toContainText('Solo recojo · Respuesta corta');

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
			await open(page, 'Entrega y formulario');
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
			await page.getByRole('button', { name: 'Descartar cambios' }).click();
			for (const day of ['Lunes', 'Sábado']) await page.getByTestId('shalom-days').getByRole('button', { name: day }).click();
			await page.getByTestId('cart-publish').click();
			await expect(page.getByTestId('notice')).toContainText('Selecciona al menos un día para cada forma de entrega.');
			await page.getByTestId('shalom-days').getByRole('button', { name: 'Lunes' }).click();
			await page.getByTestId('time-start').count();
			await page.getByTestId('pickup-hours-3').click();
			await page.getByTestId('time-start').fill('10:00');
			await page.getByTestId('time-end').fill('10:00');
			await page.getByTestId('time-apply').click();
			await expect(page.getByTestId('time-end-error')).toBeVisible();
			await page.getByTestId('time-range-dialog').getByRole('button', { name: 'Cancelar' }).click();
			await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar cambios' }).click();
			await page.getByTestId('cart-publish').click();
			await expect(page.getByTestId('cart-problem')).toContainText(/No se pud/);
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
			await page.getByRole('group', { name: /^Filtrar el historial/ }).getByRole('button', { name: /^Entrega/ }).click();
			await expect(entries).toHaveCount(1);
			await expect(entries.first()).toContainText('Actualizó Fechas de entrega');
			await page.getByRole('button', { name: /^Productos\b/ }).click();
			await expect(entries).toHaveCount(2);
			await entries.first().click();
			const detail = page.getByTestId('audit-detail');
			await expect(detail).toContainText('Precio base');
			await expect(detail).toContainText('S/ 3.00 → S/ 4.00');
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
			await navigateAdmin(page, 'Contenido de la web');
			await expect(page.getByTestId('admin-content')).toBeVisible();
			await expect(page.getByTestId('content-brand')).toHaveValue('Expresiones');
			await expect(page.getByTestId('content-whatsapp')).toHaveValue('51956744914');
			await expect(page.getByTestId('text-home.title')).toHaveValue('Encuentra lo que necesitas');
			await page.getByTestId('content-whatsapp').fill('123');
			await page.getByTestId('content-brand').fill('');
			await page.getByTestId('content-publish').click();
			await expect(page.getByText('Escribe tu celular de 9 dígitos, por ejemplo 956 744 914.')).toBeVisible();
			await expect(page.getByText('Este campo es obligatorio.')).toBeVisible();
			expect(state.settingsWrites).toHaveLength(0);
			await page.getByTestId('content-whatsapp').fill('+51 999 888 777');
			await page.getByTestId('content-brand').fill('Expresiones Eternas');
			await page.getByTestId('text-home.title').fill('Título nuevo');
			await page.getByTestId('admin-content').getByRole('button', { name: /^Catálogo/ }).last().click();
			await page.getByTestId('text-catalog.emptyTitle').fill('Sin resultados');
			await page.getByTestId('content-publish').click();
			await expect(page.getByTestId('notice')).toContainText('Contenido actualizado.');
			const saved = state.settingsWrites[0].data as Record<string, any>;
			expect(saved.whatsappNumber).toBe('51999888777');
			expect(saved.texts['brand.name']).toBe('Expresiones Eternas');
			expect(saved.texts['home.title']).toBe('Título nuevo');
			expect(saved.texts['catalog.emptyTitle']).toBe('Sin resultados');
			expect(saved.texts['help.title']).toBe('Preguntas frecuentes');
			// El panel simulado no conserva lo publicado, así que el formulario sigue «sin publicar»:
			// la barra de publicar tapa el dock; si pide confirmar al salir, se descarta.
			await page.locator('.dock-nav button[aria-label="Catálogo"]').evaluate((el: HTMLElement) => el.click());
			const discard = page.getByRole('button', { name: 'Descartar cambios y salir' });
			if (await discard.isVisible().catch(() => false)) await discard.click();
			await expect(page.getByTestId('admin-count')).toBeVisible();
		});

		test('contenido de la web: sin permiso muestra el error', async ({ page }) => {
			await mockSupabase(page, { blockConfigWrites: true });
			await signIn(page);
			await navigateAdmin(page, 'Contenido de la web');
			await page.getByTestId('text-home.title').fill('Otro');
			await page.getByTestId('content-publish').click();
			await expect(page.getByTestId('content-blocked')).toBeVisible();
			await expect(page.getByTestId('text-home.title')).toHaveValue('Otro');
		});

		const stats = (page: import('@playwright/test').Page) => navigateAdmin(page, 'Actividad');

		test('actividad: ceros sin datos', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await stats(page);
			await expect(page.getByTestId('activity-views')).toContainText('Aún no hay visitas registradas en este periodo.');
			await expect(page.getByTestId('activity-quotes').locator('.metric')).toHaveText('0');
			await expect(page.getByTestId('activity-missing')).toContainText('Ninguna búsqueda sin resultados en este periodo.');
		});

		test('actividad: datos reales de commerce_event_counts', async ({ page }) => {
			// Fechas relativas: el panel muestra los últimos 7 días.
			const dayAgo = (days: number) => new Date(Date.now() - 5 * 3600_000 - days * 86_400_000).toISOString().slice(0, 10);
			await mockSupabase(page, {
				counts: [
					{ day: dayAgo(3), event: 'product_view', item_key: 'limpiapipas-premium-8mm', count: 5 },
					{ day: dayAgo(2), event: 'product_view', item_key: 'limpiapipas-premium-8mm', count: 2 },
					{ day: dayAgo(2), event: 'product_added', item_key: 'cinta-satinada-100m', count: 3 },
					{ day: dayAgo(2), event: 'zero_result_search', item_key: 'cinta roja', count: 4 },
					{ day: dayAgo(2), event: 'quote_sent', item_key: '', count: 1 },
					{ day: dayAgo(2), event: 'quote_abandoned', item_key: '', count: 3 }
				]
			});
			await signIn(page);
			await stats(page);
			await expect(page.getByTestId('activity-views')).toContainText(/limpiapipas premium/i);
			await expect(page.getByTestId('activity-views').locator('.rank strong').first()).toHaveText('7');
			await expect(page.getByTestId('activity-quotes').locator('.metric')).toHaveText('1');
			await expect(page.getByTestId('activity-missing')).toContainText('cinta roja');
		});

		test('actividad: visitas, embudo, origen, dispositivo, categorías y búsquedas', async ({ page }) => {
			const today = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
			const row = (event: string, item_key: string, count: number) => ({ day: today, event, item_key, count });
			await mockSupabase(page, {
				counts: [
					row('visit', '', 40),
					row('product_view', 'limpiapipas-premium-8mm', 20),
					row('product_added', 'cinta-satinada-100m', 9),
					row('funnel_view', '', 20),
					row('funnel_add', '', 9),
					row('cart_view', '', 6),
					row('checkout_start', '', 4),
					row('quote_sent', '', 2),
					row('visit_source', 'l.instagram.com', 15),
					row('visit_source', 'facebook.com', 5),
					row('visit_source', 'directo', 10),
					row('visit_source', 'google.com.pe', 4),
					row('visit_source', 'wa.me', 3),
					row('visit_source', 'tiktok.com', 2),
					row('visit_device', 'celular', 30),
					row('visit_device', 'tableta', 3),
					row('visit_device', 'computadora', 7),
					row('category_view', 'korean_paper', 8),
					row('category_view', 'materials', 20),
					row('search', 'cinta roja', 6),
					row('search', 'limpiapipas', 11),
					row('zero_result_search', 'tul dorado', 2)
				]
			});
			await signIn(page);
			await stats(page);
			const visits = page.getByTestId('activity-visits');
			await expect(visits.locator('.metric')).toHaveText('40');
			await expect(visits.locator('.bar')).toHaveCount(7);
			const steps = page.getByTestId('funnel-step');
			await expect(steps).toHaveCount(6);
			await expect(steps.locator('span')).toHaveText(['Entraron', 'Vieron un producto', 'Añadieron al carrito', 'Abrieron el carrito', 'Empezaron a coordinar', 'Enviaron por WhatsApp']);
			await expect(steps.locator('strong')).toHaveText(['40', '20', '9', '6', '4', '2']);
			const sources = page.getByTestId('activity-sources');
			await expect(sources.locator('.hbar span')).toHaveText(['Instagram', 'Directo o enlace guardado', 'Facebook', 'Google', 'WhatsApp', 'TikTok']);
			await expect(page.getByTestId('activity-devices').locator('.hbar span')).toHaveText(['Celular', 'Tableta', 'Computadora']);
			await expect(page.getByTestId('activity-devices').locator('.hbar strong')).toHaveText(['30', '3', '7']);
			await expect(page.getByTestId('activity-categories').locator('.hbar span')).toHaveText(['Materiales', 'Papel Coreano']);
			await expect(page.getByTestId('activity-searches')).toContainText('limpiapipas');
			await expect(page.getByTestId('activity-searches')).toContainText('cinta roja');
			await expect(page.getByTestId('activity-missing')).toContainText('tul dorado');
			// Lo que ya existía sigue ahí.
			await expect(page.getByTestId('activity-views')).toContainText(/limpiapipas premium/i);
			await expect(page.getByTestId('activity-quotes').locator('.metric')).toHaveText('2');
			// Sin desbordes horizontales en celular.
			await page.setViewportSize({ width: 390, height: 844 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		});

		test('actividad: bloques nuevos con avisos amables sin datos', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await stats(page);
			await expect(page.getByTestId('activity-visits').locator('.metric')).toHaveText('0');
			await expect(page.getByTestId('funnel-step').locator('strong')).toHaveText(['0', '0', '0', '0', '0', '0']);
			await expect(page.getByTestId('activity-sources')).toContainText('Aún no sabemos de dónde llegan.');
			await expect(page.getByTestId('activity-devices').locator('.hbar strong')).toHaveText(['0', '0', '0']);
			await expect(page.getByTestId('activity-categories')).toContainText('Aún no hay categorías vistas');
			await expect(page.getByTestId('activity-searches')).toContainText('Aún no hay búsquedas');
		});

		test('actividad: error de lectura', async ({ page }) => {
			await mockSupabase(page, { readError: true });
			await signIn(page);
			await stats(page);
			await expect(page.getByTestId('activity-error')).toContainText('No se pudo cargar la actividad');
		});

		test('cambiar contraseña y cerrar sesión funcionan contra Supabase simulado', async ({ page }) => {
			const state = await mockSupabase(page);
			await signIn(page);
			await accountAction(page, 'Cambiar contraseña');
			await page.getByLabel('Nueva contraseña').fill('una-clave-larga-123');
			await page.getByLabel('Repite la contraseña').fill('una-clave-larga-123');
			await page.getByRole('button', { name: 'Guardar contraseña' }).click();
			await expect(page.getByTestId('notice')).toContainText('Contraseña actualizada.');
			expect(state.passwordUpdates).toBe(1);
			await accountAction(page, 'Cerrar sesión');
			await expect(page.getByTestId('login-email')).toBeVisible();
			expect(state.signOuts).toBe(1);
		});
	});
}
