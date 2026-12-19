import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { AdminSaveError, saveFamily, withTimeout, type AdminDb } from '../../src/lib/admin/data.ts';
import {
	addTier,
	autoPackLabel,
	buildPayload,
	draftFromRaw,
	emptyDraft,
	familyStockStatus,
	newPresentation,
	newProductSlug,
	newVariantDraft,
	normalizedDocumentId,
	priceWarnings,
	tierHint,
	validateDraft
} from '../../src/lib/admin/form.ts';
import type { AdminRaw } from '../../src/lib/admin/types.ts';

const raw = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as AdminRaw;
const payloadOf = (slug: string) => {
	const draft = draftFromRaw(raw, slug);
	if (!draft) throw new Error(`falta ${slug}`);
	return { draft, payload: buildPayload(draft) as Record<string, unknown> & { presentations?: Record<string, unknown>[]; variants: Record<string, unknown>[] } };
};

describe('EDI-02: abrir y guardar sin cambios no altera la familia', () => {
	for (const slug of ['cinta-organza-con-perlas', 'cinta-estampada-lujo', 'cinta-eternal-love', 'tiza-difuminador', 'mariposas-decorativas', 'frases-en-vinil']) {
		it(`${slug} conserva check_availability`, () => {
			const family = raw.families.find((row) => row.slug === slug);
			expect(family?.stock_status).toBe('check_availability');
			expect(payloadOf(slug).payload.stockStatus).toBe('check_availability');
		});
	}

	it('en TODAS las familias el payload de familia coincide con la base', () => {
		for (const family of raw.families) {
			const { payload } = payloadOf(family.slug);
			expect([family.slug, payload.stockStatus]).toEqual([family.slug, family.stock_status]);
			expect([family.slug, payload.isActive, payload.isFeatured, payload.sku, payload.unitLabel]).toEqual([
				family.slug,
				family.active,
				family.featured,
				(family.sku ?? '').trim().toUpperCase(),
				family.sale_unit
			]);
			expect(Number(payload.basePrice)).toBe(Number(family.base_price));
		}
	});

	it('si una variante cambia de disponibilidad la familia se recalcula', () => {
		const { draft } = payloadOf('cinta-organza-con-perlas');
		draft.variants[0].status = 'in_stock';
		expect(familyStockStatus(draft)).toBe('in_stock');
	});

	it('todas las activas en «Consultar» o «Por encargo» dan check_availability', () => {
		const draft = emptyDraft();
		const a = newVariantDraft('a');
		const b = newVariantDraft('b');
		a.status = 'check_availability';
		b.status = 'made_to_order';
		draft.variants = [a, b];
		expect(familyStockStatus(draft)).toBe('check_availability');
	});
});

describe('productos por paquete conservan sus datos', () => {
	it('perlas decorativas', () => {
		const family = raw.families.find((row) => row.name.toLowerCase().includes('perlas decorativas'));
		const { payload } = payloadOf(family!.slug);
		expect((payload.presentations ?? []).map((pack) => [pack.contentQuantity, pack.price])).toEqual([
			[1800, 30],
			[100, 3],
			[300, 8]
		]);
	});
	it('alambre floral', () => {
		const { payload } = payloadOf('alambre-floral');
		expect((payload.presentations ?? []).map((pack) => [pack.contentQuantity, pack.price])).toEqual([
			[null, 35],
			[25, 8],
			[50, 13],
			[100, 26]
		]);
	});
	it('limpiapipas premium conserva sus 34 variantes', () => {
		const { payload } = payloadOf('limpiapipas-premium-8mm');
		expect(payload.variants).toHaveLength(34);
	});
	it('cinta satinada conserva todas sus variantes', () => {
		const family = raw.families.find((row) => /satinada/i.test(row.name));
		const { payload, draft } = payloadOf(family!.slug);
		expect(payload.variants).toHaveLength(draft.variants.length);
		expect(draft.variants.length).toBeGreaterThan(40);
	});
});

describe('EDI-04: presentaciones', () => {
	it('exige al menos una presentación publicada', () => {
		const { draft } = payloadOf('alambre-floral');
		draft.presentations = [];
		expect(validateDraft(draft).banner).toMatch(/al menos una presentación/);
		draft.presentations = [newPresentation([])];
		draft.presentations[0].price = '8';
		draft.presentations[0].label = 'X';
		expect(validateDraft(draft).banner).toBeNull();
		draft.presentations[0].isActive = false;
		expect(validateDraft(draft).banner).toMatch(/al menos una presentación/);
	});
	it('el precio del paquete nunca se divide entre piezas', () => {
		const { draft } = payloadOf('alambre-floral');
		draft.presentations![0].price = '40';
		const sent = buildPayload(draft).presentations as { price: number }[];
		expect(sent[0].price).toBe(40);
		expect(sent[1].price).toBe(8);
	});
});

