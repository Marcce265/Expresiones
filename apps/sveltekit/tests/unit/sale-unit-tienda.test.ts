import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adaptSnapshot } from '../../src/lib/catalog/adapter';
import { isOwnPackUnit, lineUnitWord, packUnitWord } from '../../src/lib/catalog/sale-unit';
import type { StorefrontSnapshot } from '../../src/lib/catalog/types';
import { packedVariantId, resolveQuoteLines, unitPriceFor } from '../../src/lib/domain/pricing';

const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as StorefrontSnapshot;
const catalog = adaptSnapshot(snapshot, { supabaseUrl: 'https://proyecto.example.supabase.co' });
const wire = catalog.products.find((product) => product.id === 'alambre-floral')!;

describe('unidad de venta de cada precio en la tienda', () => {
	it('el adaptador trae la unidad del snapshot (KILO) y deja las demás como paquete', () => {
		expect(wire.presentations.map((pack) => pack.saleUnit ?? null)).toEqual(['KILO', null, null, null]);
	});

	it('packUnitWord: sin unidad es paquete', () => {
		expect(packUnitWord(null)).toBe('paquete');
		expect(packUnitWord('')).toBe('paquete');
		expect(packUnitWord('KILO')).toBe('kilo');
		expect(isOwnPackUnit('PAQUETE')).toBe(false);
		expect(isOwnPackUnit('UNIDAD')).toBe(true);
	});

	it('una línea de la presentación de kilo dice «kilo»; las demás conservan lo de siempre', () => {
		const kilo = packedVariantId(null, wire.presentations[0]!);
		const pack = packedVariantId(null, wire.presentations[1]!);
		expect(lineUnitWord(wire, kilo, 'x')).toBe('kilo');
		expect(lineUnitWord(wire, pack, 'paquete (25 varillas)')).toBe('paquete (25 varillas)');
		expect(lineUnitWord(undefined, kilo, 'x')).toBe('x');
	});

	it('la unidad no cambia el precio ni la cotización', () => {
		const kilo = packedVariantId(null, wire.presentations[0]!);
		expect(unitPriceFor(wire, 1, kilo)).toBe(3500);
		const [line] = resolveQuoteLines([{ productId: wire.id, variantId: kilo, quantity: 2, customization: '' }], new Map([[wire.id, wire]]));
		expect(line!.totalCents).toBe(7000);
		expect(line!.product.unitLabel).toBe('1 kg');
	});
});
