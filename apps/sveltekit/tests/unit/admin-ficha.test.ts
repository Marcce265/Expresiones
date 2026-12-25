import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adaptSnapshot } from '../../src/lib/catalog/adapter.ts';
import { packedVariantId, resolveQuoteLines } from '../../src/lib/domain/pricing.ts';
import { buildPayload, draftFromRaw, duplicateDraft, emptyDraft, newVariantDraft, validateDraft } from '../../src/lib/admin/form.ts';
import { applyRows, chipsFor, countWords, eachText, isAvailable, isOne, isQuantityName, missing, newRow, packMeasures, priceMode, priceSummary, rowsFromDraft, saleMeasures, setAvailable, setMeasure, totalText, uniqueSlug } from '../../src/lib/admin/ficha.ts';
import { deContenido } from '../../src/lib/catalog/contenido.ts';
import { tierName } from '../../src/lib/catalog/bulk-savings.ts';
import { fichaOf, newFicha, revive, worthKeeping } from '../../src/lib/admin/fichas-store.ts';
import { frameRect, isFramed } from '../../src/lib/admin/images.ts';
import { unitWords } from '../../src/lib/admin/units.ts';
import type { AdminRaw, ProductDraft } from '../../src/lib/admin/types.ts';

const raw = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as AdminRaw;
const open = (slug: string) => draftFromRaw(raw, slug)!;
type Pack = { key: string; label: string; price: number; saleUnit: string | null; contentQuantity: number | null; contentUnit: string | null };
const packsOf = (draft: ProductDraft) => (buildPayload(draft, 'x').presentations ?? []) as Pack[];
const row = (measure: string, price: string, contains?: string) => ({ ...newRow(measure, price), ...(contains === undefined ? {} : { contains }) });

describe('ficha viva · abrir y publicar sin tocar precios no cambia nada', () => {
	for (const family of raw.families) {
		it(family.slug, () => {
			const draft = open(family.slug);
			expect(buildPayload(applyRows(draft, rowsFromDraft(draft)))).toEqual(buildPayload(open(family.slug)));
		});
	}
});

