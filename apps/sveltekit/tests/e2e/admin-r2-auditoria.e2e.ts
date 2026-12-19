import { expect, test } from './fixtures';
import { mockSupabase, navigateAdmin, signIn } from './admin-mock';

test.describe('admin r2 · Historial y Actividad', () => {
	test('detalle: foco dentro, Escape y fondo cierran, etiquetas en español', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Auditoría');
		await expect(page.getByRole('heading', { name: 'Auditoría' })).toBeVisible();
		const first = page.getByTestId('audit-entry').first();
		await first.click();
		const dialog = page.getByRole('dialog', { name: /Actualizó/ });
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText('Precio base');
		await expect(dialog).toContainText('S/ 3.00');
		await expect(dialog).not.toContainText('base_price');
		expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true);
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(first).toBeFocused();
		await first.click();
		await page.mouse.click(4, 4);
		await expect(dialog).toBeHidden();
	});

	test('filtro sin resultados ofrece «Ver todos» y los botones llevan contadores', async ({ page }) => {
		await mockSupabase(page, {
			audit: [{ id: 1, occurred_at: '2026-12-16T01:00:00+00:00', actor_id: 'x', table_name: 'site_settings', row_id: 'public', action: 'update', before_data: { data: { whatsappNumber: '1' } }, after_data: { data: { whatsappNumber: '2' } } }]
		});
		await signIn(page);
		await navigateAdmin(page, 'Auditoría');
		await expect(page.getByRole('button', { name: 'Entrega 0' })).toBeVisible();
		await page.getByRole('button', { name: 'Entrega 0' }).click();
		await expect(page.getByTestId('audit-empty-filter')).toContainText('No hay cambios de este tipo');
		await page.getByRole('button', { name: 'Ver todos' }).click();
		await expect(page.getByTestId('audit-entry')).toHaveCount(1);
	});

	test('en celular no hay desborde horizontal y Actualizar es táctil', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Auditoría');
		const box = await page.getByRole('button', { name: 'Actualizar el historial' }).boundingBox();
		expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});

	test('actividad: «—» sin cotizaciones, ayuda y vistas y cotizaciones (diseño aprobado)', async ({ page }) => {
		await mockSupabase(page, { counts: [{ day: '2026-12-16', event: 'product_view', item_key: 'x-borrado', count: 1500 }] });
		await signIn(page);
		await navigateAdmin(page, 'Actividad');
		await expect(page.getByRole('heading', { level: 1, name: 'Hola, Expresiones' })).toBeVisible();
		await expect(page.getByTestId('activity-quotes').locator('.metric')).toHaveText('0');
		await expect(page.getByTestId('activity-views')).toContainText('Producto eliminado');
		await expect(page.getByTestId('activity-views')).toContainText('1500');
		await expect(page.getByTestId('activity-missing')).toBeVisible();
	});
});
