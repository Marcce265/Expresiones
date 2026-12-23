import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPayload, draftFromRaw, draftSnapshot, emptyDraft, newVariantDraft, stockError, validateDraft } from '#lib/admin/form.ts';
import type { AdminRaw } from '#lib/admin/types.ts';

const slug = 'brochetas-35-cm';
/** Catálogo de prueba con una cantidad guardada en un producto sin variantes. */
function rawFixture(stock: number): AdminRaw {
	const raw = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as AdminRaw;
	return { ...raw, families: raw.families.map((row) => (row.slug === slug ? { ...row, stock_count: stock } : row)) };
}

describe('cantidad de stock opcional', () => {
	it('vacía significa sin límite y no bloquea el guardado', () => {
		const draft = { ...emptyDraft(), name: 'CAJA', basePrice: '5', variants: [{ ...newVariantDraft('roja'), name: 'ROJA' }] };
		expect(validateDraft(draft).fields).toEqual({});
		expect(buildPayload(draft, 'caja')).toMatchObject({ stock: null, variants: [{ stock: null }] });
	});

	it('guarda la cantidad del producto y la de cada variante', () => {
		const draft = { ...emptyDraft(), name: 'CAJA', basePrice: '5', stock: ' 12 ', variants: [{ ...newVariantDraft('roja'), name: 'ROJA', stock: '3' }] };
		expect(buildPayload(draft, 'caja')).toMatchObject({ stock: 12, variants: [{ stock: 3 }] });
	});

	it('rechaza cero, decimales y texto, pero respeta lo ya guardado', () => {
		expect(stockError('0', null)).toContain('Agotado');
		expect(stockError('1.5', null)).not.toBeNull();
		expect(stockError('-2', null)).not.toBeNull();
		expect(stockError('0', 0)).toBeNull();
		expect(stockError('', 8)).toBeNull();
	});

	it('se puede quitar el límite guardado y cuenta como cambio', () => {
		const draft = draftFromRaw(rawFixture(8), slug)!;
		expect(draft.stock).toBe('8');
		expect(buildPayload(draft).stock).toBe(8);
		const cleared = { ...draft, stock: '' };
		expect(buildPayload(cleared).stock).toBeNull();
		expect(draftSnapshot(cleared)).not.toBe(draftSnapshot(draft));
	});

	it('al pasar a varias presentaciones se quita el límite', () => {
		const draft = { ...draftFromRaw(rawFixture(8), slug)!, presentations: [], hadPresentations: false };
		expect(buildPayload(draft).stock).toBeNull();
		expect(buildPayload({ ...draft, hadPresentations: true }).stock).toBe(8);
	});
});