describe('ficha viva · cada precio con su medida', () => {
	it('un solo precio se guarda como siempre: precio base y unidad de venta', () => {
		const payload = buildPayload(applyRows(emptyDraft('cajas'), [row('Unidad', '3,50')]), 'x');
		expect(payload).toMatchObject({ basePrice: 3.5, unitLabel: 'UNIDAD', priceTiers: [], category: 'cajas', isActive: true });
		expect(payload.presentations).toBeUndefined();
	});

	const limpiapipas = () => [row('Unidad', '5'), row('Docena', '4.80'), row('Cajón', '4', '200'), row('Medio cajón', '4.30', '100')];

	it('cada medida es el nombre de una cantidad con descuento, en orden', () => {
		const draft = applyRows(emptyDraft(), limpiapipas());
		const payload = buildPayload(draft, 'x');
		expect(payload).toMatchObject({ basePrice: 5, unitLabel: 'UNIDAD' });
		expect(payload.presentations).toBeUndefined();
		expect(payload.priceTiers).toEqual([
			{ minQuantity: 12, unitPrice: 4.8, label: 'DOCENA' },
			{ minQuantity: 100, unitPrice: 4.3, label: 'MEDIO CAJÓN' },
			{ minQuantity: 200, unitPrice: 4, label: 'CAJÓN' }
		]);
		expect(validateDraft({ ...draft, name: 'X' })).toEqual({ fields: {}, banner: null });
	});

	it('el carrito cobra por unidad y baja el precio al llegar a cada cantidad', () => {
		const payload = buildPayload(applyRows(emptyDraft(), limpiapipas()), 'x');
		const base = structuredClone(raw.families[0]!);
		const catalog = adaptSnapshot(
			{
				version: 1, categories: [], settings: null, availability: null, variantPriceTiers: [], variants: [], presentations: [],
				families: [{ ...base, base_price: payload.basePrice }],
				familyPriceTiers: (payload.priceTiers as { minQuantity: number; unitPrice: number; label: string }[]).map((tier) => ({ family_id: base.id, min_qty: tier.minQuantity, unit_price: tier.unitPrice, label: tier.label }))
			} as never,
			{ supabaseUrl: 'https://x.test' }
		);
		const product = catalog.products[0]!;
		const total = (quantity: number) => resolveQuoteLines([{ productId: product.id, variantId: null, quantity, customization: '' }] as never, new Map([[product.id, product]]))[0]!.totalCents;
		expect([1, 11, 12, 99, 100, 199, 200, 201].map(total)).toEqual([500, 5500, 5760, 47520, 43000, 85570, 80000, 80400]);
	});

	it('acepta otra medida escrita a mano y cantidades sin nombre', () => {
		const custom = { ...newRow('', '3'), other: true, measure: 'Media bolsa', contains: '30' };
		const tiers = buildPayload(applyRows(emptyDraft(), [row('Rollo', '8'), custom, row('Por cantidad', '7', '3')]), 'x').priceTiers;
		expect(tiers).toEqual([{ minQuantity: 3, unitPrice: 7, label: 'DESDE 3' }, { minQuantity: 30, unitPrice: 3, label: 'MEDIA BOLSA' }]);
	});

	it('lo guardado se vuelve a abrir igual', () => {
		const base = raw.families[0]!;
		const payload = buildPayload(applyRows(emptyDraft(), limpiapipas()), 'x');
		const tiers = (payload.priceTiers as { minQuantity: number; unitPrice: number; label: string }[]).map((tier) => ({ family_id: base.id, min_qty: tier.minQuantity, unit_price: tier.unitPrice, label: tier.label }));
		const again = draftFromRaw({ ...raw, families: [{ ...base, base_price: 5, sale_unit: 'UNIDAD' }], variants: [], presentations: [], familyPriceTiers: tiers } as never, base.slug)!;
		expect(rowsFromDraft(again).map((item) => [item.measure, item.contains, item.price, item.other])).toEqual([
			['Unidad', '', '5.00', false],
			['Docena', '12', '4.80', false],
			['Medio cajón', '100', '4.30', false],
			['Cajón', '200', '4.00', false]
		]);
	});

	it('cambiar solo un precio conserva el nombre y la clave guardados', () => {
		const draft = open('alambre-floral');
		const rows = rowsFromDraft(draft);
		rows[1]!.price = '9';
		const packs = packsOf(applyRows(draft, rows));
		expect(packs[1]).toMatchObject({ key: 'pack-25', label: 'Paquete (25 varillas)', price: 9, contentUnit: 'varillas' });
		expect(packs[0]).toMatchObject({ key: 'kilo', label: '1 kg', saleUnit: 'KILO' });
	});

	it('agregar una medida conserva la cantidad de stock', () => {
		const draft = { ...open('di-01'), stock: '8' };
		const payload = buildPayload(applyRows(draft, [...rowsFromDraft(draft), row('Docena', '7')]));
		expect(payload).toMatchObject({ stock: 8, basePrice: 7.5 });
		expect(payload.priceTiers).toContainEqual({ minQuantity: 12, unitPrice: 7, label: 'DOCENA' });
	});
});

