import { describe, expect, it } from 'vitest';
import { saveFamily, savedMatches, type AdminDb } from '../../src/lib/admin/data.ts';
import { storeFile } from '../../src/lib/admin/images.ts';

const now = async () => {};
const blob = new Blob(['x'], { type: 'image/webp' });

describe('subir una foto con mala señal', () => {
	/** Cada respuesta de la lista contesta a un envío; `null` = guardada. */
	function bucket(answers: ({ message: string; status?: number } | null)[]) {
		const sent: string[] = [];
		return {
			sent,
			upload: async (path: string) => {
				sent.push(path);
				return { error: answers[sent.length - 1] ?? null };
			},
			remove: async () => {}
		};
	}

	it('si la foto ya quedó guardada en un envío anterior, se da por subida', async () => {
		const target = bucket([{ message: 'The resource already exists', status: 400 }]);
		await expect(storeFile(target, 'products/a/1-a.webp', blob, undefined, now)).resolves.toBeUndefined();
	});

	it('si se corta la señal, vuelve a enviar la misma foto con la misma ruta', async () => {
		const target = bucket([{ message: 'Failed to fetch' }, { message: 'The resource already exists' }]);
		await storeFile(target, 'products/a/1-a.webp', blob, undefined, now);
		expect(target.sent).toEqual(['products/a/1-a.webp', 'products/a/1-a.webp']);
	});

	it('tras tres intentos sin señal, falla y conserva el motivo', async () => {
		const target = bucket(Array(5).fill({ message: 'Failed to fetch' }));
		await expect(storeFile(target, 'a.webp', blob, undefined, now)).rejects.toThrow('Failed to fetch');
		expect(target.sent).toHaveLength(3);
	});

	it('sin permiso no insiste', async () => {
		const target = bucket([{ message: 'new row violates row-level security policy', status: 403 }]);
		await expect(storeFile(target, 'a.webp', blob, undefined, now)).rejects.toMatchObject({ status: 403 });
		expect(target.sent).toHaveLength(1);
	});
});

