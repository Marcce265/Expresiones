import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { adaptSnapshot } from '../../src/lib/catalog/adapter';
import type { StorefrontSnapshot } from '../../src/lib/catalog/types';
import {
	addCartLine,
	deserializeCart,
	MAX_LINE_QUANTITY,
	reconcileCart,
	serializeCart,
} from '../../src/lib/domain/cart';
import {
	canRequest,
	groupQuoteLines,
	packedVariantId,
	presentationFor,
	quoteAmounts,
	resolveQuoteLines,
	splitPackedVariantId,
	unitPriceFor,
	type PricingProduct,
	type QuoteLine,
} from '../../src/lib/domain/pricing';

// Precios vigentes en los datos: perlas 100 u S/ 3, 300 u S/ 8, 1800 u S/ 30;
// alambre 25 varillas S/ 8, 50 S/ 13, 100 S/ 26 y kilo S/ 35.
function baseProduct(fields: Partial<PricingProduct>): PricingProduct {
	return {
		id: 'x',
		name: 'X',
		unitLabel: 'PAQUETE',
		basePriceCents: 0,
		productionPoints: 0,
		isActive: true,
		stockStatus: 'in_stock',
		priceTiers: [],
		variants: [],
		...fields,
	};
}

const tone = (id: string) => ({
	id,
	name: id.toUpperCase(),
	priceTiers: [],
	priceOverrideCents: 9999, // el paquete manda sobre cualquier precio por variante
	isActive: true,
});

const pearls = baseProduct({
	id: 'perlas-decorativas',
	name: 'PERLAS DECORATIVAS',
	basePriceCents: 300,
	variants: [tone('blanco'), tone('crema')],
	presentations: [
		{ key: 'pack-1800', label: 'Paquete (1.800 unidades)', priceCents: 3000, contentQuantity: 1800 },
		{ key: 'pack-100', label: 'Paquete (100 unidades)', priceCents: 300, contentQuantity: 100 },
		{ key: 'pack-300', label: 'Paquete (300 unidades)', priceCents: 800, contentQuantity: 300 },
	],
});

const wire = baseProduct({
	id: 'alambre-floral',
	name: 'ALAMBRE FLORAL',
	basePriceCents: 800,
	presentations: [
		{ key: 'kilo', label: '1 kg', priceCents: 3500, contentQuantity: null },
		{ key: 'pack-25', label: 'Paquete (25 varillas)', priceCents: 800, contentQuantity: 25 },
		{ key: 'pack-50', label: 'Paquete (50 varillas)', priceCents: 1300, contentQuantity: 50 },
		{ key: 'pack-100', label: 'Paquete (100 varillas)', priceCents: 2600, contentQuantity: 100 },
	],
});

const products = new Map([pearls, wire].map((product) => [product.id, product]));
const line = (fields: Partial<QuoteLine>): QuoteLine => ({
	productId: pearls.id,
	variantId: null,
	quantity: 1,
	customization: '',
	...fields,
});

describe('presentaciones: identificadores de línea', () => {
	it('codifica el paquete como Flutter (`<variante>--pack-<tamaño>`, kilo = 0)', () => {
		expect(packedVariantId('blanco', pearls.presentations![1]!)).toBe('blanco--pack-100');
		expect(packedVariantId(null, wire.presentations![0]!)).toBe('--pack-0');
		expect(packedVariantId(null, wire.presentations![2]!)).toBe('--pack-50');
		expect(splitPackedVariantId('blanco--pack-100')).toEqual({ variantId: 'blanco', pack: '100' });
		expect(splitPackedVariantId('--pack-0')).toEqual({ variantId: null, pack: '0' });
		expect(splitPackedVariantId('blanco')).toEqual({ variantId: 'blanco', pack: null });
	});

	it('encuentra la presentación por tamaño y rechaza las que no existen', () => {
		expect(presentationFor(pearls, 'blanco--pack-300')?.priceCents).toBe(800);
		expect(presentationFor(wire, '--pack-0')?.priceCents).toBe(3500);
		expect(presentationFor(wire, '--pack-75')).toBeNull();
		expect(presentationFor(wire, null)).toBeNull();
	});
});

describe('presentaciones: precio del paquete completo, nunca dividido', () => {
	it('el precio unitario de una línea es el del paquete, sin escalas ni precio por variante', () => {
		expect(unitPriceFor(pearls, 5, 'blanco--pack-100')).toBe(300);
		expect(unitPriceFor(pearls, 1, 'crema--pack-1800')).toBe(3000);
		expect(unitPriceFor(wire, 3, '--pack-25')).toBe(800);
		expect(unitPriceFor(wire, 1, '--pack-0')).toBe(3500);
	});

	it('perlas: 2 paquetes de 1800 más 2 de 100 suman S/ 66 (como el caso de Flutter, con precios vigentes)', () => {
		const resolved = resolveQuoteLines(
			[
				line({ variantId: 'blanco--pack-1800', quantity: 2 }),
				line({ variantId: 'blanco--pack-100', quantity: 2 }),
			],
			products,
		);
		expect(resolved.map((item) => item.totalCents)).toEqual([6000, 600]);
		expect(quoteAmounts(resolved, 'pickup').totalCents).toBe(6600);
		expect(resolved[1]!.product.unitLabel).toBe('Paquete (100 unidades)');
		expect(resolved[1]!.displayName).toBe('PERLAS DECORATIVAS · BLANCO');
	});

	it('alambre: cantidad = paquetes completos, cada paquete a su precio', () => {
		const resolved = resolveQuoteLines(
			[
				line({ productId: wire.id, variantId: '--pack-25', quantity: 2 }),
				line({ productId: wire.id, variantId: '--pack-50', quantity: 1 }),
				line({ productId: wire.id, variantId: '--pack-100', quantity: 1 }),
				line({ productId: wire.id, variantId: '--pack-0', quantity: 1 }),
			],
			products,
		);
		expect(resolved.map((item) => item.unitPriceCents)).toEqual([800, 1300, 2600, 3500]);
		expect(quoteAmounts(resolved).subtotalCents).toBe(1600 + 1300 + 2600 + 3500);
	});

	it('ignora líneas de un paquete que ya no existe y agrupa por presentación', () => {
		const resolved = resolveQuoteLines(
			[
				line({ productId: wire.id, variantId: '--pack-25' }),
				line({ productId: wire.id, variantId: '--pack-999' }),
				line({ productId: wire.id, variantId: '--pack-50' }),
			],
			products,
		);
		expect(resolved).toHaveLength(2);
		expect(groupQuoteLines(resolved)).toHaveLength(2);
	});
});

