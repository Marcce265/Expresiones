import { expect, test } from './fixtures';
import { mockSupabase, signIn } from './admin-mock';

test.use({ viewport: { width: 390, height: 844 } });

async function openEditor(page: import('@playwright/test').Page, name: string) {
	await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
	await page.getByRole('button', { name: `Editar ${name}` }).click();
	await expect(page.getByTestId('product-editor')).toBeVisible();
}

test.describe('editor de productos · ronda 2', () => {
	test('EDI-01: el editor es un diálogo con foco dentro y Escape pregunta antes de descartar', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		const editor = page.getByRole('dialog', { name: 'LIMPIAPIPAS PREMIUM' });
		await expect(editor).toBeVisible();
		await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-testid="product-editor"]'))).toBe(true);
		await page.getByTestId('product-name').fill('cambio');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('alertdialog', { name: '¿Descartar los cambios?' })).toBeVisible();
		await page.getByRole('button', { name: 'Seguir editando' }).click();
		await expect(page.getByTestId('product-editor')).toBeVisible();
	});

	test('EDI-03: el error de foto queda a la vista', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('image-input').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('no es una imagen') });
		await expect(page.getByTestId('editor-error')).toBeInViewport();
	});

	test('EDI-04: no se puede dejar un producto por paquetes sin presentaciones publicadas', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'ALAMBRE FLORAL');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Precios' }).click();
		const rows = page.getByTestId('presentation-row');
		const count = await rows.count();
		expect(count).toBeGreaterThan(0);
		const remove = rows.first().getByRole('button', { name: /Quitar presentación/ });
		const hide = rows.first().getByRole('button', { name: /Ocultar presentación/ });
		if (count === 1) {
			// La única presentación publicada no se puede quitar ni ocultar.
			await expect(remove).toBeDisabled();
			await expect(hide).toBeDisabled();
		} else {
			await remove.click();
			await expect(page.getByRole('alertdialog', { name: '¿Quitar la presentación?' })).toBeVisible();
			await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Cancelar' }).click();
			await expect(rows).toHaveCount(count);
		}
	});

	test('EDI-05: la foto de una variante se arrastra para reordenar', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
		const tiles = page.getByTestId('variant-tile');
		const first = await tiles.first().getAttribute('data-slug');
		const second = await tiles.nth(1).getAttribute('data-slug');
		await tiles.first().locator('.thumb').dragTo(tiles.nth(1));
		await expect(tiles.nth(1)).toHaveAttribute('data-slug', first!);
		await expect(tiles.first()).toHaveAttribute('data-slug', second!);
	});

	test('EDI-05 (teclado): Alt+↑/↓ sobre la foto mueve la variante y conserva el foco', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
		const names = page.getByTestId('variant-name');
		const first = await names.nth(0).inputValue();
		const second = await names.nth(1).inputValue();
		await page.getByTestId('variant-tile').first().locator('.thumb').focus();
		await page.keyboard.press('Alt+ArrowDown');
		await expect(names.nth(0)).toHaveValue(second);
		await expect(names.nth(1)).toHaveValue(first);
		await expect(page.getByTestId('variant-tile').nth(1).locator('.thumb')).toBeFocused();
		await page.keyboard.press('Alt+ArrowUp');
		await expect(names.nth(0)).toHaveValue(first);
		await expect(page.getByTestId('save-hint')).toHaveText('Sin cambios');
	});

	test('EDI-13: Agregar variante deja el foco en el nombre de la nueva', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
		const tiles = page.getByTestId('variant-tile');
		const count = await tiles.count();
		await page.getByTestId('add-variant').click();
		await expect(tiles).toHaveCount(count + 1);
		await expect(tiles.last().getByTestId('variant-name')).toBeFocused();
	});

	test('EDI-07: el botón de recarga avisa que descarta los cambios', async ({ page }) => {
		await mockSupabase(page, { saveError: { code: '40001', message: 'x' } });
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('product-name').fill('otro nombre');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('editor-reload')).toHaveText('Descartar mis cambios y recargar');
	});

	test('EDI-12: «Consultar» ya no es una cuarta opción; solo Disponible/Agotado', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'CINTA ETERNAL LOVE');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
		const status = page.getByTestId('variant-status').first();
		await expect(status.getByRole('button')).toHaveText(['Disponible', 'Agotado']);
		await expect(status.getByRole('button', { name: 'Consultar' })).toHaveCount(0);
		await expect(status.getByRole('button', { name: 'Disponible' })).toHaveAttribute('aria-pressed', 'true');
	});

	test('EDI-02: guardar sin tocar la disponibilidad conserva check_availability', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'TIZA DIFUMINADOR');
		// Sin cambios, Guardar está desactivado: se edita otro dato y se guarda.
		await expect(page.getByTestId('save-product')).toBeDisabled();
		await page.getByTestId('product-color').fill('Color de prueba');
		await page.getByTestId('save-product').click();
		await expect.poll(() => state.saves.length).toBe(1);
		expect((state.saves[0] as { stockStatus: string }).stockStatus).toBe('check_availability');
	});
});