describe('ficha viva · arriba lo que se vende suelto, abajo las cantidades', () => {
	const words: Record<string, string> = { Unidad: 'unidades', Paquete: 'paquetes', Rollo: 'rollos', Kilo: 'kilos', Metro: 'metros', Plancha: 'planchas', Set: 'sets' };
	for (const base of saleMeasures) {
		for (const pack of packMeasures.filter((item) => item !== base)) {
			it(`${base} con ${pack}: cuenta ${words[base]} y se guarda y reabre igual`, () => {
				const own = ['Unidad', 'Metro'].includes(base) ? '' : '10';
				const rows = [row(base, '5', own), row(pack, '4', '24')];
				expect(countWords(rows).many).toBe(words[base]);
				const draft = { ...applyRows(emptyDraft(), rows), name: 'X' };
				expect(missing({ draft, rows, hasPhoto: true })).toBeNull();
				const payload = buildPayload(draft, 'x');
				expect(payload).toMatchObject({ basePrice: 5, unitLabel: base.toUpperCase() });
				expect(payload.priceTiers).toEqual([{ minQuantity: 24, unitPrice: 4, label: pack === 'Por cantidad' ? 'DESDE 24' : pack.toUpperCase() }]);
				expect(rowsFromDraft(draft).map((item) => [item.measure, item.contains])).toEqual([[base, own], [pack, '24']]);
			});
		}
	}

	it('la primera fila no ofrece cantidades', () => {
		expect(saleMeasures.filter(isQuantityName)).toEqual([]);
		expect(['Docena', 'media docena', 'Ciento', 'Medio cajón', 'cajon', 'Cajón grande'].every(isQuantityName)).toBe(true);
		expect(['Unidad', 'Rollo', 'Bolsa', 'Cajonera', 'Caja'].some(isQuantityName)).toBe(false);
	});

	it('un borrador antiguo con «Medio cajón» arriba cuenta unidades y explica cómo arreglarlo', () => {
		const rows = [row('Medio cajón', '12'), row('Docena', '11'), row('Cajón', '10', '200')];
		expect(countWords(rows)).toEqual({ one: 'unidad', many: 'unidades' });
		const draft = { ...emptyDraft(), name: 'X' };
		expect(missing({ draft, rows, hasPhoto: true })).toEqual({ field: `measure:${rows[0]!.key}`, message: 'Arriba va lo que cuesta una sola. Elige «Unidad» y agrega medio cajón abajo' });
		rows[0] = setMeasure(rows[0]!, 'Unidad');
		expect(missing({ draft, rows, hasPhoto: true })).toBeNull();
	});

	it('la misma medida no va arriba y abajo', () => {
		const rows = [row('Paquete', '5', '50'), row('Paquete', '4', '10')];
		expect(missing({ draft: { ...emptyDraft(), name: 'X' }, rows, hasPhoto: true })?.message).toBe('Paquete ya está arriba. Elige otra medida');
	});
});

describe('ficha viva · descuentos que ya existen', () => {
	it('se abren con su nombre y se puede cambiar solo el precio', () => {
		const draft = open('corona-perlada-plateada');
		expect(priceMode(draft)).toBe('units');
		const rows = rowsFromDraft(draft);
		expect(rows.map((item) => [item.measure, item.contains, item.price])).toEqual([
			['Unidad', '', '5.00'],
			['Media docena', '6', '3.50'],
			['Docena', '12', '3.08'],
			['Ciento', '100', '2.00']
		]);
		rows[2]!.price = '3';
		expect(buildPayload(applyRows(draft, rows)).priceTiers).toContainEqual({ minQuantity: 12, unitPrice: 3, label: 'DOCENA' });
	});

	it('«DESDE 3 PAQ.» se ve como cantidad, conserva su texto y se le puede poner nombre', () => {
		const slug = raw.families.find((family) => raw.familyPriceTiers.some((tier) => tier.family_id === family.id && tier.label === 'DESDE 3 PAQ.'))!.slug;
		const draft = open(slug);
		const rows = rowsFromDraft(draft);
		const index = rows.findIndex((item) => item.stored?.tier?.label === 'DESDE 3 PAQ.');
		expect(rows[index]).toMatchObject({ measure: 'Por cantidad', contains: '3' });
		rows[index] = { ...setMeasure(rows[index]!, 'Cajón'), contains: '3' };
		expect(buildPayload(applyRows(draft, rows)).priceTiers).toContainEqual(expect.objectContaining({ minQuantity: 3, label: 'CAJÓN' }));
	});

	it('la tienda muestra el nombre solo cuando lo hay', () => {
		expect(['CAJÓN', 'MEDIA DOCENA', 'DESDE 3 PAQ.', '100 UNIDADES', null].map((label) => tierName({ label }))).toEqual(['Cajón', 'Media docena', null, null, null]);
	});
});

