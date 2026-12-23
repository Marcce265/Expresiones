import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { mockSupabase, type MockOptions, openFullEditor } from './admin-mock';
import { demoAvailability, demoCounts, demoFamilies, demoSettings, demoTiers, demoVariants } from './admin-demo-html';

/**
 * Lista B del encargo (diseño aprobado): cada interacción del panel con datos iguales al HTML.
 * Supabase va simulado: ninguna escritura sale de la prueba.
 */
const demo: MockOptions = {
	startAal2: true,
	families: demoFamilies,
	variants: demoVariants,
	familyPriceTiers: demoTiers,
	presentations: [],
	availability: demoAvailability,
	settings: demoSettings,
	counts: demoCounts()
};

async function open(page: Page, options: MockOptions = {}, size = { width: 390, height: 844 }) {
	await page.setViewportSize(size);
	const state = await mockSupabase(page, { ...demo, ...options });
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
	});
	await page.goto('/admin');
	await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible({ timeout: 20_000 });
	return { state, errors };
}
/** El panel guarda y muestra los nombres en mayúsculas (como la tienda): se comparan así. */
const names = async (page: Page) => (await page.locator('[data-testid="admin-product-card"] h3').allTextContents()).map((name) => name.trim().toUpperCase());
const dock = (page: Page, label: 'Catálogo' | 'Entregas') => page.locator(`.dock-nav button[aria-label="${label}"]`).click();
async function menuTo(page: Page, name: 'Portada' | 'Actividad' | 'Salir') {
	await page.locator('.menu-button').click();
	await page.locator('.quick').getByRole('button', { name, exact: true }).click();
}

