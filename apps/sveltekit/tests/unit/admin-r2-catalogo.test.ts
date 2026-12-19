import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../../src/lib/catalog/types.ts';
import { normalizeSearch, productBadges, productHaystack } from '../../src/lib/admin/search.ts';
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

describe('CAT-11 chips de estado', () => {
	it('un producto normal no muestra chips y «A consultar» exige precio por revisar', () => {
		expect(productBadges(product())).toEqual([]);
		expect(productBadges(product({ stockStatus: 'check_availability' }))).toEqual([]);
		expect(productBadges(product({ priceIsReference: true })).map((b) => b.label)).toEqual(['A consultar']);
	});
	it('muestra hasta 2 chips por prioridad con tono propio', () => {
		const chips = productBadges(product({ isActive: false, stockStatus: 'out_of_stock', isFeatured: true }));
		expect(chips.map((b) => b.label)).toEqual(['Oculto', 'Agotado']);
		expect(chips.map((b) => b.tone)).toEqual(['muted', 'error']);
		expect(productBadges(product({ stockStatus: 'low_stock' }))[0]).toMatchObject({ label: 'Pocas unidades', tone: 'warn' });
		expect(productBadges(product({ isFeatured: true }))[0]).toMatchObject({ label: 'Destacado', tone: 'rose' });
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
