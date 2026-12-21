import { expect, test } from './fixtures';
import { mockSupabase, signIn } from './admin-mock';

type Save = { presentations?: Record<string, unknown>[]; priceTiers: unknown[]; basePrice: number; unitLabel: string };

async function openPrices(page: import('@playwright/test').Page, name: string) {
	await page.locator('.dock-nav button[aria-label="Catálogo"], [data-testid="admin-nav"] button[aria-label="Catálogo"]').first().click();
	await page.getByRole('button', { name: `Editar ${name}` }).click();
	await expect(page.getByTestId('product-editor')).toBeVisible();
	await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Precios' }).click();
}

test.describe('cada precio con su unidad', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('Alambre: cada fila trae su unidad y «¿Cuántas trae?» solo aparece en paquetes', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openPrices(page, 'ALAMBRE FLORAL');
		const units = page.getByTestId('pack-unit');
		await expect(units).toHaveCount(4);
		await expect(units.nth(0)).toHaveValue('KILO');
		await expect(units.nth(1)).toHaveValue('PAQUETE');
		await expect(page.getByTestId('pack-quantity')).toHaveCount(3);
		await expect(page.getByText('Cada precio puede venderse por paquete, kilo, unidad u otra medida.')).toBeVisible();
		await expect(page.getByText('Paquete completo')).toHaveCount(0);
		// Alambre no tiene variantes: queda englobado, sin la elección de cómo poner los precios.
		await expect(page.getByTestId('price-mode')).toHaveCount(0);
		await page.screenshot({ path: 'D:/ExpresionesBo/Capturas/Nueva/admin-2026-12-20/precios-unidad-390.png' });
	});

	test('cambiar una fila a Unidad envía saleUnit y vacía lo que traía; las demás no se tocan', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openPrices(page, 'ALAMBRE FLORAL');
		await page.getByTestId('pack-unit').nth(1).selectOption('UNIDAD');
		await expect(page.getByTestId('pack-quantity')).toHaveCount(2);
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		const packs = (state.saves[0] as Save).presentations!;
		expect(packs[0]).toMatchObject({ key: 'kilo', saleUnit: 'KILO', contentUnit: 'kg' });
		expect(packs[1]).toMatchObject({ saleUnit: 'UNIDAD', contentQuantity: null, contentUnit: null });
		expect(packs[2]).toMatchObject({ saleUnit: null, contentQuantity: 50, contentUnit: 'varillas' });
		expect(packs[3]).toMatchObject({ saleUnit: null, contentQuantity: 100 });
	});

	test('un cambio de precio sin tocar unidades envía lo guardado tal cual', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openPrices(page, 'ALAMBRE FLORAL');
		await page.getByTestId('pack-price').nth(2).fill('14.00');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		const packs = (state.saves[0] as Save).presentations!;
		expect(packs.map((pack) => pack['saleUnit'])).toEqual(['KILO', null, null, null]);
		expect(packs[2]).toMatchObject({ price: 14, contentQuantity: 50, contentUnit: 'varillas' });
	});

	test('«Otra…» pide el texto y lo guarda en mayúsculas', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openPrices(page, 'ALAMBRE FLORAL');
		await page.getByTestId('pack-unit').nth(3).selectOption({ label: 'Otra…' });
		await page.getByTestId('pack-unit-custom').fill('<b>');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeVisible();
		expect(state.saves).toHaveLength(0);
		await page.getByTestId('pack-unit-custom').fill('Bolsa');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		expect((state.saves[0] as Save).presentations![3]).toMatchObject({ saleUnit: 'BOLSA', contentQuantity: null });
	});
});

test.describe('cómo pones los precios (productos con variantes)', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('Limpiapipas pasa a «varios precios» y vuelve sin perder sus escalas', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openPrices(page, 'LIMPIAPIPAS PREMIUM');
		const mode = page.getByTestId('price-mode');
		await expect(mode).toBeVisible();
		await expect(mode.getByRole('button', { name: 'Un precio con descuento por cantidad' })).toHaveAttribute('aria-pressed', 'true');
		const tiers = await page.getByTestId('tier-row').count();
		expect(tiers).toBeGreaterThan(0);
		await mode.getByRole('button', { name: 'Varios precios, cada uno con su unidad' }).click();
		await expect(page.getByTestId('presentation-row')).toHaveCount(1);
		await expect(page.getByTestId('pack-unit')).toHaveValue('PAQUETE');
		await expect(page.getByTestId('scales-replaced')).toHaveText('Los precios por cantidad se reemplazarán.');
		await expect(page.getByTestId('tier-row')).toHaveCount(0);
		await page.screenshot({ path: 'D:/ExpresionesBo/Capturas/Nueva/admin-2026-12-20/precios-varios-390.png' });
		// Volver antes de guardar restaura todo.
		await mode.getByRole('button', { name: 'Un precio con descuento por cantidad' }).click();
		await expect(page.getByTestId('tier-row')).toHaveCount(tiers);
		await expect(page.getByTestId('save-hint')).toHaveText('Sin cambios');
		// Pasar y guardar: una fila con el precio base y las escalas descartadas.
		await mode.getByRole('button', { name: 'Varios precios, cada uno con su unidad' }).click();
		await page.getByTestId('pack-unit').selectOption('KILO');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		const save = state.saves[0] as Save;
		expect(save.priceTiers).toEqual([]);
		expect(save.presentations).toHaveLength(1);
		expect(save.presentations![0]).toMatchObject({ price: 5, saleUnit: 'KILO', contentQuantity: null });
	});

	test('un producto con presentaciones y variantes puede volver a «un precio con descuento»', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openPrices(page, 'PERLAS DECORATIVAS');
		const mode = page.getByTestId('price-mode');
		await expect(mode.getByRole('button', { name: 'Varios precios, cada uno con su unidad' })).toHaveAttribute('aria-pressed', 'true');
		await expect(page.getByTestId('scales-replaced')).toHaveCount(0);
		await mode.getByRole('button', { name: 'Un precio con descuento por cantidad' }).click();
		await expect(page.getByTestId('product-unit')).toBeVisible();
		await expect(page.getByTestId('product-base-price')).not.toHaveValue('');
		await page.getByTestId('save-product').click();
		await expect(page.getByTestId('product-editor')).toBeHidden();
		const save = state.saves[0] as Save;
		expect(save.presentations).toEqual([]);
		expect(save.basePrice).toBeGreaterThan(0);
	});

	test('un producto sin variantes queda englobado: sin la elección ni unidad por fila', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await openPrices(page, 'CORONITA 3CM DORADA');
		await expect(page.getByTestId('price-mode')).toHaveCount(0);
		await expect(page.getByTestId('product-unit')).toBeVisible();
		await expect(page.getByTestId('pack-unit')).toHaveCount(0);
	});
});