test.describe('Catálogo', () => {
	test('categorías, búsqueda, estados y lista vacía', async ({ page }) => {
		const { errors } = await open(page);
		await expect(page.getByTestId('admin-count')).toHaveText('7 materiales');
		await page.getByTestId('admin-filters-toggle').click();
		await expect(page.locator('.filters .chip').first()).toContainText('Todos7');

		await page.getByTestId('admin-category-tabs').getByRole('button', { name: /Papel coreano/i }).click();
		await expect(page.getByTestId('admin-count')).toHaveText('3 papeles');
		await page.getByTestId('admin-category-tabs').getByRole('button', { name: /Coronas/ }).click();
		await expect(page.getByTestId('admin-count')).toHaveText('3 coronas');
		await page.getByTestId('admin-category-tabs').getByRole('button', { name: /Materiales/ }).click();

		const search = page.getByRole('textbox', { name: /Buscar/ });
		await search.fill('VERDE PASTO');
		await expect.poll(() => names(page)).toEqual(['LIMPIAPIPAS PREMIUM 8 MM']);
		await search.fill('rosa');
		// «rosa» está en una variante (Limpiapipas), en un color (Cinta organza) y en Flores decorativas.
		await expect.poll(() => names(page)).toEqual(['LIMPIAPIPAS PREMIUM 8 MM', 'CINTA ORGANZA', 'FLORES DECORATIVAS']);
		await search.fill('zzz sin resultado');
		await expect(page.locator('[data-testid="admin-product-card"]')).toHaveCount(0);
		await expect(page.getByText(/No hay|Sin resultados|No encontramos/).first()).toBeVisible();
		await search.fill('');

		// Filtros móviles: Todos, Destacados y Agotados a la vista; los demás en el panel de filtros.
		await page.locator('.filters .chip', { hasText: 'Agotados' }).click();
		await expect.poll(() => names(page)).toEqual(['CINTA ORGANZA']);
		await page.locator('.more').click();
		await page.getByRole('dialog').getByRole('button', { name: /Ocultos/ }).click();
		await expect.poll(() => names(page)).toEqual(['LUZ DE HADA 2 M']);
		await expect(page.locator('[data-testid="admin-product-badges"]')).toHaveText('Oculto');
		expect(errors).toEqual([]);
	});

	test('nombre largo, precio alto, cero y sin precio', async ({ page }) => {
		const families = demoFamilies.map((family, index) =>
			index === 0 ? { ...family, name: 'Limpiapipas premium extra largo de colores surtidos para ramos 8 mm', base_price: 12500 } : index === 1 ? { ...family, base_price: 0, price_is_reference: false } : family
		);
		await open(page, { families });
		const first = page.locator('[data-testid="admin-product-card"]').first();
		const cost = await first.getByTestId('admin-product-price').boundingBox();
		const box = await first.boundingBox();
		const photo = await first.locator('.im').boundingBox();
		expect((cost?.x ?? 0) + (cost?.width ?? 0)).toBeLessThanOrEqual(390);
		expect(Math.abs((photo?.width ?? 0) - (photo?.height ?? 1))).toBeLessThan(0.6);
		expect((photo?.x ?? 0) + (photo?.width ?? 0)).toBeLessThanOrEqual((box?.x ?? 0) + (box?.width ?? 0) + 0.5);
		await expect(page.locator('[data-testid="admin-product-card"]').nth(1).getByTestId('admin-product-price')).toContainText('0.00');
		await expect(page.locator('[data-testid="admin-product-card"]').nth(2).getByTestId('admin-product-price')).toHaveText('Sin precio');
	});

	const enterReorder = (page: Page) => page.getByTestId('module-header').getByRole('button', { name: 'Reordenar' }).click();

	test('reordenar con flechas guarda solo, sin botón Guardar orden', async ({ page }) => {
		const { state } = await open(page);
		await enterReorder(page);
		await expect(page.getByTestId('admin-reorder-note')).toContainText('El orden se guarda solo');
		await expect(page.getByRole('button', { name: 'Guardar orden' })).toHaveCount(0);
		await page.locator('[data-testid="admin-product-card"]').first().getByRole('button', { name: /^Bajar / }).click();
		await expect.poll(() => state.reorders.length).toBe(1);
		const order = await names(page);
		expect(order.slice(0, 2)).toEqual(['CINTA SATINADA 100 M', 'LIMPIAPIPAS PREMIUM 8 MM']);
	});

	test('reordenar arrastrando con el ratón en modo reordenar', async ({ page }) => {
		const { state } = await open(page);
		await enterReorder(page);
		const first = page.locator('[data-testid="admin-product-card"]').first();
		const target = page.locator('[data-testid="admin-product-card"]').nth(1);
		const from = await first.locator('.photo').boundingBox();
		const to = await target.locator('.photo').boundingBox();
		if (!from || !to) throw new Error('sin cajas');
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
		await page.mouse.down();
		await page.mouse.move(to.x + to.width * 0.8, to.y + to.height / 2, { steps: 12 });
		await page.mouse.up();
		await expect.poll(() => state.reorders.length).toBe(1);
		expect((await names(page))[1]).toBe('LIMPIAPIPAS PREMIUM 8 MM');
	});

	test('con menos de 2 productos Reordenar está deshabilitado', async ({ page }) => {
		// El mock exige 2 familias para su historial: la segunda es de otra categoría y deja Materiales con una sola.
		const other = { ...demoFamilies[1], attributes: { ...demoFamilies[1].attributes, module: 'korean_paper' } };
		await open(page, { families: [demoFamilies[0], other] });
		await expect(page.getByTestId('module-header').getByRole('button', { name: 'Reordenar' })).toBeDisabled();
	});

	test('fuera del modo reordenar arrastrar no mueve nada', async ({ page }) => {
		const { state } = await open(page);
		const from = await page.locator('[data-testid="admin-product-card"]').first().locator('.im').boundingBox();
		const to = await page.locator('[data-testid="admin-product-card"]').nth(1).locator('.im').boundingBox();
		if (!from || !to) throw new Error('sin cajas');
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
		await page.mouse.down();
		await page.waitForTimeout(300);
		await page.mouse.move(to.x + to.width * 0.8, to.y + to.height / 2, { steps: 8 });
		await page.mouse.up();
		await page.waitForTimeout(200);
		expect(state.reorders).toHaveLength(0);
	});
});

test.describe('Menú', () => {
	for (const from of ['Catálogo', 'Portada'] as const) {
		test(`desde ${from}: abre, cierra fuera y con Escape, y Salir vuelve al Catálogo`, async ({ page }) => {
			await open(page);
			if (from === 'Portada') await menuTo(page, 'Portada');
			const button = page.locator('.menu-button');
			await button.click();
			const quick = page.locator('.quick');
			await expect(quick).toBeVisible();
			await expect(quick.getByRole('button')).toHaveText(['Categorías', 'Portada', 'Actividad', 'Reclamos', 'Salir']);
			await page.mouse.click(10, 300);
			await expect(quick).toBeHidden();
			await button.click();
			await page.keyboard.press('Escape');
			await expect(quick).toBeHidden();
			await expect(button).toBeFocused();
			await menuTo(page, 'Salir');
			await expect(page.getByRole('heading', { level: 1, name: 'Catálogo' })).toBeVisible();
			// «Salir» vuelve al Catálogo: no cierra la sesión.
			await expect(page.locator('.dock')).toBeVisible();
		});
	}
});

