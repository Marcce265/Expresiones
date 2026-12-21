import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	addTier,
	buildPayload,
	draftFromRaw,
	draftSnapshot,
	emptyDraft,
	familyStockStatus,
	newProductSlug,
	newVariantDraft,
	normalizedDocumentId,
	parseDecimal,
	presentationName,
	replaceImage,
	tierHint,
	validateDraft
} from '../../src/lib/admin/form.ts';
import { duplicateMessage, globalOrderAfterMove, moveItem, saveFamily, type AdminDb } from '../../src/lib/admin/data.ts';
import { assertSafeBytes, assertValidUpload, buildImagePath, fitWithin } from '../../src/lib/admin/images.ts';
import { RateLimiter } from '../../src/lib/admin/access.ts';
import type { AdminRaw } from '../../src/lib/admin/types.ts';

const raw = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as AdminRaw;

describe('cálculo de totales por cantidad', () => {
	it('replica el resumen del editor original', () => {
		expect(tierHint({ quantity: '12', unitPrice: '4.50' })).toBe('Docena · Total S/ 54.00 (12 × S/ 4.50)');
		expect(tierHint({ quantity: '100', unitPrice: '4.30' })).toBe('Ciento · Total S/ 430.00 (100 × S/ 4.30)');
		expect(tierHint({ quantity: '200', unitPrice: '4.00' })).toBe('200 unidades · Total S/ 800.00 (200 × S/ 4.00)');
		expect(tierHint({ quantity: '6', unitPrice: '3,50' })).toBe('Media docena · Total S/ 21.00 (6 × S/ 3.50)');
		expect(tierHint({ quantity: '12', unitPrice: '3.08' })).toBe('Docena · Total S/ 36.96 (12 × S/ 3.08)');
		expect(tierHint({ quantity: '', unitPrice: '3' })).toBe('Completa cantidad y precio por unidad.');
		expect(presentationName(1)).toBe('Unidad');
	});

	it('los atajos no repiten cantidades y «Otra cantidad» salta las usadas', () => {
		const withDozen = addTier([], 12);
		expect(addTier(withDozen, 12)).toHaveLength(1);
		const other = addTier(addTier(withDozen, null), null);
		expect(other.map((tier) => tier.quantity)).toEqual(['12', '2', '3']);
	});

	it('interpreta decimales con coma o punto', () => {
		expect(parseDecimal('4,5')).toBe(4.5);
		expect(parseDecimal('')).toBeNull();
		expect(parseDecimal('abc')).toBeNull();
	});
});