describe('ficha viva · cuánto trae cada paquete', () => {
	const attributes = (draft: ProductDraft, rows: ReturnType<typeof rowsFromDraft>) => buildPayload(applyRows(draft, rows), 'x').attributes as Record<string, unknown>;
	const base = (slug: string) => {
		const draft = open(slug);
		return { draft, rows: rowsFromDraft(draft) };
	};

	it('lo que ya decía el producto sale lleno y se puede cambiar', () => {
		const { draft, rows } = base('limpiapipas-premium-8mm');
		expect(rows[0]).toMatchObject({ measure: 'Paquete', contains: '100', contentUnit: 'unidades' });
		expect(attributes(draft, rows)).toEqual(buildPayload(open('limpiapipas-premium-8mm')).attributes);
		expect(attributes(draft, [{ ...rows[0]!, contains: '50' }, ...rows.slice(1)])).toMatchObject({ contenido: '50 UNIDADES', ancho: '8 MM' });
		const paper = base('papel-coreano-m-02');
		expect(paper.rows[0]).toMatchObject({ contains: '20', contentUnit: 'pliegos' });
		expect(attributes(paper.draft, paper.rows).contenido).toBe('20 PLIEGOS POR PAQUETE');
	});

	it('se guarda en un producto que no lo decía, sin tocar precios ni descuentos', () => {
		const { draft, rows } = base('ganchos-para-foto');
		expect(rows[0]!.contains).toBe('');
		const before = buildPayload(open('ganchos-para-foto'));
		const after = buildPayload(applyRows(draft, [{ ...rows[0]!, contains: '100' }]));
		expect(after).toEqual({ ...before, attributes: { ...(before.attributes as object), contenido: '100 UNIDADES' } });
		expect(rowsFromDraft(applyRows(draft, [{ ...rows[0]!, contains: '100' }]))[0]).toMatchObject({ contains: '100', contentUnit: 'unidades' });
	});

	it('un rollo o una plancha son uno si no se dice más; una unidad no guarda nada', () => {
		expect(newRow('Rollo').contains).toBe('1');
		expect(['Unidad', 'Metro', 'Rollo', 'Plancha', 'Kilo', 'Paquete', 'Set'].map((item) => isOne(newRow(item)))).toEqual([true, true, true, true, false, false, false]);
		expect(attributes(emptyDraft(), [row('Rollo', '8')])).not.toHaveProperty('contenido');
		expect(attributes(emptyDraft(), [row('Rollo', '8', '')])).not.toHaveProperty('contenido');
		expect(attributes(emptyDraft(), [row('Rollo', '8', '12')]).contenido).toBe('12 UNIDADES');
		expect(attributes(emptyDraft(), [row('Paquete', '8', '1')]).contenido).toBe('1 UNIDAD');
		expect(base('floratape').rows[0]).toMatchObject({ measure: 'Rollo', contains: '1' });
		expect(attributes(emptyDraft(), [row('Unidad', '8')])).not.toHaveProperty('contenido');
		const { draft, rows } = base('limpiapipas-premium-8mm');
		expect(attributes(draft, [setMeasure(rows[0]!, 'Unidad'), ...rows.slice(1)])).not.toHaveProperty('contenido');
		expect(attributes(draft, [{ ...setMeasure(rows[0]!, 'Set'), contains: '100' }, ...rows.slice(1)]).contenido).toBe('100 UNIDADES');
	});

	it('es obligatorio, salvo en el kilo, el rollo y la plancha, y debe ser un número entero', () => {
		const ask = (first: ReturnType<typeof row>) => missing({ draft: { ...emptyDraft(), name: 'X' }, rows: [first], hasPhoto: true })?.message ?? null;
		expect(ask(row('Paquete', '5'))).toBe('Solo falta cuántas unidades trae cada paquete');
		expect(ask(row('Rollo', '5'))).toBeNull();
		expect(ask(row('Paquete', '5', '2.5'))).toBe('Usa un número entero, sin decimales');
		expect(ask(row('Paquete', '5', '100'))).toBeNull();
		expect(ask(row('Kilo', '5'))).toBeNull();
		expect(ask(row('Unidad', '5'))).toBeNull();
	});

	it('un borrador guardado antes de existir este dato lo recupera y no se pierde al publicar', () => {
		const ficha = fichaOf('u', open('limpiapipas-premium-8mm'));
		const { content: _content, ...old } = ficha.draft;
		const back = revive({ ...ficha, draft: old as ProductDraft, rows: [{ ...ficha.rows[0]!, contains: '', contentUnit: '' }, ...ficha.rows.slice(1)] });
		expect(back.rows[0]).toMatchObject({ contains: '100', contentUnit: 'unidades' });
		expect(worthKeeping(back)).toBe(false);
	});

	it('la tienda lo lee tras «por paquete»', () => {
		expect(['100 UNIDADES', '20 PLIEGOS POR PAQUETE', '1200 UNIDADES', '1 HOJA', 'VARIOS', undefined].map(deContenido)).toEqual([' de 100 unidades', ' de 20 pliegos', ' de 1 200 unidades', '', '', '']);
	});
});

