import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/snapshot-real.json';
import { adaptSnapshot } from '../../src/lib/catalog/adapter';
import { catalogFilters, matchesFilter, requestedFilter } from '../../src/lib/catalog/filtros';
import { cada, enLetras, frase, nombre, unidades } from '../../src/lib/catalog/texto';
import type { StorefrontSnapshot } from '../../src/lib/catalog/types';

describe('textos de la tienda', () => {
	it('pasa las mayúsculas a escritura normal sin tocar lo que ya está bien', () => {
		expect(nombre('CORONA 5CM PLATEADA')).toBe('Corona 5 cm plateada');
		expect(nombre('CINTA ETERNAL LOVE')).toBe('Cinta Eternal Love');
		expect(nombre('LUCES LED M-04')).toBe('Luces LED M-04');
		expect(nombre('Rosa bebé')).toBe('Rosa bebé');
		expect(nombre('100 UNIDADES')).toBe('100 unidades');
	});
	it('la descripción empieza en mayúscula y termina en punto', () => {
		expect(frase('CINTA DE 7 M. IDEAL PARA RAMOS')).toBe('Cinta de 7 m. Ideal para ramos.');
		expect(frase('')).toBe('');
	});
	it('unidad en singular, plural y género', () => {
		expect([unidades('PAQUETE', 2), unidades('unidad', 3), unidades('CAJÓN', 2), unidades('rollo', 1)]).toEqual(['paquetes', 'unidades', 'cajones', 'rollo']);
		expect([cada('unidad'), cada('ROLLO'), cada('docena')]).toEqual(['cada una', 'cada uno', 'cada una']);
		expect([enLetras(16), enLetras(40)]).toEqual(['Dieciséis', '40']);
	});
});

describe('filtros del catálogo', () => {
	const catalog = adaptSnapshot(fixture as unknown as StorefrontSnapshot, { supabaseUrl: 'https://x.supabase.co' });
	const categories = [
		{ slug: 'materials', name: 'Materiales' },
		{ slug: 'korean_paper', name: 'Papel Coreano' }
	] as Parameters<typeof catalogFilters>[0];
	const filters = catalogFilters(categories);

	it('cada producto visible cae en un solo filtro', () => {
		for (const product of catalog.products.filter((item) => item.isActive && categories.some((c) => c.slug === item.category))) {
			expect(filters.filter((filter) => matchesFilter(product, filter)), product.id).toHaveLength(1);
		}
	});
	it('son las categorías del panel, sin «Todo» ni subdivisiones', () => {
		expect(filters.map((filter) => filter.label)).toEqual(['Materiales', 'Papel Coreano']);
	});
	it('sin pedir ninguna, o si no existe, queda elegida la primera', () => {
		expect(requestedFilter(filters, 'materials')?.key).toBe('materials');
		expect(requestedFilter(filters, 'korean_paper')?.key).toBe('korean_paper');
		expect(requestedFilter(filters, 'crowns')).toBe(filters[0]);
		expect(requestedFilter(filters, null)).toBe(filters[0]);
		expect(requestedFilter([], null)).toBeNull();
		expect(matchesFilter(catalog.products.find((item) => item.isActive)!, null)).toBe(true);
	});
});