describe('mapeo snapshot → formulario → carga útil', () => {
	it('LIMPIAPIPAS con 34 variantes vuelve sin pérdida', () => {
		const draft = draftFromRaw(raw, 'limpiapipas-premium-8mm');
		expect(draft).not.toBeNull();
		if (!draft) return;
		expect(draft.variants).toHaveLength(34);
		const payload = buildPayload(draft);
		const family = raw.families.find((row) => row.slug === 'limpiapipas-premium-8mm');
		expect(payload).toMatchObject({
			id: 'limpiapipas-premium-8mm',
			name: 'LIMPIAPIPAS PREMIUM',
			category: 'materials',
			sku: 'XS',
			basePrice: 5,
			unitLabel: 'PAQUETE',
			stockStatus: 'in_stock',
			isActive: true,
			isFeatured: true,
			sortOrder: 10,
			isNew: false,
			expectedUpdatedAt: family?.updated_at,
			tags: family?.tags
		});
		expect(payload.attributes).toMatchObject({ ...family?.attributes, module: 'materials' });
		expect(payload.priceTiers).toEqual([
			{ minQuantity: 12, unitPrice: 4.5, label: 'DESDE 12' },
			{ minQuantity: 100, unitPrice: 4.3, label: 'DESDE 100' },
			{ minQuantity: 200, unitPrice: 4, label: 'DESDE 200' }
		]);
		// Sin foto nueva no viaja ninguna ruta de imagen.
		expect(payload).not.toHaveProperty('imageUrl');
		expect(payload).not.toHaveProperty('coverThumbPath');
		const variants = payload.variants as Record<string, unknown>[];
		expect(variants).toHaveLength(34);
		const sourceVariants = raw.variants
			.filter((row) => row.family_id === family?.id)
			.sort((a, b) => a.sort_order - b.sort_order);
		variants.forEach((variant, index) => {
			const source = sourceVariants[index];
			expect(variant).toMatchObject({
				id: source.slug,
				name: source.name,
				sku: source.sku,
				stockStatus: source.stock_status,
				isActive: source.active,
				colorHex: null,
				priceOverride: null,
				attributes: source.attributes,
				priceTiers: []
			});
			expect(variant).not.toHaveProperty('imageUrl');
		});
		expect(familyStockStatus(draft)).toBe('in_stock');
	});

	it('producto único: sin variantes, disponibilidad propia y escalas intactas', () => {
		const draft = draftFromRaw(raw, 'corona-perlada-plateada');
		expect(draft?.variants).toEqual([]);
		if (!draft) return;
		const payload = buildPayload(draft);
		expect(payload.variants).toEqual([]);
		expect(payload).not.toHaveProperty('presentations');
		expect(payload.name).toBe('CORONA 5CM PLATEADA');
		expect(payload.attributes).toMatchObject({ module: 'materials', catalogGroup: 'ACCESORIOS' });
		expect(payload.stockStatus).toBe(draft.stockStatus);
		const again = draftFromRaw(raw, 'corona-perlada-plateada');
		expect(again && draftSnapshot(again)).toBe(draftSnapshot(draft));
	});

	it('familias por paquete conservan presentaciones, precio base y variantes ocultas', () => {
		const draft = draftFromRaw(raw, 'perlas-decorativas');
		expect(draft?.presentations).toHaveLength(3);
		if (!draft) return;
		const payload = buildPayload(draft);
		expect(payload.basePrice).toBe(30);
		expect(payload.presentations).toEqual(
			raw.presentations
				.filter((row) => row.family_id === raw.families.find((f) => f.slug === 'perlas-decorativas')?.id)
				.map((row) => ({
					key: row.key,
					label: row.label,
					contentQuantity: row.content_quantity,
					contentUnit: row.content_unit,
					price: Number(row.price),
					isActive: true,
					// Siempre viaja la unidad guardada tal cual (null = paquete): sin cambios no se reescribe nada.
					saleUnit: row.sale_unit ?? null
				}))
		);
		const wire = draftFromRaw(raw, 'alambre-floral');
		expect(wire?.presentations).toHaveLength(4);
		expect(wire && validateDraft(wire).banner).toBeNull();
	});

	it('la categoría del producto es la de su category_id y se guarda con ese identificador', () => {
		const withCategories: AdminRaw = {
			...raw,
			categories: ['materials', 'korean_paper', 'crowns'].map((slug, index) => ({ id: `cat-${slug}`, slug, name: slug, active: true, sort_order: index })),
			families: raw.families.map((row) => ({ ...row, category_id: /korean_paper/.test(String(row.attributes?.module)) ? 'cat-korean_paper' : 'cat-materials' }))
		};
		const paper = draftFromRaw(withCategories, 'papel-coreano-m-01');
		expect(paper?.category).toBe('korean_paper');
		if (!paper) return;
		const payload = buildPayload(paper);
		expect(payload.category).toBe('korean_paper');
		expect(payload.attributes).toMatchObject({ module: 'korean_paper', catalogGroup: 'Papel Coreano' });
		paper.category = 'crowns';
		expect(buildPayload(paper)).toMatchObject({ category: 'crowns', attributes: { module: 'crowns', catalogGroup: 'Coronas' } });
		paper.category = 'cajas-de-regalo';
		const custom = buildPayload(paper);
		expect(custom.category).toBe('cajas-de-regalo');
		expect(custom.attributes).toMatchObject({ module: 'cajas-de-regalo' });
		expect(custom.attributes).not.toHaveProperty('catalogGroup');
		// Sin category_id vale la regla antigua por attributes.module.
		const legacy = draftFromRaw({ ...withCategories, families: withCategories.families.map((row) => ({ ...row, category_id: '' })) }, 'papel-coreano-m-01');
		expect(legacy?.category).toBe('korean_paper');
	});

	it('una foto nueva envía ruta principal y derivadas; solo entonces', () => {
		const draft = draftFromRaw(raw, 'limpiapipas-premium-8mm');
		if (!draft) return;
		draft.image = replaceImage('products/x/1-a.webp', 'products/x/thumbnails/1-a.webp');
		draft.variants[0].image = replaceImage('products/x/variants/2-b.webp', 'products/x/variants/thumbnails/2-b.webp');
		const payload = buildPayload(draft);
		expect(payload).toMatchObject({
			imageUrl: 'products/x/1-a.webp',
			coverDetailPath: 'products/x/1-a.webp',
			coverThumbPath: 'products/x/thumbnails/1-a.webp'
		});
		expect((payload.variants as Record<string, unknown>[])[0]).toMatchObject({
			imageUrl: 'products/x/variants/2-b.webp',
			detailPath: 'products/x/variants/2-b.webp',
			thumbPath: 'products/x/variants/thumbnails/2-b.webp'
		});
		expect((payload.variants as Record<string, unknown>[])[1]).not.toHaveProperty('imageUrl');
	});

	it('producto nuevo: isNew, sin orden ni versión, identificador del SKU o del nombre', () => {
		const draft = emptyDraft('crowns');
		draft.name = ' Corona Ñandú 5cm ';
		draft.basePrice = '12,5';
		// «Ñandú» se normaliza (NFD) en lugar de perder letras.
		expect(newProductSlug(draft)).toBe('corona-nandu-5cm');
		draft.sku = 'CAT-900';
		expect(newProductSlug(draft)).toBe('cat-900');
		const payload = buildPayload(draft, newProductSlug(draft));
		expect(payload).toMatchObject({ id: 'cat-900', isNew: true, basePrice: 12.5, name: 'CORONA ÑANDÚ 5CM', unitLabel: 'UNIDAD' });
		expect(payload).not.toHaveProperty('sortOrder');
		expect(payload).not.toHaveProperty('expectedUpdatedAt');
		expect(normalizedDocumentId('  Hola Mundo! ')).toBe('hola-mundo');
	});

	it('la disponibilidad de la familia sale de sus opciones activas', () => {
		const draft = emptyDraft();
		const a = newVariantDraft('a');
		const b = newVariantDraft('b');
		draft.variants = [a, b];
		expect(familyStockStatus(draft)).toBe('in_stock');
		a.status = 'out_of_stock';
		b.status = 'low_stock';
		expect(familyStockStatus(draft)).toBe('low_stock');
		b.active = false;
		expect(familyStockStatus(draft)).toBe('out_of_stock');
	});
});