describe('ficha viva · qué falta para publicar', () => {
	const ready = () => ({ draft: { ...emptyDraft(), name: 'Cinta' }, rows: [row('Unidad', '4')], hasPhoto: true });
	it('pide foto, nombre y precio en ese orden', () => {
		const start = { draft: emptyDraft(), rows: [newRow()], hasPhoto: false };
		expect(missing(start)?.message).toBe('Solo falta la foto');
		expect(missing({ ...start, hasPhoto: true })?.message).toBe('Solo falta el nombre');
		const noPrice = ready();
		noPrice.rows = [newRow('Medio cajón')];
		expect(missing(noPrice)).toEqual({ field: `price:${noPrice.rows[0]!.key}`, message: 'Solo falta el precio de medio cajón' });
		expect(missing(ready())).toBeNull();
	});
	it('avisa de medidas vacías, precios inválidos, repetidas y colores sin nombre', () => {
		const input = ready();
		expect(missing({ ...input, rows: [{ ...newRow('', '5'), other: true }] })?.message).toBe('Solo falta escribir la medida');
		expect(missing({ ...input, rows: [row('Unidad', '4.555')] })?.message).toContain('dos decimales');
		expect(missing({ ...input, rows: [row('Unidad', '0')] })?.message).toBe('Solo falta el precio de unidad');
		const withPack = (...rest: ReturnType<typeof row>[]) => missing({ ...input, rows: [row('Unidad', '5'), ...rest] })?.message;
		expect(withPack(row('Cajón', '4'))).toBe('Solo falta la cantidad de unidades por cajón');
		expect(withPack(row('Cajón', '4', '1'))).toContain('de 2 o más');
		expect(withPack(row('Cajón', '', '200'))).toBe('Solo falta el precio de cada unidad en cajón');
		expect(withPack(row('Docena', '4'), row('Cajón', '3', '12'))).toBe('Tienes dos precios desde 12. Quita uno');
		expect(withPack(row('Cajón', '4', '200'), row('Cajón', '3', '300'))).toBe('Tienes dos precios de cajón. Quita uno');
		expect(missing({ ...input, draft: { ...input.draft, variants: [newVariantDraft()] } })?.message).toBe('Solo falta el nombre de esta variante');
	});
	it('si se escribe el total en vez del precio de cada una, lo explica', () => {
		const input = { ...ready(), rows: [row('Unidad', '5'), row('Cajón', '800', '200')] };
		expect(missing(input)?.message).toBe('Pon el precio de cada unidad, no el total: S/ 800.00 es más que el precio suelto (S/ 5.00)');
	});
	it('los productos ya publicados solo piden cuánto traen, si nunca se dijo', () => {
		for (const family of raw.families) {
			const draft = open(family.slug);
			const rows = rowsFromDraft(draft);
			const unknown = draft.presentations === null && !['unidad', 'metro', 'kilo', 'rollo', 'plancha'].includes(family.sale_unit.toLowerCase()) && !/^\d/.test(String(family.attributes?.contenido ?? ''));
			const problem = missing({ draft, rows, hasPhoto: false });
			expect([family.slug, problem?.field ?? null]).toEqual([family.slug, unknown ? `contains:${rows[0]!.key}` : null]);
			if (unknown) expect(missing({ draft, rows: [{ ...rows[0]!, contains: '50' }, ...rows.slice(1)], hasPhoto: false })).toBeNull();
		}
	});
});