describe('presentaciones: carrito', () => {
	it('no se añade sin paquete ni con un paquete inexistente', () => {
		expect(canRequest(wire, 1, null)).toBe(false);
		expect(canRequest(wire, 1, '--pack-77')).toBe(false);
		expect(canRequest(wire, 1, '--pack-25')).toBe(true);
		expect(canRequest(pearls, 1, 'gris--pack-100')).toBe(false);
		expect(addCartLine([], wire, { variantId: null })).toEqual([]);
		expect(addCartLine([], wire, { variantId: '--pack-77' })).toEqual([]);
	});

	it('suma paquetes de la misma línea y respeta el máximo por línea', () => {
		let lines = addCartLine([], pearls, { quantity: 3, variantId: 'blanco--pack-100' });
		lines = addCartLine(lines, pearls, { quantity: 2, variantId: 'blanco--pack-100' });
		lines = addCartLine(lines, pearls, { quantity: 1, variantId: 'blanco--pack-300' });
		expect(lines.map((item) => [item.variantId, item.quantity])).toEqual([
			['blanco--pack-100', 5],
			['blanco--pack-300', 1],
		]);
		const full = addCartLine([], wire, { quantity: 9999, variantId: '--pack-25' });
		expect(full[0]!.quantity).toBe(MAX_LINE_QUANTITY);
	});

	it('la reconciliación conserva los paquetes vigentes y descarta los retirados', () => {
		const stored = [
			line({ productId: wire.id, variantId: '--pack-25', quantity: 2 }),
			line({ productId: wire.id, variantId: '--pack-77' }),
			line({ variantId: 'blanco--pack-100' }),
			line({ variantId: 'gris--pack-100' }),
			line({ variantId: null }),
		];
		expect(reconcileCart(stored, products).map((item) => item.variantId)).toEqual([
			'--pack-25',
			'blanco--pack-100',
		]);
	});

	it('marca con unitVersion 3 los paquetes y lo conserva al leer', () => {
		const lines = [line({ productId: wire.id, variantId: '--pack-25', quantity: 2 })];
		const raw = serializeCart(lines);
		expect(JSON.parse(JSON.parse(raw) as string)[0].unitVersion).toBe(3);
		expect(deserializeCart(raw)).toEqual(lines);
	});

	it('el carrito anterior (piezas sueltas) pasa a un paquete', () => {
		const legacy = (item: Record<string, unknown>) =>
			deserializeCart(JSON.stringify(JSON.stringify([item])));
		// unitVersion 2: la cantidad eran piezas; ahora es un paquete de ese tamaño.
		expect(
			legacy({ unitVersion: 2, productId: 'perlas-decorativas', variantId: 'catalogo-128', quantity: 200 }),
		).toEqual([line({ variantId: 'catalogo-128--pack-200', quantity: 1 })]);
		// Sin versión: las claves del alambre son paquetes.
		expect(legacy({ productId: 'alambre-floral', variantId: 'ciento', quantity: 3 })).toEqual([
			line({ productId: 'alambre-floral', variantId: '--pack-100', quantity: 3 }),
		]);
		expect(legacy({ productId: 'alambre-floral', variantId: 'kilo', quantity: 1 })).toEqual([
			line({ productId: 'alambre-floral', variantId: '--pack-0', quantity: 1 }),
		]);
		expect(legacy({ productId: 'alambre-floral', variantId: 'medio-ciento', quantity: 1 })).toEqual([
			line({ productId: 'alambre-floral', variantId: '--pack-50', quantity: 1 }),
		]);
		// Las líneas ya migradas no se tocan.
		expect(
			legacy({ unitVersion: 3, productId: 'alambre-floral', variantId: '--pack-25', quantity: 2 }),
		).toEqual([line({ productId: 'alambre-floral', variantId: '--pack-25', quantity: 2 })]);
	});
});

describe('presentaciones con los datos reales del snapshot', () => {
	const catalog = adaptSnapshot(fixture as unknown as StorefrontSnapshot, { supabaseUrl: 'https://x.supabase.co' });
	const perlas = catalog.products.find((item) => item.id === 'perlas-decorativas')!;

	it('el adaptador entrega las presentaciones listas para el carrito', () => {
		expect(perlas.presentations.map((item) => [item.key, item.priceCents])).toEqual([
			['pack-1800', 3000],
			['pack-100', 300],
			['pack-300', 800],
		]);
		const pack = perlas.presentations[2]!;
		const variant = perlas.variants[0]!;
		const lines = addCartLine([], perlas, { quantity: 2, variantId: packedVariantId(variant.id, pack) });
		expect(lines).toHaveLength(1);
		const [resolved] = resolveQuoteLines(lines, new Map([[perlas.id, perlas]]));
		expect(resolved!.totalCents).toBe(1600);
	});
});
