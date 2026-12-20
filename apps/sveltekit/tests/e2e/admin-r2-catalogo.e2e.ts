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

	const toggle = (page: import('@playwright/test').Page) => page.getByTestId('module-header').getByRole('button', { name: /^(Reordenar|Listo)$/ });

	test('CAT-08/09: mover con flechas conserva el foco, anuncia la posición y guarda solo', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
		await expect(page.getByTestId('admin-product-card').first()).toBeVisible();
		await toggle(page).click();
		const grid = page.locator('.grid');
		const down = grid.getByRole('button', { name: /^Bajar / }).first();
		const name = (await down.getAttribute('aria-label'))!.replace(/^Bajar /, '');
		await down.click();
		await expect(page.getByTestId('admin-reorder-status')).toContainText('movido a la posición 2');
		await expect(grid.getByRole('button', { name: `Bajar ${name}` })).toBeFocused();
		await expect.poll(() => state.reorders.length).toBe(1);
		await expect(page.getByTestId('admin-reorder-saving')).toHaveText('Orden guardado');
		await expect(page.getByTestId('admin-reorder-status')).toContainText('Orden guardado');
	});

	test('Subir está deshabilitado en el primero y Bajar en el último; las flechas miden al menos 44 px de área', async ({ page }) => {
		await openCatalog(page);
		await toggle(page).click();
		const cards = page.getByTestId('admin-product-card');
		await expect(cards.first().getByRole('button', { name: /^Subir / })).toBeDisabled();
		await expect(cards.last().getByRole('button', { name: /^Bajar / })).toBeDisabled();
		const area = await cards.first().getByRole('button', { name: /^Bajar / }).evaluate((el) => {
			const after = getComputedStyle(el, '::after');
			const box = el.getBoundingClientRect();
			return { w: box.width - parseFloat(after.left || '0') - parseFloat(after.right || '0'), h: box.height - parseFloat(after.top || '0') - parseFloat(after.bottom || '0') };
		});
		expect(area.w).toBeGreaterThanOrEqual(44);
		expect(area.h).toBeGreaterThanOrEqual(36);
	});

	test('entrar y salir del modo: Reordenar pasa a Listo, la búsqueda se limpia y desactiva', async ({ page }) => {
		await openCatalog(page);
		const input = page.getByLabel('Buscar por nombre, color o código');
		await input.fill('cinta');
		await toggle(page).click();
		await expect(page.getByRole('button', { name: 'Listo' })).toBeVisible();
		await expect(input).toBeDisabled();
		await expect(input).toHaveValue('');
		await expect(input).toHaveAttribute('placeholder', 'Búsqueda desactivada mientras reordenas');
		await expect(page.getByTestId('admin-reorder-grip').first()).toHaveAttribute('title', /Arrastra para reordenar|Mantén presionado y arrastra/);
		await expect(page.getByRole('button', { name: /^Editar / })).toHaveCount(0);
		await page.getByRole('button', { name: 'Listo' }).click();
		await expect(page.getByRole('button', { name: 'Reordenar' })).toBeVisible();
		await expect(input).toBeEnabled();
		await expect(page.getByTestId('admin-reorder-note')).toHaveCount(0);
	});

	test('cambiar de categoría sale del modo reordenar', async ({ page }) => {
		await openCatalog(page);
		await toggle(page).click();
		await page.locator('.category').getByRole('button', { name: 'Papel coreano' }).click();
		await expect(page.getByTestId('admin-reorder-note')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Reordenar' })).toBeVisible();
	});

	test('CAT-15/16: con foco el buscador muestra anillo', async ({ page }) => {
		await openCatalog(page);
		const input = page.getByLabel('Buscar por nombre, color o código');
		await input.focus();
		const ring = await input.evaluate((el) => getComputedStyle(el.parentElement!).boxShadow);
		expect(ring).not.toBe('none');
	});

	test('CAT-13: entrar en reordenar no cambia el tamaño de las tarjetas', async ({ page }) => {
		await openCatalog(page);
		const card = page.getByTestId('admin-product-card').first();
		const before = await card.boundingBox();
		await toggle(page).click();
		const after = await card.boundingBox();
		expect(after!.width).toBeCloseTo(before!.width, 0);
		expect(after!.height).toBeCloseTo(before!.height, 0);
	});
});