describe('ficha viva · textos y ayudas', () => {
	it('calcula a cuánto sale cada una', () => {
		expect(eachText(row('Docena', '36'))).toBe('Sale a S/ 3.00 cada una');
		expect(eachText(row('Medio cajón', '130'))).toBeNull();
	});
	it('calcula el total y el ahorro de cada medida', () => {
		expect(totalText(row('Cajón', '4', '200'), row('Unidad', '5'))).toBe('Total S/ 800.00 · 20% menos');
		expect(totalText(row('Cajón', '4'), row('Unidad', '5'))).toBeNull();
	});
	it('cambiar la medida pone la cantidad conocida y borra la anterior', () => {
		expect(setMeasure(row('Cajón', '5', '50'), 'Docena')).toMatchObject({ measure: 'Docena', contains: '12', other: false, price: '5' });
		expect(setMeasure(row('Docena', '5'), null)).toMatchObject({ measure: '', contains: '', other: true });
	});
	it('ofrece solo las medidas que faltan y resume los precios', () => {
		expect(chipsFor([row('Unidad', '1'), row('Docena', '2')])).toEqual(['Medio cajón', 'Cajón']);
		expect(priceSummary([row('Unidad', '4'), row('Docena', '42')])).toEqual({ price: 'S/ 4.00', detail: 'unidad · 2 precios' });
		expect(priceSummary([newRow()])).toBeNull();
	});
	it('plurales de las medidas nuevas', () => {
		expect(unitWords('CAJÓN')).toEqual({ one: 'cajón', many: 'cajones' });
		expect(unitWords('Medio cajón')).toEqual({ one: 'medio cajón', many: 'medios cajones' });
	});
	it('dos productos con el mismo nombre reciben identificadores distintos', () => {
		expect(uniqueSlug({ name: 'Cinta', sku: '' }, ['cinta', 'cinta-2'])).toBe('cinta-3');
		expect(uniqueSlug({ name: 'Cinta', sku: '' }, [])).toBe('cinta');
	});
	it('duplicar quita código, cantidad e identificadores y no toca el original', () => {
		const draft = { ...open('floratape'), stock: '4', sku: 'F-1' };
		const copy = duplicateDraft(draft, { suffix: ' (copia)', active: true });
		expect(copy).toMatchObject({ isNew: true, slug: '', sku: '', stock: '', raw: null, isActive: true, name: 'FLORATAPE (copia)' });
		expect(copy.variants.map((item) => item.slug)).not.toEqual(draft.variants.map((item) => item.slug));
		expect(draft.sku).toBe('F-1');
		const many = duplicateDraft(open('cinta-satinada-100m'), { suffix: '', active: true }).variants.map((item) => item.slug);
		expect(new Set(many).size).toBe(many.length);
	});
});