describe('EDI-09/10: validación de precios', () => {
	const base = () => {
		const draft = emptyDraft();
		draft.name = 'X';
		draft.basePrice = '8';
		return draft;
	};
	it('rechaza 4.999, 1e2, tope y negativos en el precio base', () => {
		for (const bad of ['4.999', '1e2', '99999999999', '-1', 'abc']) {
			const draft = base();
			draft.basePrice = bad;
			expect(validateDraft(draft).fields.basePrice, bad).toBeTruthy();
		}
		for (const good of ['8', '8.5', '8,50', '0', '999999.99']) {
			const draft = base();
			draft.basePrice = good;
			expect(validateDraft(draft).fields.basePrice, good).toBeUndefined();
		}
	});
	it('marca el campo culpable en escalas y paquetes', () => {
		const draft = base();
		draft.tiers = [...addTier([], 12), ...addTier(addTier([], 12), 12).slice(0, 0)];
		draft.tiers[0].unitPrice = '1e2';
		expect(validateDraft(draft).fields[`tier:${draft.tiers[0].key}:unitPrice`]).toBeTruthy();
		draft.tiers[0].unitPrice = '4';
		draft.tiers.push({ ...addTier([], 12)[0], key: 'otra', unitPrice: '3' });
		const fields = validateDraft(draft).fields;
		expect(fields['tier:otra:quantity']).toBe('Esta cantidad está repetida.');
		const { draft: pack } = payloadOf('alambre-floral');
		pack.presentations![1].price = '8.999';
		expect(validateDraft(pack).fields[`pack:${pack.presentations![1].key}:price`]).toBeTruthy();
		pack.presentations![1].price = '0';
		expect(validateDraft(pack).fields[`pack:${pack.presentations![1].key}:price`]).toBeTruthy();
	});
	it('textos corregidos', () => {
		const draft = base();
		draft.tiers = addTier([], 12);
		draft.tiers[0].unitPrice = '';
		expect(validateDraft(draft).banner).toBe('Revisa las cantidades y precios por unidad del producto.');
		draft.tiers[0].unitPrice = '4';
		draft.tiers[0].quantity = '1';
		expect(validateDraft(draft).fields[`tier:${draft.tiers[0].key}:quantity`]).toBe('Usa un número entero de 2 o más.');
		draft.tiers[0].quantity = '12.5';
		expect(validateDraft(draft).fields[`tier:${draft.tiers[0].key}:quantity`]).toBe('Usa un número entero de 2 o más.');
	});
	it('avisa sin bloquear si la escala no es menor que el precio base o el precio es 0', () => {
		const draft = base();
		draft.tiers = addTier([], 6);
		draft.tiers[0].unitPrice = '9.5';
		expect(priceWarnings(draft)[0]).toMatch(/no es menor que el precio base/);
		expect(validateDraft(draft).banner).toBeNull();
		draft.tiers = [];
		draft.basePrice = '0';
		expect(priceWarnings(draft)[0]).toMatch(/Precio por revisar/);
		draft.priceIsEstimate = true;
		expect(priceWarnings(draft)).toEqual([]);
	});
});

describe('EDI-11 y EDI-25: etiquetas y unidad real', () => {
	it('etiqueta automática de paquete', () => {
		expect(autoPackLabel('1800', 'unidades')).toBe('Paquete (1.800 unidades)');
		expect(autoPackLabel('25', 'varillas')).toBe('Paquete (25 varillas)');
		expect(autoPackLabel('', 'x')).toBeNull();
		expect(autoPackLabel('100', '')).toBe('Paquete (100 unidades)');
	});
	it('el aviso de escala usa la unidad real de venta', () => {
		const tier = { quantity: '12', unitPrice: '4.5' };
		expect(tierHint(tier)).toBe('Docena · Total S/ 54.00 (12 × S/ 4.50)');
		// Docena y Ciento se conservan del original; otras cantidades usan la unidad real.
		expect(tierHint(tier, 'PAQUETE')).toBe('Docena · Total S/ 54.00 (12 × S/ 4.50)');
		expect(tierHint({ quantity: '25', unitPrice: '4.50' }, 'PAQUETE')).toBe('25 paquetes · Total S/ 112.50 (25 × S/ 4.50)');
		expect(tierHint({ quantity: '50', unitPrice: '4.50' }, 'ROLLO')).toBe('50 rollos · Total S/ 225.00 (50 × S/ 4.50)');
		expect(tierHint(tier, 'UNIDAD')).toBe('Docena · Total S/ 54.00 (12 × S/ 4.50)');
	});
});

describe('EDI-15: identificador', () => {
	it('conserva letras con tilde y ñ', () => {
		expect(normalizedDocumentId('Corona Pequeña Ñandú')).toBe('corona-pequena-nandu');
		expect(normalizedDocumentId('Árbol')).toBe('arbol');
		expect(newProductSlug({ sku: '', name: 'Corona Pequeña Ñandú' })).toBe('corona-pequena-nandu');
		expect(normalizedDocumentId('日本語')).toBe('');
	});
});

describe('EDI-08/16: errores y tiempo límite', () => {
	const db = (error: { code?: string; message: string }): AdminDb => ({
		from: () => ({ select: async () => ({ data: [], error: null }) }),
		rpc: async () => ({ data: null, error })
	});
	it('traduce errores del servidor sin mostrar texto técnico', async () => {
		const network = await saveFamily(db({ message: 'TypeError: Failed to fetch' }), {}).catch((e: unknown) => e);
		expect(network).toBeInstanceOf(AdminSaveError);
		expect((network as AdminSaveError).message).toMatch(/no hay conexión/);
		expect((network as AdminSaveError).message).not.toMatch(/TypeError/);
		const server = await saveFamily(db({ message: 'Error interno del servidor' }), {}).catch((e: unknown) => e);
		expect((server as AdminSaveError).message).not.toMatch(/interno del servidor/);
		expect((server as AdminSaveError).detail).toMatch(/interno/);
	});
	it('withTimeout rechaza por tiempo y por cancelación', async () => {
		vi.useFakeTimers();
		const never = new Promise<never>(() => {});
		const timed = withTimeout(never, 1000).catch((e: Error) => e.name);
		await vi.advanceTimersByTimeAsync(1001);
		expect(await timed).toBe('TimeoutError');
		const controller = new AbortController();
		const aborted = withTimeout(never, 10_000, controller.signal).catch((e: Error) => e.name);
		controller.abort();
		expect(await aborted).toBe('AbortError');
		vi.useRealTimers();
		await expect(withTimeout(Promise.resolve(7), 1000)).resolves.toBe(7);
	});
});
