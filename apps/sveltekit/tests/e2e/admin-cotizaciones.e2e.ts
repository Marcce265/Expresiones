import { expect, test } from './fixtures';
import { demoQuotes, mockSupabase } from './admin-mock';

/** Cotizaciones verificadas en el admin. Supabase va simulado: nada se escribe en la base real. */
const open = async (page: import('@playwright/test').Page, options: Parameters<typeof mockSupabase>[1] = {}) => {
	const state = await mockSupabase(page, { startAal2: true, quotes: demoQuotes(), ...options });
	await page.goto('/admin');
	await page.getByTestId('nav-quotes').click();
	await expect(page.getByRole('heading', { level: 1, name: 'Cotizaciones' })).toBeVisible();
	return state;
};

test.describe('admin · Cotizaciones', () => {
	test('la barra inferior trae Cotizaciones y cabe a 360 px', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await open(page);
		const names = await page.locator('.dock-nav > button, .dock-nav .menu-button').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
		expect(names).toEqual(['Catálogo', 'Cotizaciones', 'Entregas', 'Menú']);
		await expect(page.getByTestId('nav-quotes')).toHaveAttribute('aria-current', 'page');
		const box = await page.getByTestId('admin-nav').boundingBox();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(360);
		expect(Math.abs(box!.x + box!.width / 2 - 180)).toBeLessThan(2);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});

	test('lista: pendientes por omisión, filtros con número y miniaturas', async ({ page }) => {
		const state = await open(page);
		const rows = page.getByTestId('quote-row');
		await expect(rows).toHaveCount(2);
		await expect(rows.first()).toContainText('COT-K7M2-9QXA');
		await expect(rows.first()).toContainText('Rosa de Ejemplo Quispe');
		// Entre las 12 y las 2 de la madrugada, hace dos horas todavía era ayer.
		await expect(rows.first()).toContainText(/hace 2 horas|ayer 2[23]:\d\d/);
		await expect(rows.first()).toContainText('S/ 166.00');
		await expect(rows.first()).toContainText('2 productos');
		await expect(rows.first()).toContainText('Pendiente');
		await expect(rows.nth(1)).toContainText('ayer 18:40');
		await expect(rows.first().locator('.quote-thumb')).toHaveCount(2);
		await expect(page.getByTestId('quote-filter-pendiente')).toContainText('2');
		await expect(page.getByTestId('quote-filter-todas')).toContainText('5');
		await page.getByTestId('quote-filter-confirmada').click();
		await expect(rows).toHaveCount(1);
		await expect(rows.first()).toContainText('6 productos');
		await expect(rows.first().locator('.quote-thumb')).toHaveCount(3);
		await expect(rows.first().locator('.quote-more')).toHaveText('+3');
		await page.getByTestId('quote-filter-entregada').click();
		await expect(rows).toHaveCount(1);
		await page.getByTestId('quote-filter-cancelada').click();
		await expect(rows).toHaveCount(1);
		await page.getByTestId('quote-filter-todas').click();
		await expect(rows).toHaveCount(5);
		expect(state.quoteReads.some((query) => query.includes('status=eq.confirmada'))).toBe(true);
	});

	test('buscar un código con espacios y minúsculas abre el detalle verificado', async ({ page }) => {
		await open(page);
		await page.getByTestId('quote-code-input').fill('  cot p4rt hw83 ');
		await page.getByTestId('quote-search').click();
		const detail = page.getByTestId('quote-detail');
		await expect(detail).toBeVisible();
		await expect(page.getByTestId('quote-code')).toHaveText('COT-P4RT-HW83');
		await expect(page.getByTestId('quote-stamp')).toContainText('Cotización verificada · guardada por la tienda el');
		await expect(page.getByTestId('quote-warning')).toHaveText('Si el mensaje de WhatsApp dice algo distinto, vale lo que ves aquí.');
		// Perlas: foto, color, código, presentación, cuenta y total.
		const lines = page.getByTestId('quote-line');
		await expect(lines).toHaveCount(2);
		await expect(page.getByTestId('quote-group')).toContainText('PERLAS DECORATIVAS');
		await expect(lines.first()).toContainText('DORADO');
		await expect(lines.first()).toContainText('CAT-128');
		await expect(lines.first()).toContainText('Paquete (100 unidades)');
		await expect(lines.first()).toContainText('3 × S/ 3.00 c/u');
		await expect(lines.first()).toContainText('S/ 9.00');
		await expect(lines.first().locator('.quote-swatch')).toBeVisible();
		await expect(lines.first().locator('img')).toHaveAttribute('src', /storage\/v1\/object\/public\/catalog\/images\/a2643ef7/);
		// Totales con transporte de Shalom.
		const totals = page.getByTestId('quote-totals');
		await expect(totals).toContainText('Subtotal');
		await expect(totals).toContainText('S/ 15.00');
		await expect(totals).toContainText('Transporte y embalaje');
		await expect(totals).toContainText('S/ 5.00');
		await expect(page.getByTestId('quote-total')).toHaveText('S/ 20.00');
		// Cliente y entrega.
		await expect(detail).toContainText('Lucía de Ejemplo Mamani');
		await expect(detail).toContainText('00000022');
		await expect(page.getByTestId('quote-whatsapp')).toHaveAttribute('href', /^https:\/\/wa\.me\/51900000022\?text=/);
		await expect(page.getByTestId('quote-call')).toHaveAttribute('href', 'tel:900000022');
		await expect(page.getByTestId('quote-delivery')).toContainText('Envío por Shalom');
		await expect(page.getByTestId('quote-delivery')).toContainText('Arequipa, Arequipa');
		await expect(page.getByTestId('quote-delivery')).toContainText('SHALOM AREQUIPA');
		await expect(page.getByTestId('quote-map')).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=-16.4,-71.53');
		await expect(page.getByTestId('quote-delivery')).toContainText('que no vayan sueltas');
	});

	test('un código que no existe o está mal escrito se explica', async ({ page }) => {
		await open(page);
		const message = page.getByTestId('quote-search-message');
		await page.getByTestId('quote-code-input').fill('COT-AAAA-BBBB');
		await page.getByTestId('quote-search').click();
		await expect(message).toHaveText('No encontramos ese código. Pídele al cliente que lo revise; si no aparece, la cotización no salió de la tienda.');
		await expect(page.getByTestId('quote-detail')).toHaveCount(0);
		await page.getByTestId('quote-code-input').fill('COT-10OL-ABCD');
		await page.getByTestId('quote-search').click();
		await expect(message).toContainText('no tiene el formato correcto');
		await page.getByTestId('quote-code-input').fill('');
		await page.getByTestId('quote-search').click();
		await expect(message).toContainText('Escribe el código');
	});

	test('el detalle agrupa por producto, muestra el precio por mayor y amplía la foto', async ({ page }) => {
		await open(page);
		await page.getByTestId('quote-row').first().click();
		const groups = page.getByTestId('quote-group');
		await expect(groups).toHaveCount(2);
		await expect(groups.first()).toContainText('LIMPIAPIPAS PREMIUM');
		await expect(groups.first()).toContainText('2 opciones');
		await expect(groups.first().getByTestId('quote-line')).toHaveCount(2);
		await expect(groups.first()).toContainText('VERDE MILITAR');
		await expect(groups.first()).toContainText('Precio por mayor · DESDE 12');
		await expect(groups.first()).toContainText('12 × S/ 4.50 c/u');
		await expect(page.getByTestId('quote-delivery')).toContainText('Recojo en tienda');
		await expect(page.getByTestId('quote-delivery')).toContainText('10:00 a 12:00');
		await expect(page.getByTestId('quote-delivery')).toContainText(/(lunes|martes|miércoles|jueves|viernes|sábado|domingo) \d{1,2} de \w+ de \d{4}/);
		await expect(page.getByTestId('quote-totals')).toContainText('Recojo en tienda');
		await expect(page.getByTestId('quote-total')).toHaveText('S/ 166.00');
		// Foto grande
		await page.getByTestId('quote-photo').first().click();
		const light = page.getByTestId('quote-lightbox');
		await expect(light).toBeVisible();
		await expect(light).toContainText('LIMPIAPIPAS PREMIUM');
		await expect(light.locator('img')).toHaveAttribute('src', /variants\/1793751481979000/);
		await page.keyboard.press('Escape');
		await expect(light).toHaveCount(0);
		await expect(page.getByTestId('quote-detail')).toBeVisible();
	});

	test('cotización grande: 6 productos y personalización', async ({ page }) => {
		await open(page);
		await page.getByTestId('quote-filter-confirmada').click();
		await page.getByTestId('quote-row').first().click();
		await expect(page.getByTestId('quote-group')).toHaveCount(6);
		await expect(page.getByTestId('quote-line')).toHaveCount(8);
		await expect(page.getByTestId('quote-detail')).toContainText('Detalle: Con una perla en el centro');
		await expect(page.getByTestId('quote-note')).toHaveValue('Pagó el adelanto (dato de ejemplo).');
		await expect(page.getByTestId('quote-detail')).toContainText('Pasaré con una caja grande');
	});

	test('cambiar el estado: confirmar, entregar, cancelar con pregunta y volver a pendiente', async ({ page }) => {
		const state = await open(page);
		await page.getByTestId('quote-row').first().click();
		await expect(page.getByTestId('quote-status')).toHaveText('Pendiente');
		await expect(page.getByTestId('quote-action-pendiente')).toHaveCount(0);

		await page.getByTestId('quote-note').fill('Hablé con la clienta.');
		await page.getByTestId('quote-action-confirmada').click();
		await expect(page.getByTestId('quote-status')).toHaveText('Confirmada');
		expect(state.quoteWrites).toHaveLength(1);
		expect(state.quoteWrites[0].id).toBe('quote-0001');
		expect(Object.keys(state.quoteWrites[0].body).sort()).toEqual(['status', 'status_changed_at', 'status_note']);
		expect(state.quoteWrites[0].body).toMatchObject({ status: 'confirmada', status_note: 'Hablé con la clienta.' });
		expect(typeof state.quoteWrites[0].body['status_changed_at']).toBe('string');
		await expect(page.getByTestId('quote-action-confirmada')).toHaveCount(0);

		await page.getByTestId('quote-action-entregada').click();
		await expect(page.getByTestId('quote-status')).toHaveText('Entregada');

		// Cancelar pide confirmación; «No, volver» no guarda.
		await page.getByTestId('quote-action-cancelada').click();
		await expect(page.getByTestId('confirm-dialog')).toContainText('¿Cancelar esta cotización?');
		await page.getByRole('button', { name: 'No, volver' }).click();
		expect(state.quoteWrites).toHaveLength(2);
		await page.getByTestId('quote-action-cancelada').click();
		await page.getByRole('button', { name: 'Sí, cancelar' }).click();
		await expect(page.getByTestId('quote-status')).toHaveText('Cancelada');
		expect(state.quoteWrites).toHaveLength(3);

		await page.getByTestId('quote-action-pendiente').click();
		await expect(page.getByTestId('quote-status')).toHaveText('Pendiente');
		expect(state.quoteWrites[3].body).toMatchObject({ status: 'pendiente' });

		// Al cerrar, la lista y los números reflejan el cambio (sigue pendiente: 2).
		await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
		await expect(page.getByTestId('quote-row')).toHaveCount(2);
		await page.getByTestId('quote-row').first().click();
		await page.getByTestId('quote-action-confirmada').click();
		await expect(page.getByTestId('quote-status')).toHaveText('Confirmada');
		await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
		await expect(page.getByTestId('quote-row')).toHaveCount(1); // salió de Pendientes
		await expect(page.getByTestId('quote-filter-pendiente')).toContainText('1');
		await expect(page.getByTestId('quote-filter-confirmada')).toContainText('2');
	});

	test('notas con signos prohibidos no se guardan; un error al guardar se explica', async ({ page }) => {
		const state = await open(page, { quoteWriteError: true });
		await page.getByTestId('quote-row').first().click();
		await page.getByTestId('quote-note').fill('hola <b>');
		await page.getByTestId('quote-action-confirmada').click();
		await expect(page.getByTestId('quote-error')).toContainText('< > { }');
		expect(state.quoteWrites).toHaveLength(0);
		await page.getByTestId('quote-note').fill('');
		await page.getByTestId('quote-action-confirmada').click();
		await expect(page.getByTestId('quote-error')).toContainText('No se pudo guardar el estado');
		await expect(page.getByTestId('quote-status')).toHaveText('Pendiente');
	});

	test('«Ver más» carga la siguiente página de 50', async ({ page }) => {
		const base = demoQuotes()[0];
		const many = Array.from({ length: 55 }, (_, i) => ({ ...base, id: `many-${i}`, code: `COT-AAAA-${String(i).padStart(4, '2')}`, created_at: new Date(Date.now() - i * 60_000).toISOString() }));
		const state = await open(page, { quotes: many });
		await expect(page.getByTestId('quote-row')).toHaveCount(50);
		await page.getByTestId('quotes-more').click();
		await expect(page.getByTestId('quote-row')).toHaveCount(55);
		await expect(page.getByTestId('quotes-more')).toHaveCount(0);
		expect(state.quoteReads.some((query) => query.includes('offset=50'))).toBe(true);
	});

	test('sin cotizaciones y con error de lectura', async ({ page }) => {
		await open(page, { quotes: [] });
		await expect(page.getByTestId('quotes-empty')).toContainText('Aún no hay cotizaciones');
	});
	test('error de lectura con botón para reintentar', async ({ page }) => {
		await mockSupabase(page, { startAal2: true, quoteReadError: true });
		await page.goto('/admin#cotizaciones');
		await expect(page.getByTestId('quotes-error')).toContainText('No se pudieron cargar las cotizaciones');
		await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
	});

	test('en celular el detalle es una hoja que no desborda', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await open(page);
		await expect(page.getByTestId('quote-row').first()).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		await page.getByTestId('quote-row').first().click();
		const detail = page.getByTestId('quote-detail');
		await expect(detail).toBeVisible();
		const box = await detail.boundingBox();
		expect(box!.width).toBeLessThanOrEqual(360);
		expect(await page.getByTestId('quote-scroll').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
		for (const testid of ['quote-copy', 'quote-whatsapp', 'quote-call', 'quote-action-confirmada']) {
			const target = await page.getByTestId(testid).boundingBox();
			expect(target!.height).toBeGreaterThanOrEqual(44);
		}
	});
});
