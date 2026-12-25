/**
 * Reglas de precios de la «ficha viva».
 *
 * Todo se vende por unidades (o rollos, paquetes…). Una medida —docena, medio cajón, cajón— es solo el
 * nombre de una cantidad con descuento: «1 a S/ 5; cajón de 200, a S/ 4 cada una». La primera fila es el
 * precio suelto y las demás se guardan como descuentos por cantidad con ese nombre, así que el cliente
 * sigue comprando unidades y el descuento se aplica solo al llegar a esa cantidad.
 *
 * Los pocos productos que ya se venden por presentaciones (precio total de cada paquete) se conservan así.
 */
import { parseContenido } from '../catalog/contenido.ts';
import {
	amount,
	hidesVariants,
	newProductSlug,
	newPresentation,
	nextKey,
	normalizedDocumentId,
	parseDecimal,
	priceFormat,
	stockError,
	storedContent
} from './form.ts';
import { customUnitError, unitWords } from './units.ts';
import type { PresentationDraft, ProductDraft, TierDraft } from './types.ts';

/** Cómo se vende una sola: lo único que ofrece la primera fila. Docena o cajón no van aquí: son cantidades. */
export const saleMeasures = ['Unidad', 'Paquete', 'Rollo', 'Kilo', 'Metro', 'Plancha', 'Set'] as const;
/** Todas las medidas, para los productos que ya se vendían por presentaciones. */
export const measures = ['Unidad', 'Docena', 'Paquete', 'Medio cajón', 'Cajón', 'Rollo', 'Ciento', 'Kilo', 'Metro', 'Plancha', 'Set'] as const;
/** Descuento sin nombre: «desde 3». */
export const bareMeasure = 'Por cantidad';
/** Nombres que puede llevar una cantidad con descuento. */
export const packMeasures = ['Media docena', 'Docena', 'Ciento', 'Paquete', 'Medio cajón', 'Cajón', 'Kilo', bareMeasure] as const;
/** Cantidad que siempre trae esa medida. */
const fixedContent: Record<string, string> = { docena: '12', ciento: '100', 'media docena': '6', rollo: '1', plancha: '1' };
/** Medidas que siempre son una: no se pregunta cuántas traen. */
const single = new Set(['unidad', 'metro']);
/** Medidas de las que puede no saberse cuántas traen, o que casi siempre son una. */
const optionalContent = new Set(['kilo', 'rollo', 'plancha']);
const quickMeasures = ['Docena', 'Medio cajón', 'Cajón'] as const;

export interface PriceRow {
	key: string;
	/** Medida tal como se lee: «Medio cajón». */
	measure: string;
	/** Se escribe a mano («Otra medida…»). */
	other: boolean;
	/** Precio de cada una; en `packs`, el total de la presentación. */
	price: string;
	/** «Trae N». */
	contains: string;
	/** Cómo se guardó («varillas», «pliegos»); '' = unidades. En la ficha siempre se leen unidades. */
	contentUnit: string;
	active: boolean;
	/** Lo guardado, para no reescribir lo que no se tocó. */
	stored: { measure: string; contains: string; pack?: PresentationDraft; tier?: TierDraft } | null;
}

/** `units`: precio de cada una, con descuentos. `packs`: productos que ya se vendían por presentaciones. */
export type PriceMode = 'units' | 'packs';

const clean = (text: string) => text.trim().replace(/\s+/g, ' ');
const lower = (text: string) => clean(text).toLowerCase();
const capital = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());

export const hasContent = (measure: string): boolean => !single.has(lower(measure));
export const needsContent = (measure: string): boolean => hasContent(measure) && !optionalContent.has(lower(measure));
const contentWord = (stored: string | null | undefined): string => lower(stored ?? '') || 'unidades';
const thousands = (text: string) => text.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Un rollo o una plancha ya son uno: no se pregunta cuántas unidades traen. */
export const isOne = (row: Pick<PriceRow, 'measure' | 'contains'>): boolean => !hasContent(row.measure) || (fixedContent[lower(row.measure)] === '1' && row.contains.trim() === '1');