describe('validaciones del editor', () => {
	it('nombre y precio base obligatorios', () => {
		const draft = emptyDraft();
		const { fields } = validateDraft(draft);
		expect(fields.name).toBe('Este campo es obligatorio.');
		expect(fields.basePrice).toBe('Ingresa un monto válido.');
	});

	it('escalas: mínimo 2, repetidas y códigos de variante duplicados', () => {
		const draft = emptyDraft();
		draft.name = 'X';
		draft.basePrice = '5';
		draft.tiers = [addTier([], 12)[0], addTier([], 12)[0]];
		draft.tiers.forEach((tier) => (tier.unitPrice = '4'));
		expect(validateDraft(draft).banner).toBe('La cantidad 12 está repetida en el producto.');
		draft.tiers[1].quantity = '1';
		expect(validateDraft(draft).fields[`tier:${draft.tiers[1].key}:quantity`]).toBe('Usa un número entero de 2 o más.');
		expect(validateDraft(draft).banner).toBe('Revisa las cantidades y precios por unidad del producto.');
		draft.tiers = [];
		const first = newVariantDraft('uno');
		const second = newVariantDraft('dos');
		first.name = 'ROJO';
		second.name = 'AZUL';
		first.sku = 'xs-1';
		second.sku = 'XS-1';
		draft.variants = [first, second];
		expect(validateDraft(draft).banner).toBe(
			'El código XS-1 está repetido en “ROJO” y “AZUL”. Cada opción necesita un código distinto.'
		);
		second.sku = 'XS-2';
		expect(validateDraft(draft).banner).toBeNull();
		second.name = ' ';
		expect(validateDraft(draft).fields[`variant:${second.key}:name`]).toBe('Este campo es obligatorio.');
	});

	it('paquetes: precio positivo con hasta dos decimales', () => {
		const draft = draftFromRaw(raw, 'perlas-decorativas');
		if (!draft?.presentations) throw new Error('sin presentaciones');
		draft.presentations[0].price = '0';
		expect(validateDraft(draft).banner).toBe('Usa precios positivos con hasta dos decimales.');
		draft.presentations[0].price = '3.456';
		expect(validateDraft(draft).banner).toBe('Usa precios positivos con hasta dos decimales.');
		draft.presentations[0].price = '3.5';
		expect(validateDraft(draft).banner).toBeNull();
	});
});