describe('ficha viva · borradores', () => {
	const doc = () => newFicha('u1', { ...emptyDraft('cajas') });
	it('uno vacío no se guarda y uno con algo escrito sí', () => {
		expect(worthKeeping(doc())).toBe(false);
		expect(worthKeeping({ ...doc(), draft: { ...emptyDraft(), name: 'Caja' } })).toBe(true);
		expect(worthKeeping({ ...doc(), rows: [row('Unidad', '3')] })).toBe(true);
	});
	it('un producto publicado sin cambios no queda como «Sin publicar»', () => {
		const same = fichaOf('u1', open('floratape'));
		expect(worthKeeping(same)).toBe(false);
		expect(worthKeeping({ ...same, rows: same.rows.map((item) => ({ ...item, price: '4' })) })).toBe(true);
	});
	it('al recuperar un borrador, sus filas reciben claves nuevas', () => {
		const saved = { ...doc(), rows: [row('Unidad', '3'), row('Docena', '30')] };
		const again = revive(saved);
		expect(again.rows.map((item) => item.measure)).toEqual(['Unidad', 'Docena']);
		expect(again.rows.some((item) => saved.rows.some((old) => old.key === item.key))).toBe(false);
	});
	it('un borrador de antes con «Destacar» o «Precio a consultar» marcados vuelve a lo guardado; una copia no los hereda', () => {
		const fresh = revive(newFicha('u', { ...emptyDraft(), name: 'X', isFeatured: true, priceIsEstimate: true }));
		expect([fresh.draft.isFeatured, fresh.draft.priceIsEstimate]).toEqual([false, false]);
		const stored = open('limpiapipas-premium-8mm');
		expect(stored.isFeatured).toBe(true);
		const kept = revive(fichaOf('u', { ...stored, isFeatured: false, priceIsEstimate: true }));
		expect([kept.draft.isFeatured, kept.draft.priceIsEstimate]).toEqual([true, false]);
		const copy = duplicateDraft(stored, { suffix: ' (copia)', active: true });
		expect([copy.isFeatured, copy.priceIsEstimate]).toEqual([false, false]);
	});
	it('sin «Precio a consultar», un producto nuevo no se publica en cero', () => {
		expect(missing({ draft: { ...emptyDraft(), name: 'X', priceIsEstimate: true }, rows: [row('Unidad', '0')], hasPhoto: true })).not.toBeNull();
	});
	it('una medida elegida antes en una variante vuelve a la del producto', () => {
		const draft = { ...emptyDraft(), name: 'X', variants: [{ ...newVariantDraft(), name: 'Rojo', unit: '', unitOther: true }, { ...newVariantDraft(), name: 'Azul', unit: 'ROLLO' }] };
		const again = revive(newFicha('u', draft));
		expect(again.draft.variants.map((item) => [item.name, item.unit, item.unitOther])).toEqual([['Rojo', '', false], ['Azul', '', false]]);
	});
	it('disponible y agotado: con colores se aplica a todos', () => {
		const draft = open('floratape');
		expect(isAvailable(draft)).toBe(true);
		const off = setAvailable(draft, false);
		expect(isAvailable(off)).toBe(false);
		expect(off.variants.every((item) => item.status === 'out_of_stock')).toBe(true);
		expect(isAvailable(setAvailable(off, true))).toBe(true);
	});
});

describe('ficha viva · encuadre de la foto', () => {
	it('sin tocar nada no recorta', () => {
		expect(isFramed({ zoom: 1, x: 50, y: 50 })).toBe(false);
		expect(isFramed({ zoom: 1.2, x: 50, y: 50 })).toBe(true);
	});
	it('recorta el cuadrado que se ve', () => {
		expect(frameRect(1000, 600, { zoom: 1, x: 0, y: 50 })).toEqual({ left: 0, top: 0, side: 600 });
		expect(frameRect(1000, 600, { zoom: 2, x: 50, y: 100 })).toEqual({ left: 350, top: 300, side: 300 });
	});
});