/** Texto guardado («PAQUETE», «rollo», «MEDIO CAJÓN»…) → medida que se muestra. */
function measureOf(stored: string | null | undefined): { measure: string; other: boolean } {
	const { one } = unitWords(stored);
	const known = measures.find((item) => item.toLowerCase() === one);
	return known ? { measure: known, other: false } : { measure: capital(one), other: true };
}

/** «Docena», «medio cajón», «cajón grande»…: nombres de una cantidad, no de lo que se vende suelto. */
export const isQuantityName = (measure: string): boolean => /^(medi[oa] )?(docena|cajon|ciento|centena)s?\b/.test(lower(measure).normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

/** Palabras con las que se cuenta: «unidades», «rollos»… Nunca «medios cajones». */
export function countWords(rows: readonly PriceRow[]): { one: string; many: string } {
	const base = rows[0]?.measure ?? '';
	return unitWords(isQuantityName(base) ? 'unidad' : base);
}

export function newRow(measure = 'Unidad', price = ''): PriceRow {
	return { key: nextKey('precio'), measure, other: false, price, contains: fixedContent[lower(measure)] ?? '', contentUnit: '', active: true, stored: null };
}

/** Cambia la medida de una fila; `null` = «Otra medida…». El precio escrito se conserva. */
export function setMeasure(row: PriceRow, measure: string | null): PriceRow {
	const contains = measure === bareMeasure ? row.contains : (fixedContent[lower(measure ?? '')] ?? '');
	return { ...row, measure: measure ?? '', other: measure === null, contains, contentUnit: '' };
}

/** Nombre guardado de un descuento: «DOCENA» → Docena; «DESDE 3 PAQ.» no es un nombre. */
function tierMeasure(label: string | null): { measure: string; other: boolean } {
	const name = lower(label ?? '');
	if (name === '' || /^desde\b/.test(name)) return { measure: bareMeasure, other: false };
	const known = packMeasures.find((item) => item.toLowerCase() === name);
	return known ? { measure: known, other: false } : { measure: capital(name), other: true };
}

/** Lo que trae cada paquete según el borrador; uno guardado antes de existir este dato usa el del producto. */
const contentOf = (draft: ProductDraft): string => draft.content ?? storedContent(draft.raw?.family.attributes);

/** Texto que se guarda. Lo que no se tocó se conserva como estaba («20 PLIEGOS POR PAQUETE»). */
function contentFromRow(draft: ProductDraft, row: PriceRow, same: boolean): string {
	const before = contentOf(draft);
	const known = parseContenido(before);
	const contains = row.contains.trim();
	if (!hasContent(row.measure) || ((contains === '' || contains === fixedContent[lower(row.measure)]) && known === null)) return same ? before : '';
	if (contains === '') return '';
	// Lo que se entiende solo (un rollo es uno) no se guarda.
	if (contains === '1' && !needsContent(row.measure)) return '';
	if (same && known?.cantidad === contains) return before;
	return contains === '1' ? '1 UNIDAD' : `${contains} ${contentWord(row.contentUnit)}`.toUpperCase();
}

/** Un borrador guardado antes de preguntar cuántas trae recupera lo que ya decía el producto. */
export function withStoredContent(draft: ProductDraft, rows: PriceRow[]): PriceRow[] {
	const [first, ...rest] = rows;
	if (!first || draft.content !== undefined || draft.presentations !== null || first.contains.trim() !== '') return rows;
	const own = rowsFromDraft(draft)[0]!;
	return lower(own.measure) === lower(first.measure) ? [{ ...first, contains: own.contains, contentUnit: own.contentUnit }, ...rest] : rows;
}

export function rowsFromDraft(draft: ProductDraft): PriceRow[] {
	if (draft.presentations !== null) {
		return draft.presentations.map((pack) => {
			const own = measureOf(pack.saleUnit === '' ? 'PAQUETE' : pack.saleUnit);
			const contains = pack.contentQuantity.trim();
			return { ...newRow(own.measure, pack.price), other: own.other, contains, contentUnit: pack.contentUnit, active: pack.isActive, stored: { measure: own.measure, contains, pack } };
		});
	}
	const own = measureOf(draft.unitLabel);
	const content = hasContent(own.measure) ? parseContenido(contentOf(draft)) : null;
	return [
		{ ...newRow(own.measure, draft.basePrice), other: own.other, contains: content?.cantidad ?? fixedContent[lower(own.measure)] ?? '', contentUnit: content && content.cantidad !== '1' ? content.de : '' },
		...draft.tiers.map((tier) => {
			const { measure, other } = tierMeasure(tier.label);
			const contains = tier.quantity.trim();
			return { ...newRow(measure, tier.unitPrice), other, contains, stored: { measure, contains, tier } };
		})
	];
}

export const priceMode = (draft: Pick<ProductDraft, 'presentations'>): PriceMode => (draft.presentations !== null ? 'packs' : 'units');

function labelFor(row: PriceRow): string {
	const measure = capital(clean(row.measure));
	const contains = row.contains.trim();
	const content = contentWord(row.contentUnit);
	if (contains === '' || !hasContent(measure)) return measure;
	if (content === 'unidades' && contains === fixedContent[lower(measure)]) return measure;
	// «3 rollos» ya dice cuánto trae.
	if (lower(measure) === `${contains} ${content}`.toLowerCase()) return measure;
	return `${measure} (${thousands(contains)} ${content})`;
}

function packsFromRows(rows: readonly PriceRow[]): PresentationDraft[] {
	const used = new Set<string>();
	const keeps = (row: PriceRow) => row.stored?.pack !== undefined && lower(row.stored.measure) === lower(row.measure);
	for (const row of rows) if (keeps(row)) used.add(row.stored!.pack!.slug);
	const keyFor = (measure: string) => {
		const base = normalizedDocumentId(measure) || 'precio';
		let key = base;
		for (let index = 2; used.has(key); index += 1) key = `${base}-${index}`;
		used.add(key);
		return key;
	};
	return rows.map((row) => {
		const sameContent = contentWord(row.contentUnit) === contentWord(row.stored?.pack?.contentUnit);
		if (keeps(row) && sameContent && row.contains.trim() === row.stored!.contains) return { ...row.stored!.pack!, price: row.price, isActive: row.active };
		const unit = clean(row.measure).toUpperCase();
		const contains = hasContent(row.measure) && row.contains.trim() !== '1' ? row.contains.trim() : '';
		return {
			...newPresentation([]),
			key: row.key,
			slug: keeps(row) ? row.stored!.pack!.slug : keyFor(row.measure),
			label: labelFor(row),
			contentQuantity: contains,
			contentUnit: contains === '' ? '' : clean(row.contentUnit) || 'unidades',
			price: row.price,
			isActive: row.active,
			saleUnit: unit === 'PAQUETE' ? '' : unit,
			saleUnitOther: row.other,
			storedSaleUnit: row.stored?.pack?.storedSaleUnit ?? null,
			keepsContent: contains !== ''
		};
	});
}

function tierFromRow(row: PriceRow): TierDraft {
	const { stored } = row;
	const quantity = row.contains.trim();
	// Sin tocar el nombre ni la cantidad se conserva el texto guardado («DESDE 3 PAQ.»).
	if (stored?.tier && stored.measure === row.measure && stored.contains === quantity) return { ...stored.tier, unitPrice: row.price };
	const label = row.measure === bareMeasure ? null : clean(row.measure).toUpperCase();
	return { key: row.key, quantity, unitPrice: row.price, label, initialQuantity: Number(quantity) };
}

/** Pasa las filas de precio al borrador que se guarda. No modifica el que recibe. */
export function applyRows(draft: ProductDraft, rows: readonly PriceRow[]): ProductDraft {
	if (priceMode(draft) === 'packs') return { ...draft, presentations: packsFromRows(rows) };
	const [first, ...rest] = rows;
	if (!first) return draft;
	const same = lower(measureOf(draft.unitLabel).measure) === lower(first.measure);
	const tiers = rest.map(tierFromRow).sort((a, b) => (Number(a.quantity) || 0) - (Number(b.quantity) || 0));
	return { ...draft, basePrice: first.price, unitLabel: same ? draft.unitLabel : clean(first.measure).toUpperCase(), content: contentFromRow(draft, first, same), tiers };
}

/** Variantes con precio propio: los precios de la ficha valen para las demás. */
export function hasOwnVariantPrices(draft: ProductDraft): boolean {
	return draft.presentations === null && draft.variants.some((variant) => variant.raw?.variant.base_price != null || (variant.raw?.tiers.length ?? 0) > 0);
}

export interface Missing {
	/** `photo`, `name`, `measure:<clave>`, `price:<clave>`, `contains:<clave>`, `stock` o, de una variante, `color:<slug>` (nombre) y `vstock:<slug>`. */
	field: string;
	message: string;
}

/** ¿Hay que decir cuántas trae? Todo menos lo que es una sola y el kilo, que puede no saberse. */
const asksContent = (row: PriceRow, packs: boolean): boolean => needsContent(row.measure) && (packs || !isQuantityName(row.measure));

/** Lo primero que falta para publicar, o `null` si está listo. */
export function missing(input: { draft: ProductDraft; rows: readonly PriceRow[]; hasPhoto: boolean }): Missing | null {
	const { draft, rows, hasPhoto } = input;
	// Los productos antiguos sin foto propia se pueden seguir editando.
	if (draft.isNew && !hasPhoto) return { field: 'photo', message: 'Solo falta la foto' };
	if (draft.name.trim() === '') return { field: 'name', message: 'Solo falta el nombre' };
	const packs = priceMode(draft) === 'packs';
	const zeroAllowed = !packs && (draft.priceIsEstimate || (draft.raw !== null && Number(draft.raw.family.base_price) === 0));
	const base = parseDecimal(rows[0]?.price ?? '') ?? 0;
	const { one, many } = countWords(rows);
	const labels = new Set<string>();
	const quantities = new Set<string>();
	for (const [index, row] of rows.entries()) {
		const name = lower(row.measure);
		const isTier = !packs && index > 0;
		const contains = row.contains.trim();
		const bare = row.measure === bareMeasure;
		if (name === '') return { field: `measure:${row.key}`, message: 'Solo falta escribir la medida' };
		if (row.other && row.stored === null && (isTier || lower(measureOf(draft.unitLabel).measure) !== name)) {
			const problem = customUnitError(row.measure);
			if (problem) return { field: `measure:${row.key}`, message: problem };
		}
		if (!packs && index === 0 && rows.length > 1 && isQuantityName(row.measure)) return { field: `measure:${row.key}`, message: `Arriba va lo que cuesta una sola. Elige «Unidad» y agrega ${name} abajo` };
		if (isTier && row.stored === null && name === lower(rows[0]!.measure)) return { field: `measure:${row.key}`, message: `${capital(name)} ya está arriba. Elige otra medida` };
		if (isTier) {
			if (contains === '') return { field: `contains:${row.key}`, message: bare ? 'Solo falta desde cuántas baja el precio' : `Solo falta la cantidad de ${many} por ${name}` };
			if (!/^[1-9]\d{0,5}$/.test(contains) || contains === '1') return { field: `contains:${row.key}`, message: 'Usa un número entero, de 2 o más' };
			if (quantities.has(contains)) return { field: `contains:${row.key}`, message: `Tienes dos precios desde ${contains}. Quita uno` };
			quantities.add(contains);
		} else if (hasContent(row.measure) && contains !== '' && !(packs ? /^[1-9]\d{0,7}$/ : /^[1-9]\d{0,5}$/).test(contains)) return { field: `contains:${row.key}`, message: 'Usa un número entero, sin decimales' };
		const price = parseDecimal(row.price);
		const what = isTier ? `cada ${one} en ${bare ? `compras desde ${contains}` : name}` : name;
		if (row.price.trim() !== '' && !priceFormat.test(row.price.trim())) return { field: `price:${row.key}`, message: `Revisa el precio de ${what}: usa hasta dos decimales, por ejemplo 8.50` };
		if (price === null || (price === 0 && !zeroAllowed)) return { field: `price:${row.key}`, message: `Solo falta el precio de ${what}` };
		if (isTier && base > 0 && price > base) return { field: `price:${row.key}`, message: `Pon el precio de cada ${one}, no el total: S/ ${amount(price)} es más que el precio suelto (S/ ${amount(base)})` };
		if (!isTier && contains === '' && asksContent(row, packs)) return { field: `contains:${row.key}`, message: `Solo falta cuántas unidades trae cada ${name}` };
		const label = bare ? `${name} ${contains}` : packs ? labelFor(row).toLowerCase() : `${isTier} ${name}`;
		if (row.stored === null && labels.has(label)) return { field: `measure:${row.key}`, message: `Tienes dos precios de ${name}. Quita uno` };
		labels.add(label);
	}
	if (packs && !rows.some((row) => row.active)) return { field: `price:${rows[0]?.key ?? ''}`, message: 'Deja al menos un precio visible' };
	const nameless = draft.variants.find((variant) => variant.name.trim() === '');
	if (nameless) return { field: `color:${nameless.slug}`, message: 'Solo falta el nombre de esta variante' };
	if (!packs) {
		for (const variant of draft.variants) {
			const count = stockError(variant.stock, variant.raw?.variant.stock_count);
			if (count) return { field: `vstock:${variant.slug}`, message: count };
		}
		const problem = stockError(draft.stock, draft.raw?.family.stock_count);
		if (problem) return { field: 'stock', message: problem };
	}
	return null;
}

/** «Total S/ 800.00 · 20% menos»: lo que suma esa cantidad y lo que se ahorra frente al precio suelto. */
export function totalText(row: PriceRow, base: PriceRow | undefined): string | null {
	const quantity = Number(row.contains.trim());
	const price = parseDecimal(row.price);
	if (!Number.isInteger(quantity) || quantity < 2 || !price) return null;
	const single = parseDecimal(base?.price ?? '') ?? 0;
	const percent = single > price ? Math.round((1 - price / single) * 100) : 0;
	return `Total S/ ${amount((Math.round(price * 100) * quantity) / 100)}${percent > 0 ? ` · ${percent}% menos` : ''}`;
}

/** «Sale a S/ 3.00 cada una», si se sabe cuántas trae. */
export function eachText(row: PriceRow): string | null {
	const contains = Number(row.contains.trim());
	const price = parseDecimal(row.price);
	if (!Number.isInteger(contains) || contains < 1 || !price) return null;
	const each = price / contains;
	if (contains === 1 || each < 0.01) return null;
	return `Sale a S/ ${amount(each)} cada una`;
}

/** Botones rápidos: las medidas habituales que el producto todavía no tiene. */
export function chipsFor(rows: readonly PriceRow[]): string[] {
	return quickMeasures.filter((measure) => !rows.some((row) => lower(row.measure) === measure.toLowerCase()));
}

/** Precio de la tarjeta: el primero y cuántos hay. */
export function priceSummary(rows: readonly PriceRow[]): { price: string; detail: string } | null {
	const priced = rows.filter((row) => (parseDecimal(row.price) ?? 0) > 0);
	const [first] = priced;
	if (!first) return null;
	return { price: `S/ ${amount(parseDecimal(first.price)!)}`, detail: `${lower(first.measure)}${priced.length > 1 ? ` · ${priced.length} precios` : ''}` };
}

/** Identificador libre para un producto nuevo: dos productos pueden llamarse igual. */
export function uniqueSlug(draft: Pick<ProductDraft, 'name' | 'sku'>, taken: Iterable<string>): string {
	const base = newProductSlug(draft);
	const used = new Set(taken);
	if (base === '' || !used.has(base)) return base;
	let index = 2;
	while (used.has(`${base}-${index}`)) index += 1;
	return `${base}-${index}`;
}

const usesVariants = (draft: ProductDraft) => draft.variants.length > 0 && !hidesVariants(draft.slug);

/** Con colores, el producto está disponible si algún color visible lo está. */
export function isAvailable(draft: ProductDraft): boolean {
	return usesVariants(draft) ? draft.variants.some((variant) => variant.active && variant.status !== 'out_of_stock') : draft.stockStatus !== 'out_of_stock';
}

export function setAvailable(draft: ProductDraft, value: boolean): ProductDraft {
	const next = (status: ProductDraft['stockStatus']) => (!value ? 'out_of_stock' : status === 'out_of_stock' ? 'in_stock' : status);
	return usesVariants(draft) ? { ...draft, variants: draft.variants.map((variant) => ({ ...variant, status: next(variant.status) })) } : { ...draft, stockStatus: next(draft.stockStatus) };
}
