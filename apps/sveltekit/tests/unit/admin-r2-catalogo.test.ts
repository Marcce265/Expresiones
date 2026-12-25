import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../../src/lib/catalog/types.ts';
import { normalizeSearch, productHaystack } from '../../src/lib/admin/search.ts';
import { autoScrollStep } from '../../src/lib/admin/touch-drag.ts';

function product(patch: Record<string, unknown> = {}): CatalogProduct {
	return {
		id: 'p',
		name: 'TARJETERO ACRÍLICO',
		sku: null,
		description: 'Ñandú decorativo',
		variants: [],
		isActive: true,
		stockStatus: 'in_stock',
		priceIsReference: false,
		isFeatured: false,
		...patch
	} as unknown as CatalogProduct;
}

describe('CAT-03 búsqueda sin tildes ni ñ', () => {
	it('«acrilico» y «nandu» encuentran el texto con tildes y ñ', () => {
		const haystack = productHaystack(product());
		expect(haystack.includes(normalizeSearch('acrilico'))).toBe(true);
		expect(haystack.includes(normalizeSearch('ACRÍLICO'))).toBe(true);
		expect(haystack.includes(normalizeSearch('nandu'))).toBe(true);
		expect(haystack.includes(normalizeSearch('Ñandú'))).toBe(true);
	});
});

describe('CAT-10 autoscroll del arrastre táctil', () => {
	it('desplaza hacia arriba o abajo solo cerca de los bordes', () => {
		expect(autoScrollStep(300, 0, 600)).toBe(0);
		expect(autoScrollStep(10, 0, 600)).toBeLessThan(0);
		expect(autoScrollStep(590, 0, 600)).toBeGreaterThan(0);
		expect(Math.abs(autoScrollStep(2, 0, 600))).toBeGreaterThan(Math.abs(autoScrollStep(50, 0, 600)));
	});
});
