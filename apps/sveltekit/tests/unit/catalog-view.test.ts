import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { adaptSnapshot } from '../../src/lib/catalog/adapter';
import { searchProducts } from '../../src/lib/domain/search';
import type { CatalogProduct, StorefrontSnapshot } from '../../src/lib/catalog/types';
import {
	availabilityLabel,
	cardPrice,
	isSoldOut,
	optionWord,
	paletteLabel,
	photoKey,
	productDetails,
	tileAddTarget,
	tileHref,
} from '../../src/lib/catalog/view';

const catalog = adaptSnapshot(fixture as unknown as StorefrontSnapshot, { supabaseUrl: 'https://x.supabase.co' });
const byId = (id: string) => catalog.products.find((p) => p.id === id)!;

describe('vista del catálogo', () => {
	const limpiapipas = byId('limpiapipas-premium-8mm');

	it('la tarjeta abre siempre la ficha, con la variante ya elegida si es de una', () => {
		expect(tileHref({ product: limpiapipas, variant: null })).toBe('/producto/limpiapipas-premium-8mm');
		const variant = limpiapipas.variants[0]!;
		expect(tileHref({ product: limpiapipas, variant })).toBe(
			`/producto/limpiapipas-premium-8mm?variante=${variant.id}`,
		);
		const single = byId('maquina-cortadora');
		expect(tileHref({ product: single, variant: null })).toBe('/producto/maquina-cortadora');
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

	it('disponibilidad con la unidad en singular o plural', () => {
		expect(availabilityLabel('in_stock', null, 'PAQUETE')).toBe('Disponible');
		expect(availabilityLabel('low_stock', 5, 'PAQUETE')).toBe('Pocas unidades · 5 paquetes');
		expect(availabilityLabel('low_stock', 1, 'PAQUETE')).toBe('Pocas unidades · 1 paquete');
		expect(availabilityLabel('out_of_stock', 3, 'PAQUETE')).toBe('Agotado');
		expect(availabilityLabel('check_availability', null, 'UNIDAD')).toBe('Consultar disponibilidad');
	});

	it('los detalles se leen bien y nunca muestran claves internas', () => {
		expect(productDetails(limpiapipas)).toContainEqual(['Ancho', '8 mm']);
		const internal = { ...limpiapipas, attributes: { packRates: 'V1;100:3.00', largeBag: '30.00', packPrice_100: '2.50', sku: 'XS', medida: '58 × 58 CM' } } as CatalogProduct;
		expect(productDetails(internal)).toEqual([['Medida', '58 × 58 cm']]);
	});

	it('la tarjeta muestra el precio más bajo con su unidad y avisa si hay varios', () => {
		const perlas = byId('perlas-decorativas');
		const low = Math.min(...perlas.presentations.map((item) => item.priceCents));
		expect(cardPrice(perlas)).toMatchObject({ cents: low, from: true });
		expect(cardPrice(byId('maquina-cortadora')).cents).toBe(byId('maquina-cortadora').basePriceCents);
	});

	it('nombra lo que se elige y sabe cuándo no queda nada', () => {
		expect(optionWord(limpiapipas)).toBe('Color');
		const sizes = { ...limpiapipas, name: 'BROCHETAS', variants: [{ ...limpiapipas.variants[0]!, name: '30 CM' }] } as CatalogProduct;
		expect(optionWord(sizes)).toBe('Medida');
		const out = { ...limpiapipas, variants: limpiapipas.variants.map((item) => ({ ...item, stockStatus: 'out_of_stock' })) } as CatalogProduct;
		expect(isSoldOut(out)).toBe(true);
		expect(isSoldOut(limpiapipas)).toBe(false);
	});
});

describe('variantes como tarjetas de su familia', () => {
	it('muestra el número de la carta solo si lo tiene', () => {
		expect(paletteLabel({ name: 'N.º 02 · CREMA', attributes: { paletteNumber: '02' } })).toBe('N.º 02');
		expect(paletteLabel({ name: 'N.°1 BLANCO', attributes: { paletteNumber: '01' } })).toBe('');
		expect(paletteLabel({ name: 'ROJO', attributes: {} })).toBe('');
		expect(paletteLabel(null)).toBe('');
	});
	it('cada tarjeta recuerda su propia foto', () => {
		expect(photoKey('cinta', null)).toBe('cinta');
		expect(photoKey('cinta', 'rojo')).toBe('cinta/rojo');
	});
	it('el nombre de la familia encuentra la familia; con el color, ese color', () => {
		const family = searchProducts(catalog.products, 'limpiapipas').filter((tile) => tile.product.id === 'limpiapipas-premium-8mm');
		expect(family.map((tile) => tile.variant)).toEqual([null]);
		expect(searchProducts(catalog.products, 'limpiapipas verde militar')[0]?.variant?.id).toBe('verde-militar');
	});
});
