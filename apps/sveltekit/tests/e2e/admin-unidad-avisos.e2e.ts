import { expect, test } from './fixtures';
import { mockSupabase, signIn } from './admin-mock';

async function openEditor(page: import('@playwright/test').Page, name: string) {
	await page.locator('.dock-nav button[aria-label="Catálogo"], [data-testid="admin-nav"] button[aria-label="Catálogo"]').first().click();
	await page.getByRole('button', { name: `Editar ${name}` }).click();
	await expect(page.getByTestId('product-editor')).toBeVisible();
	await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Precios' }).click();
}

test.describe('unidad de venta y avisos del admin', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('la unidad refleja lo guardado: CORONITA es «unidad», no «paquete»', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'CORONITA 3CM DORADA');
		await expect(page.getByTestId('product-unit')).toHaveValue('UNIDAD');
		await expect(page.getByTestId('unit-first-row')).toHaveText('1 unidad');
		await expect(page.getByTestId('unit-kicker')).toHaveText('Por unidad');
	});

	test('cambiar a Kilo y guardar envía KILO; las filas dicen «kilos»', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await expect(page.getByTestId('product-unit')).toHaveValue('PAQUETE');
		await page.getByTestId('product-unit').selectOption('KILO');
		await expect(page.getByTestId('unit-first-row')).toHaveText('1 kilo');
		await page.getByRole('button', { name: 'Agregar cantidad' }).click();
		await expect(page.getByTestId('unit-many').last()).toHaveText('kilos');
		await page.getByTestId('tier-quantity').last().fill('777');
		await page.getByTestId('tier-price').last().fill('3.50');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves).toHaveLength(1);
		expect(state.saves[0]).toMatchObject({ unitLabel: 'KILO' });
	});

	test('«Otra…» pide un texto y valida', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'CORONITA 3CM DORADA');
		await page.getByTestId('product-unit').selectOption({ label: 'Otra…' });
		await page.getByTestId('product-unit-custom').fill('<b>');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeVisible();
		expect(state.saves).toHaveLength(0);
		await page.getByTestId('product-unit-custom').fill('Bolsa');
		await expect(page.getByTestId('unit-first-row')).toHaveText('1 bolsa');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves[0]).toMatchObject({ unitLabel: 'BOLSA' });
	});

	test('sin tocar la unidad guarda lo mismo que había («rollo» en minúscula)', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'Cinta organza con perlas');
		await expect(page.getByTestId('product-unit')).toHaveValue('ROLLO');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Datos' }).click();
		await page.getByTestId('product-description').fill('Texto nuevo');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves[0]).toMatchObject({ unitLabel: 'rollo' });
	});

	test('el aviso sale arriba y a todo lo ancho en celular', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('product-unit').selectOption('KILO');
		await page.getByTestId('save-product').click();
		const notice = page.getByTestId('notice');
		await expect(notice).toContainText('Producto actualizado.');
		const box = (await notice.boundingBox())!;
		expect(box.y).toBeLessThan(30);
		expect(box.x).toBeLessThan(20);
		expect(box.x + box.width).toBeGreaterThan(390 - 20);
		await expect(notice).toHaveCSS('background-color', /rgb\(\d+, \d+, \d+\)/);
		await expect(notice).toHaveCount(1);
		await expect(notice).toBeHidden({ timeout: 8000 });
	});
});

test.describe('avisos del admin en escritorio', () => {
	test.use({ viewport: { width: 1366, height: 768 } });

	test('el aviso sale arriba a la derecha, máx. 380 px', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('product-unit').selectOption('KILO');
		await page.getByTestId('save-product').click();
		const notice = page.getByTestId('notice');
		await expect(notice).toContainText('Producto actualizado.');
		await expect(notice).toHaveAttribute('data-tone', 'success');
		const box = (await notice.boundingBox())!;
		expect(box.y).toBeLessThan(30);
		expect(box.width).toBeLessThanOrEqual(381);
		expect(1366 - (box.x + box.width)).toBeLessThan(20);
		expect(box.x).toBeGreaterThan(1366 - 400);
	});
});

test.describe('precarga del admin', () => {
	test('la precarga completa dura menos de 2,5 s', async ({ page }) => {
		await mockSupabase(page);
		await page.goto('/admin?carga=1');
		await expect(page.getByTestId('admin-loading')).toBeVisible();
		const start = Date.now();
		await expect(page.getByTestId('admin-loading')).toHaveCount(0, { timeout: 4000 });
		expect(Date.now() - start).toBeLessThan(2400);
	});
});