describe('guardado, conflicto y orden', () => {
	const fake = (error: { code?: string; message: string; details?: string }): AdminDb => ({
		from: () => ({ select: async () => ({ data: [], error: null }) }),
		rpc: async () => ({ data: null, error })
	});

	it('traduce 40001, 23505 y 42501', async () => {
		await expect(saveFamily(fake({ code: '40001', message: 'x' }), { id: 'a' })).rejects.toMatchObject({
			kind: 'conflict',
			message: 'Otro administrador modificó este producto. Recarga antes de guardar.'
		});
		await expect(
			saveFamily(fake({ code: '23505', message: 'Ya existe un producto con ese identificador.' }), { id: 'abc', isNew: true })
		).rejects.toMatchObject({ kind: 'duplicate', message: 'Ya existe un producto con el código abc.' });
		expect(duplicateMessage({ code: '23505', message: 'dup', details: 'Key (lower(sku))=(xs-1) already exists.' }, 'a', false)).toBe(
			'El código xs-1 ya está usado por otra opción del catálogo. Escribe un código diferente y vuelve a guardar.'
		);
		await expect(saveFamily(fake({ code: '42501', message: 'sin permiso' }), { id: 'a' })).rejects.toMatchObject({ kind: 'forbidden' });
	});

	it('reordena dentro del módulo sin mover el resto', () => {
		expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
		expect(globalOrderAfterMove(['a', 'x', 'b', 'y', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'x', 'a', 'y', 'b']);
	});
});

describe('imágenes', () => {
	it('lado largo 2000/480 sin agrandar', () => {
		expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
		expect(fitWithin(3000, 4000, 480)).toEqual({ width: 360, height: 480 });
		expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
	});

	it('ruta única bajo products/<slug>', () => {
		expect(buildImagePath({ folder: 'products/Mi Prod/variants', fileName: 'Foto Verde.JPG', timestampMicros: 17 })).toBe(
			'products/mi-prod/variants/17-foto-verde.webp'
		);
	});

	it('valida tamaño, tipo y archivos camuflados', () => {
		expect(() => assertValidUpload({ size: 31 * 1024 * 1024, type: 'image/png', name: 'a.png' })).toThrow('30 MB');
		expect(() => assertValidUpload({ size: 10, type: 'image/gif', name: 'a.gif' })).toThrow('JPG, PNG, WebP o HEIC');
		expect(assertValidUpload({ size: 10, type: '', name: 'a.jpeg' })).toBe('image/jpeg');
		expect(() => assertSafeBytes(new TextEncoder().encode('<svg onload=x>'))).toThrow();
		expect(() => assertSafeBytes(new Uint8Array([0x4d, 0x5a, 1, 2]))).toThrow();
		expect(() => assertSafeBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]))).not.toThrow();
	});
});

describe('límite de intentos', () => {
	it('5 por minuto', () => {
		let now = 0;
		const limiter = new RateLimiter(() => now);
		for (let i = 0; i < 5; i++) limiter.enforce('login', 5, 60_000, 'tope');
		expect(() => limiter.enforce('login', 5, 60_000, 'tope')).toThrow('tope');
		now = 61_000;
		expect(() => limiter.enforce('login', 5, 60_000, 'tope')).not.toThrow();
	});
});
