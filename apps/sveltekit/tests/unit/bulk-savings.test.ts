import { describe, expect, it } from 'vitest';
import { activeTier, bulkSavings, nextTier, tierPercent, tiersFor } from '../../src/lib/catalog/bulk-savings.ts';
import type { CatalogProduct, CatalogVariant } from '../../src/lib/catalog/types.ts';

const tiers = [
	{ minQuantity: 50, unitPriceCents: 300 },
	{ minQuantity: 12, unitPriceCents: 360 }
];

function variant(over: Partial<CatalogVariant> = {}): CatalogVariant {
	return { id: 'v1', name: 'V', isActive: true, priceTiers: [], priceOverrideCents: null, ...over } as CatalogVariant;
}
function product(over: Partial<CatalogProduct> = {}): CatalogProduct {
	return {
		id: 'p',
		name: 'P',
		unitLabel: 'unidad',
		basePriceCents: 400,
		priceTiers: [],
		variants: [],
		presentations: [],
		...over
	} as unknown as CatalogProduct;
}

describe('bulkSavings', () => {
	it('calcula el ahorro máximo real contra el precio base', () => {
		const result = bulkSavings(product({ priceTiers: tiers }));
		expect(result).toMatchObject({ baseCents: 400, bestCents: 300, bestMinQuantity: 50, percent: 25 });
		expect(result?.tiers.map((t) => t.minQuantity)).toEqual([12, 50]);
	});
	it('sin escalas, con paquetes o sin ahorro devuelve null', () => {
		expect(bulkSavings(product())).toBeNull();
		expect(bulkSavings(product({ priceTiers: tiers, presentations: [{ key: 'a' }] as never }))).toBeNull();
		expect(bulkSavings(product({ priceTiers: [{ minQuantity: 5, unitPriceCents: 400 }] }))).toBeNull();
	});
	it('la variante manda; en una familia gana el mejor ahorro de sus variantes', () => {
		const withTiers = variant({ id: 'a', priceTiers: [{ minQuantity: 10, unitPriceCents: 200 }] });
		const plain = variant({ id: 'b' });
		const p = product({ priceTiers: tiers, variants: [withTiers, plain] });
		expect(bulkSavings(p, withTiers)?.percent).toBe(50);
		expect(bulkSavings(p, plain)?.percent).toBe(25);
		expect(bulkSavings(p)?.percent).toBe(50);
	});
	it('usa el precio propio de la variante como base', () => {
		const v = variant({ priceOverrideCents: 500, priceTiers: [{ minQuantity: 10, unitPriceCents: 400 }] });
		expect(bulkSavings(product({ variants: [v] }), v)?.percent).toBe(20);
		expect(tiersFor(product({ priceTiers: tiers }), variant())).toHaveLength(2);
	});
});

describe('activeTier / nextTier / tierPercent', () => {
	it('encuentra la escala vigente y la siguiente', () => {
		expect(activeTier(tiers, 1)).toBeNull();
		expect(activeTier(tiers, 12)?.unitPriceCents).toBe(360);
		expect(activeTier(tiers, 49)?.unitPriceCents).toBe(360);
		expect(activeTier(tiers, 50)?.unitPriceCents).toBe(300);
		expect(nextTier(tiers, 1)).toMatchObject({ missing: 11, tier: { minQuantity: 12 } });
		expect(nextTier(tiers, 12)).toMatchObject({ missing: 38, tier: { minQuantity: 50 } });
		expect(nextTier(tiers, 50)).toBeNull();
	});
	it('porcentaje por escala', () => {
		expect(tierPercent(400, tiers[1])).toBe(10);
		expect(tierPercent(0, tiers[1])).toBe(0);
	});
});