test.describe('Editor', () => {
	test('crear: Guardar empieza desactivado, valida y guarda un borrador nuevo', async ({ page }) => {
		const { state } = await open(page);
		await openFullEditor(page, null);
		const editor = page.getByTestId('product-editor');
		await expect(editor).toBeVisible();
		await expect(page.getByTestId('save-hint')).toHaveText('Sin cambios');
		await expect(page.getByTestId('save-product')).toBeDisabled();
		await page.getByTestId('product-sku').fill('NV');
		await expect(page.getByTestId('save-hint')).toHaveText('Cambios sin guardar');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-name')).toBeFocused();
		await expect(editor.getByText(/nombre/i).first()).toBeVisible();
		await page.getByTestId('product-name').fill('Cinta de prueba');
		await editor.locator('.tabs').getByRole('button', { name: 'Precios' }).click();
		await page.getByTestId('product-base-price').fill('3.5');
		await page.getByTestId('save-product').click();
		await expect.poll(() => state.saves.length).toBe(1);
		expect(JSON.stringify(state.saves[0])).toContain('CINTA DE PRUEBA');
	});

	test('editar las 4 pestañas, guardar, reabrir y descartar', async ({ page }) => {
		const { state } = await open(page);
		await openFullEditor(page, /^Editar LIMPIAPIPAS PREMIUM 8 MM$/i);
		const editor = page.getByTestId('product-editor');
		const tab = (name: string) => editor.locator('.tabs').getByRole('button', { name }).click();
		await page.getByTestId('product-color').fill('Multicolor brillante');
		await tab('Precios');
		await expect(page.getByTestId('tier-quantity')).toHaveCount(3);
		await page.getByTestId('tier-price').first().fill('4.40');
		await tab('Variantes');
		await expect(page.getByTestId('variant-tile')).toHaveCount(6);
		await page.getByTestId('variant-name').nth(2).fill('Verde lima');
		await tab('Visible');
		await page.getByTestId('product-featured').click();
		await page.getByTestId('save-product').click();
		await expect.poll(() => state.saves.length).toBe(1);
		const saved = JSON.stringify(state.saves[0]);
		for (const text of ['Multicolor brillante', 'VERDE LIMA', '4.4']) expect(saved).toContain(text);

		// Reabrir (la base simulada no conserva lo guardado): abre limpio. Luego cambiar y descartar.
		await expect(editor).toBeHidden();
		await openFullEditor(page, /^Editar LIMPIAPIPAS PREMIUM 8 MM$/i);
		await expect(page.getByTestId('save-hint')).toHaveText('Sin cambios');
		await page.getByTestId('product-name').fill('Nombre que se descarta');
		await page.keyboard.press('Escape');
		const confirm = page.getByTestId('confirm-dialog');
		await expect(confirm).toBeVisible();
		await confirm.locator('.solid').click();
		await expect(editor).toBeHidden();
		await expect(page.locator('.fichas')).not.toContainText('NOMBRE QUE SE DESCARTA');
		expect(state.saves.length).toBe(1);
	});

	test('cambiar foto del producto y de una variante', async ({ page }) => {
		const { state } = await open(page);
		await openFullEditor(page, /^Editar LIMPIAPIPAS PREMIUM 8 MM$/i);
		const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
		const chooser = page.waitForEvent('filechooser');
		await page.getByTestId('product-editor').getByRole('button', { name: 'Cambiar foto' }).click();
		await (await chooser).setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png });
		await expect.poll(() => state.uploads.length, { timeout: 15_000 }).toBeGreaterThan(0);
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
		const before = state.uploads.length;
		const chooser2 = page.waitForEvent('filechooser');
		await page.getByTestId('variant-tile').first().locator('.thumb').click();
		await (await chooser2).setFiles({ name: 'variante.png', mimeType: 'image/png', buffer: png });
		await expect.poll(() => state.uploads.length, { timeout: 15_000 }).toBeGreaterThan(before);
		await expect(page.getByTestId('save-product')).toBeEnabled();
	});

	test('duplicar crea una copia oculta sin reutilizar ids y eliminar pide confirmación', async ({ page }) => {
		const { state } = await open(page);
		await openFullEditor(page, /^Editar LIMPIAPIPAS PREMIUM 8 MM$/i);
		const editor = page.getByTestId('product-editor');
		await editor.locator('.tabs').getByRole('button', { name: 'Visible' }).click();
		await page.getByTestId('product-duplicate').click();
		await expect(editor.locator('.top')).toContainText('Nueva copia · Oculta');
		await page.getByTestId('save-product').click();
		await expect.poll(() => state.saves.length).toBe(1);
		const copy = JSON.stringify(state.saves[0]);
		expect(copy).not.toContain('00000000-0000-4000-8000-000000000001');
		expect(copy).not.toContain('"demo-1"');
		expect(copy).not.toContain('"XS-1"');

		await openFullEditor(page, /^Editar LIMPIAPIPAS PREMIUM 8 MM$/i);
		await editor.locator('.tabs').getByRole('button', { name: 'Visible' }).click();
		await page.getByTestId('product-delete').click();
		const confirm = page.getByTestId('confirm-dialog');
		await expect(confirm).toBeVisible();
		await confirm.getByRole('button', { name: 'Cancelar' }).click();
		expect(state.deletes).toEqual([]);
		await page.getByTestId('product-delete').click();
		await confirm.locator('.solid').click();
		await expect.poll(() => state.deletes.length).toBe(1);
	});
});

