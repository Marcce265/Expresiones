import { expect, test } from './fixtures';
import { mockSupabase, signIn } from './admin-mock';

async function openEditor(page: import('@playwright/test').Page, name: string, tab: string) {
	await page.locator('.dock-nav button[aria-label="Catálogo"], [data-testid="admin-nav"] button[aria-label="Catálogo"]').first().click();
	await page.getByRole('button', { name: `Editar ${name}` }).click();
	await expect(page.getByTestId('product-editor')).toBeVisible();
	await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: tab }).click();
}

test.describe('cantidad de stock opcional', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('se guarda en el producto y en una variante; las demás quedan sin límite', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'LIMPIAPIPAS PREMIUM', 'Variantes');
		await page.getByTestId('variant-stock').first().fill('7');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Visible' }).click();
		await expect(page.getByTestId('product-stock')).toHaveValue('');
		await page.getByTestId('product-stock').fill('40');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect(state.saves[0]).toMatchObject({ stock: 40 });
		const variants = state.saves[0]!.variants as Record<string, unknown>[];
		expect(variants[0]).toMatchObject({ stock: 7 });
		for (const other of variants.slice(1)) expect(other.stock).toBeNull();
	});

	test('cero no se guarda: explica que se marque como Agotado', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openEditor(page, 'CORONITA 3CM DORADA', 'Visible');
		await page.getByTestId('product-stock').fill('0');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('save-hint')).toHaveText('Si no te queda ninguna, márcalo como Agotado.');
		await expect(page.getByTestId('product-stock')).toBeFocused();
		expect(state.saves).toHaveLength(0);
	});
});

for (const [hash, name] of [['#auditoria', /^Todo/], ['#formulario', /Miércoles/]] as const) {
	test(`los botones de ${hash} conservan su margen interior`, async ({ page }) => {
		await mockSupabase(page, { startAal2: true });
		await page.goto(`/admin${hash}`);
		const chip = page.locator('main').getByRole('button', { name, pressed: true }).first();
		await expect(chip).toBeVisible();
		const padding = await chip.evaluate((node) => Number.parseFloat(getComputedStyle(node).paddingLeft));
		expect(padding).toBeGreaterThanOrEqual(10);
	});
}
