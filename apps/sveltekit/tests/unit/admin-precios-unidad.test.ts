import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	buildPayload,
	draftFromRaw,
	draftSnapshot,
	newPresentation,
	packSaleUnitPayload,
	presentationsFromScale,
	scaleFromPresentations,
	validateDraft
} from '../../src/lib/admin/form.ts';
import type { AdminRaw, PresentationDraft } from '../../src/lib/admin/types.ts';

const raw = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as AdminRaw;
type PackWire = { key: string; saleUnit: string | null; contentQuantity: number | null; contentUnit: string | null };

function alambre() {
	const draft = draftFromRaw(raw, 'alambre-floral');
	if (!draft) throw new Error('Falta el alambre de muestra.');
	return draft;
}
const wire = (draft: ReturnType<typeof alambre>) => buildPayload(draft).presentations as PackWire[];

describe('unidad de venta por precio (presentación)', () => {
	it('sin cambios envía lo guardado tal cual: KILO en el de 1 kg y null en los paquetes', () => {
		const packs = wire(alambre());
		expect(packs.map((pack) => pack.saleUnit)).toEqual(['KILO', null, null, null]);
		expect(packs[0]).toMatchObject({ key: 'kilo', contentQuantity: null, contentUnit: 'kg' });
		expect(packs[1]).toMatchObject({ contentQuantity: 25, contentUnit: 'varillas' });
	});

	it('cambiar una fila a Unidad envía UNIDAD y vacía «¿Cuántas trae?»; las demás no se tocan', () => {
		const draft = alambre();
		const second = draft.presentations![1]!;
		second.saleUnit = 'UNIDAD';
		const packs = wire(draft);
		expect(packs[1]).toMatchObject({ saleUnit: 'UNIDAD', contentQuantity: null, contentUnit: null });
		expect(packs[2]).toMatchObject({ saleUnit: null, contentQuantity: 50, contentUnit: 'varillas' });
		expect(packs[0]!.saleUnit).toBe('KILO');
	});

	it('volver a Paquete en la fila de kilo envía null y conserva lo que traía', () => {
		const draft = alambre();
		draft.presentations![0]!.saleUnit = '';
		const first = wire(draft)[0]!;
		expect(first.saleUnit).toBeNull();
		expect(first.contentUnit).toBe('kg');
	});

	it('«Otra…» se guarda en mayúsculas y se valida solo si cambió', () => {
		const draft = alambre();
		const pack = draft.presentations![1]!;
		pack.saleUnitOther = true;
		pack.saleUnit = '<b>';
		expect(validateDraft(draft).fields[`pack:${pack.key}:unit`]).toBeDefined();
		pack.saleUnit = 'bolsa';
		expect(validateDraft(draft).fields[`pack:${pack.key}:unit`]).toBeUndefined();
		expect(wire(draft)[1]!.saleUnit).toBe('BOLSA');
	});

	it('una unidad antigua en minúsculas sin tocar se envía tal cual', () => {
		const odd: AdminRaw = { ...raw, presentations: raw.presentations.map((row) => (row.key === 'kilo' ? { ...row, sale_unit: 'kilo' } : row)) };
		const draft = draftFromRaw(odd, 'alambre-floral')!;
		expect(wire(draft)[0]!.saleUnit).toBe('kilo');
		expect(draftSnapshot(draft)).toBe(draftSnapshot(draftFromRaw(odd, 'alambre-floral')!));
	});

	it('packSaleUnitPayload: «PAQUETE» guardado y «paquete» elegido son lo mismo', () => {
		expect(packSaleUnitPayload({ saleUnit: '', storedSaleUnit: 'PAQUETE' })).toBe('PAQUETE');
		expect(packSaleUnitPayload({ saleUnit: 'KILO', storedSaleUnit: 'PAQUETE' })).toBe('KILO');
		expect(packSaleUnitPayload({ saleUnit: '', storedSaleUnit: 'KILO' })).toBeNull();
	});

	it('las filas nuevas nacen como paquete', () => {
		const added: PresentationDraft = newPresentation([]);
		expect(added).toMatchObject({ saleUnit: '', saleUnitOther: false, storedSaleUnit: null });
	});
});

describe('conversión entre «un precio con descuento» y «varios precios»', () => {
	it('escalas → precios: la primera fila lleva el precio base y la unidad; las escalas no viajan', () => {
		const draft = draftFromRaw(raw, 'limpiapipas-premium-8mm')!;
		expect(draft.tiers.length).toBeGreaterThan(0);
		expect(draft.hadPresentations).toBe(false);
		const rows = presentationsFromScale(draft);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ label: '1 paquete', price: draft.basePrice, saleUnit: '', saleUnitOther: false, isActive: true });
		draft.presentations = rows;
		draft.tiers = [];
		const payload = buildPayload(draft);
		expect(payload.priceTiers).toEqual([]);
		expect(payload.presentations).toEqual([
			{ key: rows[0]!.slug, label: '1 paquete', contentQuantity: null, contentUnit: null, price: 5, isActive: true, saleUnit: null }
		]);
		expect(validateDraft(draft).banner).toBeNull();
	});

	it('la unidad actual del producto pasa a la primera fila', () => {
		const rows = presentationsFromScale({ unitLabel: 'KILO', basePrice: '12.00' });
		expect(rows[0]).toMatchObject({ label: '1 kilo', saleUnit: 'KILO', price: '12.00' });
		const custom = presentationsFromScale({ unitLabel: 'BOLSA', basePrice: '3' });
		expect(custom[0]).toMatchObject({ label: '1 bolsa', saleUnit: 'BOLSA', saleUnitOther: true });
	});

	it('precios → escalas: toma el precio y la unidad de la primera presentación publicada', () => {
		const draft = draftFromRaw(raw, 'perlas-decorativas')!;
		expect(draft.hadPresentations).toBe(true);
		draft.presentations![0]!.isActive = false;
		const base = scaleFromPresentations(draft.presentations!);
		expect(base).toEqual({ unitLabel: 'PAQUETE', basePrice: draft.presentations![1]!.price });
		const kilo = scaleFromPresentations(alambre().presentations!);
		expect(kilo).toEqual({ unitLabel: 'KILO', basePrice: '35.00' });
		// Al guardar sin presentaciones se mandan vacías para que la base las quite.
		draft.unitLabel = base.unitLabel;
		draft.basePrice = base.basePrice;
		draft.presentations = null;
		expect(buildPayload(draft).presentations).toEqual([]);
	});

	it('un producto sin presentaciones no envía la clave', () => {
		const draft = draftFromRaw(raw, 'limpiapipas-premium-8mm')!;
		expect(buildPayload(draft)).not.toHaveProperty('presentations');
	});
});
