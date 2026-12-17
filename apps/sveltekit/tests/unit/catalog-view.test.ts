import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { adaptSnapshot } from '../../src/lib/catalog/adapter';
import type { CatalogProduct, StorefrontSnapshot } from '../../src/lib/catalog/types';
import {
	activeVariants,
	availabilityLabel,
	catalogTiles,
	descriptionBadges,
	familyOptionLabel,
	productsInCategory,
	tileAddTarget,
	tileHref,
	usesSharedFamilyPricing,
} from '../../src/lib/catalog/view';

const catalog = adaptSnapshot(fixture as unknown as StorefrontSnapshot, { supabaseUrl: 'https://x.supabase.co' });
const byId = (id: string) => catalog.products.find((p) => p.id === id)!;

describe('vista del catálogo', () => {
	const limpiapipas = byId('limpiapipas-premium-8mm');

	it('la raíz muestra una tarjeta por familia y la familia, una por variante visible', () => {
		const materials = productsInCategory(catalog.products, 'materials');
		const root = catalogTiles(materials, null, '');
		expect(root.every((tile) => tile.variant === null)).toBe(true);
		expect(root).toHaveLength(materials.length);
		const inside = catalogTiles(materials, limpiapipas, '');
		expect(inside).toHaveLength(activeVariants(limpiapipas).length);
	});

	it('las variantes ocultas no se muestran', () => {
		const hidden = {
			...limpiapipas,
			variants: limpiapipas.variants.map((variant, index) => (index === 0 ? { ...variant, isActive: false } : variant)),
		} as CatalogProduct;
		expect(catalogTiles([hidden], hidden, '')).toHaveLength(limpiapipas.variants.length - 1);
	});

	it('el buscador filtra dentro de la familia y sin coincidencias queda vacío', () => {
		const first = limpiapipas.variants[0]!;
		const hits = catalogTiles([limpiapipas], limpiapipas, first.name.toLowerCase());
		expect(hits.length).toBeGreaterThan(0);
		expect(catalogTiles([limpiapipas], limpiapipas, 'zzzzzz')).toHaveLength(0);
		expect(catalogTiles(productsInCategory(catalog.products, 'materials'), null, 'zzzzzz')).toHaveLength(0);
	});

	it('abre la familia si tiene varias opciones y el detalle en los demás casos', () => {
		expect(tileHref({ product: limpiapipas, variant: null }, 'materials', false)).toBe(
			'/catalogo?categoria=materials&familia=limpiapipas-premium-8mm',
		);
		const variant = limpiapipas.variants[0]!;
		expect(tileHref({ product: limpiapipas, variant }, 'materials', true)).toBe(
			`/producto/limpiapipas-premium-8mm?variante=${variant.id}`,
		);
		const single = byId('maquina-cortadora');
		expect(tileHref({ product: single, variant: null }, 'materials', false)).toBe('/producto/maquina-cortadora');
	});

	it('el botón del carrito solo aparece en productos individuales y sin presentaciones', () => {
		expect(tileAddTarget({ product: limpiapipas, variant: null })).toBeNull();
		expect(tileAddTarget({ product: limpiapipas, variant: limpiapipas.variants[1]! })).toEqual({
			variantId: limpiapipas.variants[1]!.id,
		});
		expect(tileAddTarget({ product: byId('maquina-cortadora'), variant: null })).toEqual({ variantId: null });
		const perlas = byId('perlas-decorativas');
		expect(tileAddTarget({ product: perlas, variant: perlas.variants[0]! })).toBeNull();
	});

	it('precio compartido: todas las opciones sin precio propio ni escala', () => {
		expect(usesSharedFamilyPricing(byId('perlas-decorativas'))).toBe(true);
		expect(usesSharedFamilyPricing(byId('maquina-cortadora'))).toBe(false);
		const withOverride = {
			...limpiapipas,
			variants: limpiapipas.variants.map((variant, index) => (index === 0 ? { ...variant, priceOverrideCents: 700 } : variant)),
		} as CatalogProduct;
		expect(usesSharedFamilyPricing(withOverride)).toBe(false);
	});

	it('textos de la familia y disponibilidad como Flutter', () => {
		expect(familyOptionLabel(limpiapipas)).toBe('Elige un color');
		expect(familyOptionLabel(byId('perlas-decorativas'))).toBe('Elige una opción');
		expect(availabilityLabel('in_stock', null, 'PAQUETE')).toBe('Disponible');
		expect(availabilityLabel('low_stock', 5, 'PAQUETE')).toBe('Pocas unidades · 5 PAQUETEs');
		expect(availabilityLabel('low_stock', 1, 'PAQUETE')).toBe('Pocas unidades · 1 PAQUETE');
		expect(availabilityLabel('out_of_stock', 3, 'PAQUETE')).toBe('Agotado');
		expect(availabilityLabel('check_availability', null, 'UNIDAD')).toBe('Consultar disponibilidad');
	});

	it('las etiquetas de descripción ocultan datos internos y cuentan las opciones activas', () => {
		const badges = descriptionBadges(limpiapipas);
		expect(badges).toContain('ANCHO: 8 MM');
		expect(badges).toContain(`OPCIONES: ${activeVariants(limpiapipas).length} TONOS`);
		expect(badges).toContain('SECCIÓN: LIMPIAPIPAS');
		expect(badges.join(' ')).not.toMatch(/SKU|CATALOGINDEX|SOURCEIMAGE/);
		expect(descriptionBadges(byId('perlas-decorativas'))).toEqual([]);
	});
});
