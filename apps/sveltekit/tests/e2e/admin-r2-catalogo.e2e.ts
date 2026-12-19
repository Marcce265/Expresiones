import { expect, test } from './fixtures';
import { mockSupabase, signIn } from './admin-mock';

test.describe('catálogo del admin · ronda 2', () => {
	test.use({ viewport: { width: 360, height: 800 } });

	async function openCatalog(page: import('@playwright/test').Page) {
		await mockSupabase(page);
		await signIn(page);
		await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
		await expect(page.getByTestId('admin-product-card').first()).toBeVisible();
	}

	test('CAT-02/03: el buscador no reescribe lo tecleado y ignora tildes', async ({ page }) => {
		await openCatalog(page);
		const input = page.getByLabel('Buscar por nombre, color o código');
		await input.fill('Cinta ');
		await page.waitForTimeout(500);
		await expect(input).toHaveValue('Cinta ');
		await input.pressSequentially('sat');
		await expect(input).toHaveValue('Cinta sat');
		await input.fill('acrilico');
		await page.waitForTimeout(500);
		await expect(page.getByTestId('admin-product-card').first()).toBeVisible();
	});

	test('CAT-01: «Desde» va en su línea y el importe nunca se corta', async ({ page }) => {
		await openCatalog(page);
		const prices = page.getByTestId('admin-product-price');
		const count = await prices.count();
		for (let i = 0; i < count; i++) {
			const box = await prices.nth(i).evaluate((el) => ({ over: el.scrollWidth > el.clientWidth, text: el.textContent ?? '' }));
			expect(box.over).toBe(false);
			expect(box.text).toMatch(/S\/\s?\d/);
		}
	});

	test('CAT-08/09: mover con flechas conserva el foco y anuncia la posición', async ({ page }) => {
		await openCatalog(page);
		await page.getByTestId('module-header').getByRole('button', { name: 'Reordenar' }).click();
		const dialog = page.getByTestId('admin-reorder-dialog');
		const down = dialog.getByRole('button', { name: /^Bajar / }).first();
		const name = (await down.getAttribute('aria-label'))!.replace(/^Bajar /, '');
		await down.click();
		await expect(page.getByTestId('admin-reorder-dialog-status')).toContainText('movido a la posición 2');
		await expect(dialog.getByRole('button', { name: `Bajar ${name}` })).toBeFocused();
	});

	test('CAT-08/09 (equivalente): el diálogo mueve con Subir/Bajar y no cambia el orden hasta guardar', async ({ page }) => {
		await openCatalog(page);
		const before = await page.locator('.grid article').first().getAttribute('data-slug');
		await page.getByTestId('module-header').getByRole('button', { name: 'Reordenar' }).click();
		const dialog = page.getByTestId('admin-reorder-dialog');
		await expect(dialog).toBeVisible();
		await dialog.getByRole('button', { name: /^Bajar / }).first().click();
		// Cerrar sin guardar descarta el movimiento.
		await dialog.getByRole('button', { name: 'Cerrar' }).click();
		await expect(dialog).toBeHidden();
		await expect(page.locator('.grid article').first()).toHaveAttribute('data-slug', before!);
	});

	test('CAT-15/16: Reordenar abre su diálogo; con foco el buscador muestra anillo', async ({ page }) => {
		await openCatalog(page);
		const input = page.getByLabel('Buscar por nombre, color o código');
		await input.focus();
		const ring = await input.evaluate((el) => getComputedStyle(el.parentElement!).boxShadow);
		expect(ring).not.toBe('none');
		await page.getByTestId('module-header').getByRole('button', { name: 'Reordenar' }).click();
		await expect(page.getByTestId('admin-reorder-dialog')).toBeVisible();
	});

	test('CAT-13: reordenar no cambia el tamaño de las tarjetas', async ({ page }) => {
		await openCatalog(page);
		const card = page.getByTestId('admin-product-card').first();
		const before = await card.boundingBox();
		await page.getByTestId('module-header').getByRole('button', { name: 'Reordenar' }).click();
		await page.getByTestId('admin-reorder-dialog').getByRole('button', { name: 'Cerrar' }).click();
		const after = await card.boundingBox();
		expect(after!.width).toBeCloseTo(before!.width, 0);
	});
});