test.describe('Entregas', () => {
	test('días, horas no válidas, mes, cerrar y reabrir un día', async ({ page }) => {
		const { state, errors } = await open(page);
		await dock(page, 'Entregas');
		await expect(page.getByTestId('admin-delivery')).toBeVisible();
		await page.getByRole('button', { name: 'Domingo de recojo' }).click();
		await expect.poll(() => state.availabilityWrites.length).toBe(1);
		expect(JSON.stringify(state.availabilityWrites[0].data)).toContain('"pickup":[1,2,3,4,5,6,7]');

		await page.getByTestId('pickup-from').fill('19:00');
		await page.getByTestId('pickup-from').blur();
		await expect(page.getByTestId('notice')).toContainText('La hora de inicio debe ser anterior al cierre.');
		expect(state.availabilityWrites.length).toBe(1);

		const month = page.getByTestId('calendar-month');
		const first = await month.textContent();
		await page.getByRole('button', { name: /Mes siguiente/ }).click();
		await expect(month).not.toHaveText(first ?? '');
		await page.getByRole('button', { name: /Mes anterior/ }).click();
		await expect(month).toHaveText(first ?? '');

		const day = page.getByTestId('calendar').getByRole('button', { name: /^28 de / }).first();
		await day.click();
		const panel = page.getByTestId('closure-panel');
		await panel.getByRole('button', { name: 'Cerrado', exact: true }).click();
		await expect.poll(() => state.availabilityWrites.length).toBe(2);
		await expect(page.getByTestId('calendar-summary')).toContainText('28 cerrado');
		await panel.getByRole('button', { name: 'Abierto', exact: true }).click();
		await expect.poll(() => state.availabilityWrites.length).toBe(3);
		expect(errors).toEqual([]);
	});

	test('turno partido, horario distinto el sábado, Shalom de 6 a 7 y cierres por tipo', async ({ page }) => {
		const { state, errors } = await open(page);
		await dock(page, 'Entregas');
		const last = () => state.availabilityWrites.at(-1)!.data as Record<string, any>;

		// Mañana de 9 a 13, almuerzo, tarde de 15 a 19 (todos los días).
		await page.getByTestId('pickup-to').fill('13:00');
		await page.getByTestId('pickup-to').blur();
		await expect.poll(() => state.availabilityWrites.length).toBe(1);
		await page.getByTestId('shift-add').click();
		await expect.poll(() => state.availabilityWrites.length).toBe(2);
		await expect(page.getByTestId('shift')).toHaveCount(2);
		const shifts = page.getByTestId('shift');
		await shifts.nth(1).getByRole('textbox').first().fill('15:00');
		await shifts.nth(1).locator('input').first().blur();
		await expect.poll(() => state.availabilityWrites.length).toBe(3);
		await shifts.nth(1).locator('input').nth(1).fill('19:00');
		await shifts.nth(1).locator('input').nth(1).blur();
		await expect.poll(() => state.availabilityWrites.length).toBe(4);
		const monday: string[] = last().pickupTimeSlotsByWeekday['1'];
		expect(monday).toContain('12:00 - 13:00');
		expect(monday).toContain('18:00 - 19:00');
		expect(monday.some((slot) => slot.startsWith('13:') || slot.startsWith('14:'))).toBe(false);

		// Turnos que se cruzan: aviso y no se guarda.
		await shifts.nth(1).locator('input').first().fill('12:00');
		await shifts.nth(1).locator('input').first().blur();
		await expect(page.getByTestId('notice')).toContainText('Los turnos no pueden cruzarse.');
		expect(state.availabilityWrites.length).toBe(4);

		// El sábado solo en la mañana.
		await page.getByTestId('hours-mode').click();
		const saturday = page.getByTestId('day-hours').filter({ hasText: 'Sábado' });
		await saturday.getByTestId('shift-remove').nth(1).click();
		await expect.poll(() => state.availabilityWrites.length).toBe(5);
		expect(last().pickupTimeSlotsByWeekday['6']).not.toContain('15:00 - 16:00');
		expect(last().pickupTimeSlotsByWeekday['1']).toContain('15:00 - 16:00');

		// Shalom: hora fija y los días que ella marque; sin ningún día, no se ofrece.
		await expect(page.getByTestId('shalom-hours')).toContainText('6:00 p. m. y 7:00 p. m.');
		for (const name of ['Martes de envío', 'Jueves de envío', 'Sábado de envío']) await page.getByRole('button', { name }).click();
		await expect.poll(() => state.availabilityWrites.length).toBe(8);
		expect(last().deliveryWeekdays.shalom).toEqual([]);
		await expect(page.getByTestId('shalom-hours')).toContainText('Sin días de envío');
		await page.getByRole('button', { name: 'Viernes de envío' }).click();
		await expect.poll(() => state.availabilityWrites.length).toBe(9);
		expect(last().deliveryWeekdays.shalom).toEqual([5]);

		// Una fecha sin Shalom (pero con recojo).
		await page.getByTestId('calendar').getByRole('button', { name: /^26 de / }).click();
		await page.getByTestId('closure-panel').getByRole('button', { name: 'Sin Shalom' }).click();
		await expect.poll(() => state.availabilityWrites.length).toBe(10);
		const closed = Object.entries(last().overridesByDate).find(([date]) => date.endsWith('-26'));
		expect(closed?.[1]).toEqual({ closedMethods: ['shalom'] });
		await expect(page.getByTestId('calendar-summary')).toContainText('26 sin Shalom');
		expect(errors).toEqual([]);
	});
});

