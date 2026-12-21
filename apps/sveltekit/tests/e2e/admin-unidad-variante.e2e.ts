import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';
import { mockSupabase, signIn } from './admin-mock';

const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8'));
const limpiapipas = snapshot.families.find((family: { slug: string }) => family.slug === 'limpiapipas-premium-8mm');

async function openEditor(page: import('@playwright/test').Page, name: string, tab: string) {
	await page.locator('.dock-nav button[aria-label="Catálogo"], [data-testid="admin-nav"] button[aria-label="Catálogo"]').first().click();
	await page.getByRole('button', { name: `Editar ${name}` }).click();
	await expect(page.getByTestId('product-editor')).toBeVisible();
	await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: tab }).click();
}

test.describe('unidad de venta por variante', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('cambiar una variante a Kilo envía saleUnit solo en esa variante', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM', 'Variantes');
		const selects = page.getByTestId('variant-unit');
		await expect(selects.first()).toHaveValue('');
		await expect(selects.first().locator('option').first()).toHaveText('Igual que el producto (Paquete)');
		await selects.first().selectOption('KILO');
		await expect(page.getByTestId('variant-unit-note').first()).toHaveText('Usa los precios del producto por kilo; revisa que sean correctos.');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		const variants = state.saves[0]!.variants as Record<string, unknown>[];
		expect(variants[0]).toMatchObject({ saleUnit: 'KILO' });
		for (const other of variants.slice(1)) expect('saleUnit' in other).toBe(false);
	});

	test('volver a «Igual que el producto» envía null', async ({ page }) => {
		const variants = snapshot.variants.map((variant: { family_id: string }, index: number) =>
			variant.family_id === limpiapipas.id && index === snapshot.variants.findIndex((row: { family_id: string }) => row.family_id === limpiapipas.id)
				? { ...variant, sale_unit: 'kilo' }
				: variant
		);
		const state = await mockSupabase(page, { variants });
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM', 'Variantes');
		const first = page.getByTestId('variant-unit').first();
		await expect(first).toHaveValue('KILO');
		// Sin tocar nada no se envía la clave.
		await page.getByTestId('variant-visible').nth(1).click();
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect('saleUnit' in (state.saves[0]!.variants as Record<string, unknown>[])[0]!).toBe(false);
		// Volver a heredar manda null.
		await openEditor(page, 'LIMPIAPIPAS PREMIUM', 'Variantes');
		await page.getByTestId('variant-unit').first().selectOption('');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect((state.saves[1]!.variants as Record<string, unknown>[])[0]).toMatchObject({ saleUnit: null });
	});

	test('«Otra…» en una variante valida el texto', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM', 'Variantes');
		await page.getByTestId('variant-unit').first().selectOption({ label: 'Otra…' });
		await page.getByTestId('variant-unit-custom').fill('<b>');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeVisible();
		expect(state.saves).toHaveLength(0);
		await page.getByTestId('variant-unit-custom').fill('Bolsa');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect((state.saves[0]!.variants as Record<string, unknown>[])[0]).toMatchObject({ saleUnit: 'BOLSA' });
	});

	test('un producto sin variantes no muestra selector por variante', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'CORONITA 3CM DORADA', 'Variantes');
		await expect(page.getByTestId('variant-unit')).toHaveCount(0);
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Precios' }).click();
		await expect(page.getByTestId('product-unit')).toBeVisible();
	});

	test('captura 390 px de la pestaña Variantes con el selector', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM', 'Variantes');
		await page.getByTestId('variant-unit').first().selectOption('KILO');
		await page.screenshot({ path: 'D:/ExpresionesBo/Capturas/Nueva/admin-2026-12-20/variante-unidad-390.png' });
	});
});
