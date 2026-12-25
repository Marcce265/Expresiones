import { expect, test } from './fixtures';
import { mockSupabase, signIn, navigateAdmin, openFullEditor } from './admin-mock';

/** Admin v2: comprobaciones de diseño pedidas por la dueña (Supabase simulado). */
const availability = {
	timezone: 'America/Lima',
	horizonDays: 120,
	overridesByDate: {},
	pickupTimeSlots: ['12:00 - 13:00'],
	deliveryWeekdays: { pickup: [3, 7], shalom: [1, 2, 3, 4, 5, 6, 7] },
	pickupTimeSlotsByWeekday: { '3': ['12:00 - 13:00', '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00'], '7': ['12:00 - 13:00', '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00'] },
	weeklyCapacityPoints: { '1': 24 }
};

for (const width of [360, 390]) {
	test(`horarios de atención con dos tramos: el día no se monta sobre la hora (${width} px)`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await mockSupabase(page, { availability });
		await signIn(page);
		await expect(page.getByTestId('admin-loading')).toHaveCount(0, { timeout: 10_000 });
		await navigateAdmin(page, 'Entrega y formulario');
		for (const row of await page.getByTestId('pickup-hours-row').all()) {
			const day = (await row.locator('p').boundingBox())!;
			const button = (await row.getByRole('button').boundingBox())!;
			const overlap = day.x + day.width > button.x && day.y + day.height > button.y && button.y + button.height > day.y;
			expect(overlap).toBe(false);
		}
	});
}

test('tarjeta del catálogo: foto cuadrada arriba, nombre y precio debajo, sin aviso en los disponibles', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await mockSupabase(page);
	await signIn(page);
	await expect(page.getByTestId('admin-loading')).toHaveCount(0, { timeout: 10_000 });
	await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
	const card = page.locator('[data-testid="admin-product-card"]').first();
	await expect(card).toBeVisible();
	const photo = (await card.locator('.im').boundingBox())!;
	const name = (await card.locator('h3').boundingBox())!;
	const price = (await card.getByTestId('admin-product-price').boundingBox())!;
	// Ficha viva: igual que en la muestra aprobada, foto, nombre y precio.
	expect(Math.abs(photo.width - photo.height)).toBeLessThan(1);
	expect(name.y).toBeGreaterThanOrEqual(photo.y + photo.height);
	expect(price.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
	// Solo llevan aviso los agotados y los ocultos; «Destacado» ya no existe.
	await expect(card.getByTestId('admin-product-badges')).toHaveCount(0);
	await page.getByRole('button', { name: 'Filtrar por estado' }).click();
	await expect(page.getByTestId('admin-filters').locator('.chip')).toHaveText([/^Todos/, /^Agotados/, /^Ocultos/, /^Disponibles/]);
});

test('disponibilidad de una variante: «Disponible» se envía al guardar y la familia pasa a disponible', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 900 });
	const state = await mockSupabase(page);
	await signIn(page);
	await expect(page.getByTestId('admin-loading')).toHaveCount(0, { timeout: 10_000 });
	await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
	// El diseño aprobado solo tiene Disponible/Agotado: se prueba con una variante agotada (CINTA TORNASOL · BLANCO).
	await openFullEditor(page, /^Editar CINTA TORNASOL/i);
	await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
	const tile = page.getByTestId('variant-tile').first();
	await expect(tile.getByTestId('variant-name')).toHaveValue(/blanco/i);
	await tile.getByTestId('variant-status').getByRole('button', { name: 'Disponible', exact: true }).click();
	await page.getByTestId('save-product').click();
	await expect.poll(() => state.saves.length).toBe(1);
	const saved = state.saves[0] as { stockStatus: string; variants: { id: string; stockStatus: string }[] };
	expect(saved.variants[0].stockStatus).toBe('in_stock');
	expect(saved.stockStatus).toBe('in_stock');
});