test.describe('Portada', () => {
	test('vista 16:9, límites de texto y guardar', async ({ page }) => {
		const { state } = await open(page);
		await menuTo(page, 'Portada');
		const preview = await page.getByTestId('cover-preview').boundingBox();
		expect(Math.abs((preview?.width ?? 0) / (preview?.height ?? 1) - 16 / 9)).toBeLessThan(0.01);
		await expect(page.getByTestId('hero-title')).toHaveAttribute('maxlength', '54');
		await expect(page.getByTestId('hero-subtitle')).toHaveAttribute('maxlength', '98');
		await page.getByTestId('hero-title').fill('');
		await expect(page.getByTestId('hero-save')).toBeDisabled();
		await page.getByTestId('hero-title').fill('Ramos eternos para regalar');
		await expect(page.getByTestId('cover-preview')).toContainText('Ramos eternos para regalar');
		await page.getByTestId('hero-save').click();
		await expect.poll(() => state.settingsWrites.length).toBe(1);
		expect(JSON.stringify(state.settingsWrites[0].data)).toContain('Ramos eternos para regalar');
	});
});

test.describe('Actividad', () => {
	test('con datos', async ({ page }) => {
		await open(page);
		await menuTo(page, 'Actividad');
		await expect(page.getByRole('heading', { name: 'Hola, Expresiones' })).toBeVisible();
		await expect(page.getByTestId('activity-views')).toContainText('124');
		await expect(page.getByTestId('activity-quotes').locator('.metric')).toHaveText('18');
		await expect(page.getByTestId('activity-quotes').locator('.bars > *')).toHaveCount(7);
		await expect(page.getByTestId('activity-missing')).toContainText('Papel celofán');
	});
	test('sin datos y con error se distinguen', async ({ page }) => {
		await open(page, { counts: [] });
		await menuTo(page, 'Actividad');
		await expect(page.getByTestId('activity-quotes').locator('.metric')).toHaveText('0');
		await expect(page.getByTestId('activity-error')).toHaveCount(0);
		await page.unrouteAll({ behavior: 'ignoreErrors' });
		const second = await open(page, { readError: true });
		await menuTo(page, 'Actividad');
		await expect(page.getByTestId('activity-error')).toBeVisible();
		expect(second.errors.filter((text) => !/actividad|commerce|500/i.test(text))).toEqual([]);
	});
});