describe('guardar un producto con mala señal', () => {
	const payload = {
		id: 'cinta', name: 'CINTA', category: 'materials', description: '', sku: '', unitLabel: 'UNIDAD', basePrice: 4, isActive: true, isFeatured: false,
		stock: null, stockStatus: 'in_stock', priceIsEstimate: false, isNew: true, imageUrl: 'products/cinta/1-a.webp',
		priceTiers: [{ minQuantity: 12, unitPrice: 3.5, label: 'DOCENA' }],
		variants: [{ id: 'v-1', name: 'ROJO', sku: 'A1', stock: null, stockStatus: 'in_stock', isActive: true, priceTiers: [], imageUrl: 'products/cinta/variants/1-b.webp' }]
	};
	const stored = {
		id: 'uuid', slug: 'cinta', updated_at: '2026-12-23T00:00:00Z', name: 'CINTA', description: '', sku: null, sale_unit: 'UNIDAD', base_price: 4, active: true, featured: false,
		stock_count: null, stock_status: 'in_stock', price_is_reference: false, cover_path: 'products/cinta/1-a.webp', category: { slug: 'materials' }, family_presentations: [],
		family_price_tiers: [{ min_qty: 12, unit_price: 3.5, label: 'DOCENA' }],
		variants: [{ slug: 'v-1', name: 'ROJO', sku: 'A1', stock_count: null, stock_status: 'in_stock', active: true, sort_order: 0, image_path: 'products/cinta/variants/1-b.webp', base_price: null, sale_unit: null, variant_price_tiers: [] }]
	};
	function db(errors: ({ code?: string; message: string } | null)[], row: unknown = stored) {
		let calls = 0;
		const client = {
			rpc: async () => {
				const error = errors[calls++] ?? null;
				return { data: error ? null : [{ id: 'uuid', slug: 'cinta', updated_at: 'x' }], error };
			},
			from: () => ({ select: () => ({ eq: async () => ({ data: row === null ? [] : [row], error: null }) }) })
		} as unknown as AdminDb;
		return { client, calls: () => calls };
	}
	const duplicate = { code: '23505', message: 'Ya existe un producto con ese identificador.' };
	const stale = { code: '40001', message: 'Otro administrador modificó este producto.' };

	it('si el primer envío sí se guardó, el segundo no lo cuenta como error', async () => {
		await expect(saveFamily(db([duplicate]).client, payload, now)).resolves.toMatchObject({ slug: 'cinta' });
		await expect(saveFamily(db([stale]).client, { ...payload, isNew: false }, now)).resolves.toMatchObject({ slug: 'cinta' });
	});

	it('si se corta la señal, insiste solo', async () => {
		const cut = db([{ message: 'TypeError: Failed to fetch' }, duplicate]);
		await expect(saveFamily(cut.client, payload, now)).resolves.toMatchObject({ slug: 'cinta' });
		expect(cut.calls()).toBe(2);
	});

	it('si lo guardado es de otra persona, el choque se sigue avisando', async () => {
		await expect(saveFamily(db([duplicate], { ...stored, cover_path: 'products/cinta/9-z.webp' }).client, payload, now)).rejects.toMatchObject({ kind: 'duplicate' });
		await expect(saveFamily(db([stale], { ...stored, base_price: 5 }).client, payload, now)).rejects.toMatchObject({ kind: 'conflict' });
		await expect(saveFamily(db([stale], null).client, payload, now)).rejects.toMatchObject({ kind: 'conflict' });
	});

	it('reconoce un guardado real: la base devuelve claves en otro orden, fechas y campos de más', () => {
		// Copiado del panel y de la base reales el 2026-12-23 (producto de prueba oculto).
		const tier = { id: 't', family_id: 'f', created_at: '2026-12-23T03:56:11.94587+00:00' };
		const variant = { family_id: 'f', active: true, color_hex: null, prep_days: null, sale_unit: null, attributes: {}, base_price: null, production_points: null, price_is_reference: false, variant_price_tiers: [] };
		const row = {
			id: 'f', sku: null, kind: 'material', name: 'PRUEBA INTERNA CLAUDE', slug: 'prueba-interna-claude', tags: [], active: false, category: { slug: 'materials' }, featured: false, prep_days: 0, sale_unit: 'UNIDAD',
			attributes: { module: 'materials' }, base_price: 5.5, cover_path: 'products/prueba-interna-claude/1-producto.webp', sort_order: 500, updated_at: '2026-12-23T03:56:40.703915+00:00', description: 'PRODUCTO DE PRUEBA',
			starting_at: false, stock_count: null, stock_status: 'in_stock', production_points: 0, price_is_reference: false, family_presentations: [],
			family_price_tiers: [{ ...tier, label: 'CAJÓN', min_qty: 200, unit_price: 4 }, { ...tier, label: 'DOCENA', min_qty: 12, unit_price: 4.5 }],
			variants: [
				{ ...variant, sku: 'PRUEBA-R', name: 'ROJO', slug: 'variante-1', sort_order: 1, stock_count: 7, stock_status: 'in_stock', image_path: 'products/prueba-interna-claude/variants/1-rojo.webp' },
				{ ...variant, sku: null, name: 'AZUL', slug: 'variante-2', sort_order: 0, stock_count: null, stock_status: 'out_of_stock', image_path: 'products/prueba-interna-claude/variants/1-azul.webp' }
			]
		};
		const sent = { colorHex: null, priceOverride: null, priceIsEstimate: false, leadDays: null, productionPoints: null, attributes: {}, isActive: true, priceTiers: [] };
		const payload = {
			id: 'prueba-interna-claude', name: 'PRUEBA INTERNA CLAUDE', category: 'materials', description: 'PRODUCTO DE PRUEBA', sku: '', unitLabel: 'UNIDAD', basePrice: 5.5, startingAt: false, priceIsEstimate: false,
			priceTiers: [{ minQuantity: 12, unitPrice: 4.5, label: 'DOCENA' }, { minQuantity: 200, unitPrice: 4, label: 'CAJÓN' }],
			variants: [{ ...sent, id: 'variante-2', name: 'AZUL', sku: '', stock: null, stockStatus: 'out_of_stock' }, { ...sent, id: 'variante-1', name: 'ROJO', sku: 'PRUEBA-R', stock: 7, stockStatus: 'in_stock' }],
			stock: null, stockStatus: 'in_stock', leadDays: 0, productionPoints: 0, isActive: false, isFeatured: false, tags: [], attributes: { module: 'materials' }, isNew: false, sortOrder: 500, expectedUpdatedAt: '2026-12-23T03:56:11.94587+00:00'
		};
		expect(savedMatches(row, payload)).toBe(true);
		expect(savedMatches(row, { ...payload, variants: [...payload.variants].reverse() })).toBe(false);
	});

	it('cualquier diferencia cuenta como distinto', () => {
		expect(savedMatches(stored, payload)).toBe(true);
		const variant = stored.variants[0]!;
		for (const change of [
			{ name: 'OTRA' }, { description: 'x' }, { sku: 'Z' }, { sale_unit: 'ROLLO' }, { active: false }, { featured: true }, { stock_count: 3 }, { stock_status: 'out_of_stock' },
			{ price_is_reference: true }, { category: { slug: 'cajas' } }, { slug: 'otro' }, { family_price_tiers: [] }, { family_price_tiers: [{ min_qty: 12, unit_price: 3, label: 'DOCENA' }] },
			{ variants: [] }, { variants: [variant, { ...variant, slug: 'v-2' }] }, { variants: [{ ...variant, name: 'AZUL' }] }, { variants: [{ ...variant, active: false }] }, { variants: [{ ...variant, image_path: null }] }
		]) expect(savedMatches({ ...stored, ...change }, payload), JSON.stringify(change)).toBe(false);
	});
});
