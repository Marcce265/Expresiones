import { familyCategorySlug } from './categories.ts';
import { customUnitError, knownSaleUnit, saleUnitPayload, unitWords } from './units.ts';
import type { SnapshotTier } from '#lib/catalog/types.ts';
import type {
	AdminRaw,
	DraftValidation,
	FieldErrors,
	ImageDraft,
	ModuleKey,
	PresentationDraft,
	ProductDraft,
	RawFamily,
	RawVariant,
	StockKey,
	TierDraft,
	VariantDraft
} from './types.ts';
import { stockLabels } from './types.ts';

// ── Números y texto ───────────────────────────────────────────────────────

/** `_optionalDecimal`: coma o punto, vacío = sin valor. */
export function parseDecimal(value: string): number | null {
	const text = value.trim().replaceAll(',', '.');
	if (text === '') return null;
	if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null;
	const parsed = Number(text);
	return Number.isFinite(parsed) ? parsed : null;
}

/** `S/ 4.50`: dos decimales, como `unitAmount` de Flutter. */
export function amount(value: number): string {
	return value.toFixed(2);
}

function numeric(value: number | string | null | undefined): number {
	if (value === null || value === undefined || value === '') return 0;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

/** Identificador seguro (`normalizedDocumentId`): minúsculas, guiones, sin acentos ni símbolos. */
export function normalizedDocumentId(value: string): string {
	return value
		.trim()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

/** Valor de Storage sin prefijos: rutas relativas del bucket `catalog` (`AdminImageDraft.canonicalStorageValue`). */
export function canonicalStorageValue(value: string | null | undefined): string {
	const clean = (value ?? '').trim();
	if (clean === '') return '';
	if (clean.startsWith('storage://catalog/')) return clean.slice('storage://catalog/'.length).replace(/^\/+/, '');
	if (clean.startsWith('catalog/')) return clean.slice('catalog/'.length).replace(/^\/+/, '');
	const marker = '/storage/v1/object/public/catalog/';
	const index = clean.indexOf(marker);
	if (/^https?:\/\//i.test(clean) && index >= 0) {
		return clean
			.slice(index + marker.length)
			.split('/')
			.map(decodeURIComponent)
			.join('/');
	}
	return clean;
}

// ── Cantidades ────────────────────────────────────────────────────────────

/** `_presentationName`: nombre comercial de una cantidad. */
export function presentationName(quantity: number): string {
	switch (quantity) {
		case 1:
			return 'Unidad';
		case 6:
			return 'Media docena';
		case 12:
			return 'Docena';
		case 100:
			return 'Ciento';
		default:
			return `${quantity} unidades`;
	}
}

/** `_defaultPriceTierLabel`, en mayúsculas como las guarda el original (`PriceTier` las convierte). */
export function defaultTierLabel(quantity: number): string {
	switch (quantity) {
		case 1:
			return 'UNIDAD';
		case 6:
			return 'MEDIA DOCENA';
		case 12:
			return 'DOCENA';
		case 100:
			return 'CIENTO';
		default:
			return `DESDE ${quantity}`;
	}
}

export function tierQuantity(tier: Pick<TierDraft, 'quantity'>): number | null {
	const parsed = Number.parseInt(tier.quantity.trim(), 10);
	return Number.isFinite(parsed) && /^\d+$/.test(tier.quantity.trim()) ? parsed : null;
}

/** Total de una cantidad: «Docena · Total S/ 54.00 (12 × S/ 4.50)». */
export function tierHint(tier: Pick<TierDraft, 'quantity' | 'unitPrice'>, unitLabel = ''): string {
	const quantity = tierQuantity(tier);
	const unitPrice = parseDecimal(tier.unitPrice);
	if (quantity === null || quantity < 1 || unitPrice === null) {
		return 'Completa cantidad y precio por unidad.';
	}
	// Los nombres del original (Unidad, Media docena, Docena, Ciento) se conservan; para otras
	// cantidades se usa la unidad real de venta («25 paquetes») en vez de «unidades».
	const unit = saleUnitName(unitLabel);
	const named = [1, 6, 12, 100].includes(quantity);
	const name = unit === null || named ? presentationName(quantity) : `${quantity} ${unit}`;
	return `${name} · Total S/ ${amount(unitPrice * quantity)} (${quantity} × S/ ${amount(unitPrice)})`;
}

/** Unidad real de venta en plural cuando no es «unidad» (paquete, rollo…); `null` = unidades sueltas. */
export function saleUnitName(unitLabel: string): string | null {
	const many = unitWords(unitLabel).many;
	return many === 'unidades' ? null : many;
}

/** Etiqueta automática de una presentación: «Paquete (1.800 unidades)». `null` si la cantidad no es válida. */
export function autoPackLabel(quantity: string, unit: string): string | null {
	const text = quantity.trim();
	if (!/^[1-9]\d*$/.test(text)) return null;
	const grouped = text.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
	return `Paquete (${grouped} ${unit.trim() === '' ? 'unidades' : unit.trim()})`;
}

let keyCounter = 0;
/** Clave estable para listas de Svelte (no viaja a la base). */
export function nextKey(prefix: string): string {
	keyCounter += 1;
	return `${prefix}-${keyCounter}`;
}

export function newTier(quantity: number): TierDraft {
	return { key: nextKey('tier'), quantity: String(quantity), unitPrice: '', label: null, initialQuantity: quantity };
}

/** `_addPriceTier`: el atajo (12 o 100) no se repite; «Otra cantidad» arranca en 2 y salta las usadas. */
export function addTier(tiers: readonly TierDraft[], preset: number | null): TierDraft[] {
	const used = new Set(tiers.map(tierQuantity).filter((value): value is number => value !== null));
	if (preset !== null && used.has(preset)) return [...tiers];
	let quantity = preset ?? 2;
	while (used.has(quantity)) quantity += 1;
	return [...tiers, newTier(quantity)];
}

// ── Imágenes ──────────────────────────────────────────────────────────────

export function imageDraft(persisted: string | null | undefined, preview: string | null | undefined): ImageDraft {
	const canonical = canonicalStorageValue(persisted);
	const previewValue = canonicalStorageValue(preview);
	return {
		persisted: canonical,
		preview: previewValue !== '' ? previewValue : canonical,
		initial: canonical,
		replacement: null
	};
}

export function imageChanged(image: ImageDraft): boolean {
	return image.persisted !== image.initial;
}

/** Foto nueva ya subida: guarda la de detalle y muestra la miniatura. */
export function replaceImage(detailPath: string, thumbPath: string): ImageDraft {
	return {
		persisted: canonicalStorageValue(detailPath),
		preview: canonicalStorageValue(thumbPath) || canonicalStorageValue(detailPath),
		initial: '\u0000',
		replacement: { detailPath: canonicalStorageValue(detailPath), thumbPath: canonicalStorageValue(thumbPath) }
	};
}

// ── Mapeo snapshot → formulario ───────────────────────────────────────────

const stockKeys: readonly StockKey[] = ['in_stock', 'low_stock', 'out_of_stock', 'made_to_order', 'check_availability'];

function stockOf(value: unknown, stock: number | null): StockKey {
	const normalized = String(value ?? '').trim().toLowerCase();
	const found = stockKeys.find((key) => key === normalized);
	if (found) return found;
	if (normalized === '' && stock !== null) return stock <= 0 ? 'out_of_stock' : 'in_stock';
	return 'check_availability';
}

/** Cantidad guardada → texto del campo (`''` = sin límite). */
const stockText = (stock: number | null | undefined): string => (stock === null || stock === undefined ? '' : String(stock));

/** Cantidad escrita → valor que se guarda (`null` = sin límite). */
export function stockValue(text: string): number | null {
	const trimmed = text.trim();
	return trimmed === '' ? null : Number.parseInt(trimmed, 10);
}

/** La cantidad es opcional; si se escribe, es un entero de 1 a 999999. Lo que ya estaba guardado no bloquea. */
export function stockError(text: string, stored: number | null | undefined): string | null {
	const trimmed = text.trim();
	if (trimmed === stockText(stored) || /^[1-9]\d{0,5}$/.test(trimmed) || trimmed === '') return null;
	return /^0+$/.test(trimmed) ? 'Si no te queda ninguna, márcalo como Agotado.' : 'Usa un número entero, o deja el campo vacío.';
}

function tierDraft(row: SnapshotTier): TierDraft {
	const quantity = Math.max(1, Math.trunc(row.min_qty));
	return {
		key: nextKey('tier'),
		quantity: String(quantity),
		unitPrice: amount(numeric(row.unit_price)),
		label: row.label ?? null,
		initialQuantity: quantity
	};
}

export function variantDraft(variant: RawVariant, tiers: readonly SnapshotTier[]): VariantDraft {
	const ownUnit = variantUnitState(variant.sale_unit);
	return {
		key: nextKey('variant'),
		slug: variant.slug,
		name: variant.name,
		sku: variant.sku ?? '',
		status: stockOf(variant.stock_status, variant.stock_count),
		stock: stockText(variant.stock_count),
		active: variant.active,
		unit: ownUnit.unit,
		unitOther: ownUnit.other,
		image: imageDraft(variant.image_path ?? variant.thumb_path, variant.thumb_path),
		raw: { variant, tiers: [...tiers] }
	};
}

/** Unidad propia guardada → estado del selector: '' = igual que el producto; conocida = su valor; otra = «Otra…». */
export function variantUnitState(stored: string | null | undefined): { unit: string; other: boolean } {
	const text = (stored ?? '').trim().replace(/\s+/g, ' ');
	if (text === '') return { unit: '', other: false };
	const known = knownSaleUnit(text);
	return known ? { unit: known.value, other: false } : { unit: text, other: true };
}

/** Unidad propia que se guardaría: mayúsculas o `null` (hereda la del producto). */
export function variantUnitValue(variant: Pick<VariantDraft, 'unit'>): string | null {
	const text = variant.unit.trim().replace(/\s+/g, ' ').toUpperCase();
	return text === '' ? null : text;
}

/** Variante nueva (`_VariantDraft.create`): id provisional, disponible. */
export function newVariantDraft(slug = `variante-${Date.now()}${Math.floor(Math.random() * 1000)}`): VariantDraft {
	return {
		key: nextKey('variant'),
		slug,
		name: '',
		sku: '',
		status: 'in_stock',
		stock: '',
		active: true,
		unit: '',
		unitOther: false,
		image: imageDraft('', ''),
		raw: null
	};
}

/** `AdminPortalApp`: familias de venta por paquete (perlas, alambre) no editan variantes sueltas. */
export function hidesVariants(slug: string): boolean {
	return slug === 'alambre-floral';
}

export function emptyDraft(category: ModuleKey = 'materials'): ProductDraft {
	return {
		isNew: true,
		slug: '',
		name: '',
		category,
		sku: '',
		description: '',
		color: '',
		emoji: '',
		tone: null,
		unitLabel: 'UNIDAD',
		content: '',
		basePrice: '',
		isActive: true,
		isFeatured: false,
		priceIsEstimate: false,
		stockStatus: 'in_stock',
		stock: '',
		image: imageDraft('', ''),
		tiers: [],
		presentations: null,
		variants: [],
		raw: null
	};
}

const packUnitKey = (text: string | null | undefined): string => {
	const key = (text ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
	return key === 'PAQUETE' ? '' : key;
};

/** Unidad guardada de un precio → estado del selector: '' = paquete; conocida = su valor; otra = «Otra…». */
export function packUnitState(stored: string | null | undefined): { unit: string; other: boolean } {
	const key = packUnitKey(stored);
	if (key === '') return { unit: '', other: false };
	const known = knownSaleUnit(key);
	return known ? { unit: known.value, other: false } : { unit: (stored ?? '').trim().replace(/\s+/g, ' '), other: true };
}

/** ¿Cambió la unidad de este precio respecto de lo guardado? (paquete = vacío = null). */
export function packUnitChanged(pack: Pick<PresentationDraft, 'saleUnit' | 'storedSaleUnit'>): boolean {
	return packUnitKey(pack.saleUnit) !== packUnitKey(pack.storedSaleUnit);
}

/** «¿Cuántas trae?» solo aplica a paquetes: si se cambió a otra unidad, esos valores se vacían al guardar. */
export function contentCleared(pack: Pick<PresentationDraft, 'saleUnit' | 'storedSaleUnit' | 'keepsContent'>): boolean {
	return pack.keepsContent !== true && packUnitChanged(pack) && packUnitKey(pack.saleUnit) !== '';
}

/** Lo que viaja en `saleUnit`: lo guardado tal cual si no se tocó; si no, mayúsculas, o `null` para paquete. */
export function packSaleUnitPayload(pack: Pick<PresentationDraft, 'saleUnit' | 'storedSaleUnit'>): string | null {
	if (!packUnitChanged(pack)) {
		const stored = (pack.storedSaleUnit ?? '').trim();
		return stored === '' ? null : stored;
	}
	const key = packUnitKey(pack.saleUnit);
	return key === '' ? null : key;
}

export function presentationDraft(row: AdminRaw['presentations'][number]): PresentationDraft {
	const own = packUnitState(row.sale_unit);
	return {
		key: nextKey('pack'),
		slug: row.key,
		label: row.label,
		contentQuantity: row.content_quantity === null ? '' : String(row.content_quantity),
		contentUnit: row.content_unit ?? '',
		price: amount(numeric(row.price)),
		isActive: row.active ?? true,
		saleUnit: own.unit,
		saleUnitOther: own.other,
		storedSaleUnit: row.sale_unit ?? null
	};
}

export function newPresentation(existing: readonly PresentationDraft[]): PresentationDraft {
	let index = existing.length + 1;
	const used = new Set(existing.map((item) => item.slug));
	while (used.has(`paquete-${index}`)) index += 1;
	return {
		key: nextKey('pack'),
		slug: `paquete-${index}`,
		label: '',
		contentQuantity: '',
		contentUnit: '',
		price: '',
		isActive: true,
		saleUnit: '',
		saleUnitOther: false,
		storedSaleUnit: null
	};
}

/**
 * «Varios precios, cada uno con su unidad» a partir de «un precio con descuento por cantidad»:
 * una primera fila con el precio base y la unidad actual del producto. Las escalas no pasan a las filas.
 */
export function presentationsFromScale(draft: Pick<ProductDraft, 'unitLabel' | 'basePrice'>): PresentationDraft[] {
	const own = packUnitState(draft.unitLabel);
	const word = unitWords(draft.unitLabel).one;
	return [{ ...newPresentation([]), label: `1 ${word}`, price: draft.basePrice, saleUnit: own.unit, saleUnitOther: own.other }];
}

/**
 * Vuelta a «un precio con descuento por cantidad» desde los precios con unidad: precio base y unidad
 * de la primera presentación publicada (o la primera).
 */
export function scaleFromPresentations(presentations: readonly PresentationDraft[]): { unitLabel: string; basePrice: string } {
	const first = presentations.find((pack) => pack.isActive) ?? presentations[0];
	if (!first) return { unitLabel: 'PAQUETE', basePrice: '' };
	return { unitLabel: packUnitKey(first.saleUnit) || 'PAQUETE', basePrice: first.price };
}

/** Formulario de un producto existente a partir de lo que lee el panel. */
export function draftFromRaw(raw: AdminRaw, slug: string): ProductDraft | null {
	const family = raw.families.find((row) => row.slug === slug);
	if (!family) return null;
	const category: ModuleKey = familyCategorySlug(family, raw.categories ?? []);
	const familyTiers = raw.familyPriceTiers
		.filter((tier) => tier.family_id === family.id)
		.sort((a, b) => a.min_qty - b.min_qty);
	const presentationRows = raw.presentations
		.filter((row) => row.family_id === family.id)
		.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
	const hasPresentations = presentationRows.length > 0;
	// Todas las variantes viajan en el guardado (también las ocultas): la base borra las que faltan.
	const variants = raw.variants
		.filter((row) => row.family_id === family.id)
		.sort((a, b) => a.sort_order - b.sort_order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
		.map((row) =>
			variantDraft(
				row,
				raw.variantPriceTiers
					.filter((tier) => tier.variant_id === row.id)
					.sort((a, b) => a.min_qty - b.min_qty)
			)
		);
	return {
		isNew: false,
		slug: family.slug,
		name: family.name,
		category,
		sku: family.sku ?? '',
		description: family.description,
		color: typeof family.attributes?.color === 'string' ? family.attributes.color : '',
		emoji: typeof family.attributes?.emoji === 'string' ? family.attributes.emoji : '',
		tone: typeof family.attributes?.tone === 'number' ? family.attributes.tone : null,
		unitLabel: family.sale_unit,
		content: storedContent(family.attributes),
		basePrice: amount(numeric(family.base_price)),
		isActive: family.active,
		isFeatured: family.featured,
		priceIsEstimate: family.price_is_reference,
		stockStatus: stockOf(family.stock_status, family.stock_count),
		stock: stockText(family.stock_count),
		image: imageDraft(family.cover_path ?? family.cover_thumb_path, family.cover_thumb_path),
		tiers: hasPresentations ? [] : familyTiers.map(tierDraft),
		presentations: hasPresentations ? presentationRows.map(presentationDraft) : null,
		hadPresentations: hasPresentations,
		variants,
		raw: { family, tiers: familyTiers, variantSlugs: variants.map((variant) => variant.slug) }
	};
}

// ── Validación ────────────────────────────────────────────────────────────

const required = (value: string): string | null => (value.trim() === '' ? 'Este campo es obligatorio.' : null);

/** Precio: hasta 6 enteros y 2 decimales, sin exponente ni signo (coma o punto). */
export const priceFormat = /^\d{1,6}(?:[.,]\d{1,2})?$/;
const priceMessage = 'Usa un precio con hasta dos decimales, por ejemplo 8.50.';
/** Base y escalas: se permite 0 (producto «por revisar»), pero con el mismo formato que los paquetes. */
const priceField = (value: string): string | null => (priceFormat.test(value.trim()) ? null : value.trim() === '' ? 'Ingresa un monto válido.' : priceMessage);
const packPriceField = (value: string): string | null => {
	const message = priceField(value);
	if (message !== null) return message;
	return (parseDecimal(value) ?? 0) > 0 ? null : 'El precio del paquete debe ser mayor que 0.';
};
const positiveInt = (value: string): string | null => {
	const text = value.trim();
	const parsed = /^\d+$/.test(text) ? Number.parseInt(text, 10) : null;
	return parsed === null || parsed < 2 ? 'Usa un número entero de 2 o más.' : null;
};

function tierListError(tiers: readonly TierDraft[], owner: string): string | null {
	const seen = new Set<number>();
	for (const tier of tiers) {
		const quantity = tierQuantity(tier);
		const unitPrice = parseDecimal(tier.unitPrice);
		if (quantity === null || quantity < 2 || unitPrice === null || unitPrice < 0 || !priceFormat.test(tier.unitPrice.trim())) {
			return `Revisa las cantidades y precios por unidad ${owner}.`;
		}
		if (seen.has(quantity)) return `La cantidad ${quantity} está repetida ${owner.replace(/^del /, 'en el ')}.`;
		seen.add(quantity);
	}
	return null;
}

/** Avisos que no bloquean el guardado (escala mayor que el precio base, precio 0). */
export function priceWarnings(draft: ProductDraft): string[] {
	const warnings: string[] = [];
	if (draft.presentations !== null) return warnings;
	const base = parseDecimal(draft.basePrice);
	if (base === 0) warnings.push('El precio base es S/ 0.00. Escribe cuánto cuesta.');
	if (base !== null && base > 0) {
		for (const tier of draft.tiers) {
			const price = parseDecimal(tier.unitPrice);
			if (price !== null && price >= base) warnings.push(`El precio por unidad de la cantidad ${tier.quantity.trim()} (S/ ${amount(price)}) no es menor que el precio base (S/ ${amount(base)}).`);
		}
	}
	return warnings;
}

/** `_pricingError`: códigos repetidos entre variantes, precios de paquete y escalas. */
export function pricingError(draft: ProductDraft): string | null {
	const owners = new Map<string, string>();
	for (const variant of draft.variants) {
		const sku = variant.sku.trim();
		if (sku === '') continue;
		const normalized = sku.toLowerCase();
		const previous = owners.get(normalized);
		if (previous !== undefined) {
			return `El código ${sku} está repetido en “${previous}” y “${variant.name.trim()}”. Cada opción necesita un código distinto.`;
		}
		owners.set(normalized, variant.name.trim() === '' ? 'una opción sin nombre' : variant.name.trim());
	}
	if (draft.presentations !== null) {
		if (!draft.presentations.some((pack) => pack.isActive)) {
			return 'Este producto se vende por paquetes: deja al menos una presentación publicada en el catálogo.';
		}
		for (const pack of draft.presentations) {
			if (packPriceField(pack.price) !== null) return 'Usa precios positivos con hasta dos decimales.';
		}
		return null;
	}
	return tierListError(draft.tiers, 'del producto');
}

/** Errores en línea (`TextFormField.validator`) más el recuadro de precios. */
export function validateDraft(draft: ProductDraft): DraftValidation {
	const fields: FieldErrors = {};
	const set = (field: string, message: string | null) => {
		if (message !== null) fields[field] = message;
	};
	set('name', required(draft.name));
	if (draft.presentations === null) set('basePrice', priceField(draft.basePrice));
	// Solo se revisa la unidad si se cambió (las antiguas, aunque raras, no bloquean el guardado).
	const unit = draft.unitLabel.trim();
	const storedUnit = (draft.raw?.family.sale_unit ?? '').trim();
	if (draft.presentations === null && knownSaleUnit(unit) === null && unit.toUpperCase() !== storedUnit.toUpperCase()) {
		set('unitLabel', customUnitError(unit));
	}
	const seenTiers = new Set<number>();
	for (const tier of draft.tiers) {
		set(`tier:${tier.key}:quantity`, positiveInt(tier.quantity));
		set(`tier:${tier.key}:unitPrice`, priceField(tier.unitPrice));
		const quantity = tierQuantity(tier);
		if (quantity !== null && quantity >= 2 && fields[`tier:${tier.key}:quantity`] === undefined) {
			if (seenTiers.has(quantity)) fields[`tier:${tier.key}:quantity`] = 'Esta cantidad está repetida.';
			seenTiers.add(quantity);
		}
	}
	for (const pack of draft.presentations ?? []) {
		set(`pack:${pack.key}:label`, required(pack.label));
		const quantity = pack.contentQuantity.trim();
		if (quantity !== '' && !/^[1-9]\d*$/.test(quantity)) fields[`pack:${pack.key}:quantity`] = 'Ingresa un número entero.';
		set(`pack:${pack.key}:price`, packPriceField(pack.price));
		// Como la del producto: la unidad escrita a mano solo se revisa si se cambió.
		if ((pack.saleUnitOther || (pack.saleUnit.trim() !== '' && knownSaleUnit(pack.saleUnit) === null)) && packUnitChanged(pack)) {
			set(`pack:${pack.key}:unit`, customUnitError(pack.saleUnit));
		}
	}
	if (draft.presentations === null) set('stock', stockError(draft.stock, draft.raw?.family.stock_count));
	for (const variant of draft.variants) {
		set(`variant:${variant.key}:name`, required(variant.name));
		if (draft.presentations === null) set(`variant:${variant.key}:stock`, stockError(variant.stock, variant.raw?.variant.stock_count));
		// Como la del producto: solo se revisa si se cambió respecto a lo guardado.
		const own = variant.unit.trim();
		const storedOwn = (variant.raw?.variant.sale_unit ?? '').trim();
		if (variant.unitOther || (own !== '' && knownSaleUnit(own) === null)) {
			if (own.toUpperCase() !== storedOwn.toUpperCase()) set(`variant:${variant.key}:unit`, customUnitError(own));
		}
	}
	return { fields, banner: pricingError(draft) };
}

// ── Formulario → carga útil de `admin_save_catalog_family` ────────────────

/**
 * Disponibilidad de la familia: con variantes la deducen sus opciones activas.
 * Si ninguna variante cambió de disponibilidad ni de visibilidad, se conserva el valor guardado
 * (un guardado sin cambios nunca reescribe «Consultar disponibilidad» como «Pocas unidades»).
 */
export function familyStockStatus(draft: ProductDraft): StockKey {
	if (draft.variants.length === 0 || hidesVariants(draft.slug)) return draft.stockStatus;
	const stored = draft.raw?.family.stock_status;
	if (stored && variantsUnchanged(draft)) return stored as StockKey;
	const active = draft.variants.filter((variant) => variant.active);
	if (active.length === 0 || active.every((variant) => variant.status === 'out_of_stock')) return 'out_of_stock';
	if (active.some((variant) => variant.status === 'in_stock')) return 'in_stock';
	if (active.every((variant) => variant.status === 'check_availability' || variant.status === 'made_to_order')) return 'check_availability';
	return 'low_stock';
}

function variantsUnchanged(draft: ProductDraft): boolean {
	const original = draft.raw?.variantSlugs;
	if (!original || original.length !== draft.variants.length) return false;
	const known = new Set(original);
	return draft.variants.every((variant) => {
		const row = variant.raw?.variant;
		return (
			row !== undefined &&
			known.has(variant.slug) &&
			variant.active === row.active &&
			variant.status === stockOf(row.stock_status, row.stock_count)
		);
	});
}

function tierPayload(tier: TierDraft): { minQuantity: number; unitPrice: number; label: string } {
	const minQuantity = Number.parseInt(tier.quantity.trim(), 10);
	return {
		minQuantity,
		unitPrice: parseDecimal(tier.unitPrice) ?? 0,
		label: minQuantity === tier.initialQuantity && tier.label !== null ? tier.label : defaultTierLabel(minQuantity)
	};
}

function rawTierPayload(tier: SnapshotTier): { minQuantity: number; unitPrice: number; label: string | null } {
	return { minQuantity: tier.min_qty, unitPrice: numeric(tier.unit_price), label: tier.label };
}

export function categoryAttributes(category: ModuleKey): Record<string, string> {
	return {
		module: category,
		...(category === 'korean_paper' ? { catalogGroup: 'Papel Coreano' } : {}),
		...(category === 'crowns' ? { catalogGroup: 'Coronas' } : {})
	};
}

/**
 * Atributos del producto con su categoría: `module` es el identificador de la categoría y, para Papel Coreano
 * y Coronas, también `catalogGroup`. Si el producto sale de una de esas dos, se quita el grupo viejo para que no
 * lo siga mostrando la tienda en la categoría anterior.
 */
export function withCategory(attributes: Record<string, unknown>, category: ModuleKey): Record<string, unknown> {
	const next: Record<string, unknown> = { ...attributes, ...categoryAttributes(category) };
	const group = typeof next['catalogGroup'] === 'string' ? next['catalogGroup'].toLowerCase() : '';
	if (category !== 'korean_paper' && /papel.?coreano|korean/.test(group)) delete next['catalogGroup'];
	if (category !== 'crowns' && /corona|crown/.test(group)) delete next['catalogGroup'];
	return next;
}

export type SavePayload = Record<string, unknown>;

/**
 * Texto en mayúsculas como el original, pero si el usuario no lo cambió se envía tal cual está guardado
 * (hay nombres antiguos en minúsculas: reescribirlos provocaría escrituras falsas en la base).
 */
function upperUnlessUnchanged(typed: string, stored: string | null | undefined): string {
	const next = typed.trim().toUpperCase();
	return stored !== null && stored !== undefined && stored.trim().toUpperCase() === next ? stored.trim() : next;
}

/**
 * Cantidad que se guarda. Con varias presentaciones (100 unidades, 1 kilo…) no hay una unidad común que contar:
 * se conserva lo guardado, y si el producto acaba de pasar a presentaciones, se quita el límite.
 */
function stockPayload(draft: Pick<ProductDraft, 'presentations' | 'hadPresentations'>, text: string, stored: number | null | undefined): number | null {
	if (draft.presentations === null) return stockValue(text);
	return draft.hadPresentations === false ? null : (stored ?? null);
}

function variantPayload(variant: VariantDraft, draft: ProductDraft): SavePayload {
	const raw = variant.raw?.variant ?? null;
	const payload: SavePayload = {
		id: variant.slug,
		name: upperUnlessUnchanged(variant.name, raw?.name),
		sku: variant.sku.trim().toUpperCase(),
		colorHex: raw?.color_hex ?? null,
		priceOverride: raw?.base_price === null || raw?.base_price === undefined ? null : numeric(raw.base_price),
		priceIsEstimate: raw?.price_is_reference ?? false,
		stock: stockPayload(draft, variant.stock, raw?.stock_count),
		stockStatus: variant.status,
		leadDays: raw?.prep_days ?? null,
		productionPoints: raw?.production_points ?? null,
		attributes: raw?.attributes ?? {},
		isActive: variant.active,
		priceTiers: (variant.raw?.tiers ?? []).map(rawTierPayload)
	};
	// La unidad propia solo viaja si cambió (clave ausente = la base no la toca): valor en mayúsculas o null.
	const nextUnit = variantUnitValue(variant);
	const storedUnit = (raw?.sale_unit ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
	if ((nextUnit ?? '') !== storedUnit) payload.saleUnit = nextUnit;
	// La foto solo viaja si el administrador la cambió: así un guardado de texto o precio
	// nunca reescribe la ruta canónica ni las derivadas.
	if (imageChanged(variant.image) && variant.image.persisted !== '') {
		payload.imageUrl = variant.image.persisted;
		if (variant.image.replacement) {
			payload.thumbPath = variant.image.replacement.thumbPath;
			payload.detailPath = variant.image.replacement.detailPath;
		}
	}
	return payload;
}

/** `attributes.color`: se guarda solo si hay texto; vacío lo quita. */
function withColor(attributes: Record<string, unknown>, color: string | undefined): Record<string, unknown> {
	const next = { ...attributes };
	const value = (color ?? '').trim();
	if (value === '') delete next['color'];
	else next['color'] = value;
	return next;
}

/** `attributes.contenido`, si es texto. */
export const storedContent = (attributes: Record<string, unknown> | null | undefined): string => (typeof attributes?.contenido === 'string' ? attributes.contenido : '');

/** Lo que trae cada paquete, rollo…: vacío lo quita; sin dato en el borrador se deja lo guardado. */
function withContent(attributes: Record<string, unknown>, content: string | undefined): Record<string, unknown> {
	if (content === undefined || content === storedContent(attributes)) return attributes;
	const next = { ...attributes };
	if (content.trim() === '') delete next['contenido'];
	else next['contenido'] = content.trim();
	return next;
}

/** `attributes.emoji` y `attributes.tone`: solo si se eligieron; sin elección no se escribe nada. */
function withLook(attributes: Record<string, unknown>, draft: Pick<ProductDraft, 'emoji' | 'tone'>): Record<string, unknown> {
	const next = { ...attributes };
	if (draft.emoji) next['emoji'] = draft.emoji;
	else delete next['emoji'];
	if (typeof draft.tone === 'number') next['tone'] = draft.tone;
	else delete next['tone'];
	return next;
}

/** Carga útil exacta que recibe `public.admin_save_catalog_family`. */
export function buildPayload(draft: ProductDraft, slug: string = draft.slug): SavePayload {
	const raw = draft.raw?.family ?? null;
	const hasPresentations = draft.presentations !== null;
	const payload: SavePayload = {
		id: slug,
		name: upperUnlessUnchanged(draft.name, raw?.name),
		category: draft.category,
		description: upperUnlessUnchanged(draft.description, raw?.description),
		sku: draft.sku.trim().toUpperCase(),
		unitLabel: saleUnitPayload(draft.unitLabel, raw?.sale_unit),
		basePrice: hasPresentations ? numeric(raw?.base_price) : (parseDecimal(draft.basePrice) ?? 0),
		startingAt: raw?.starting_at ?? false,
		priceIsEstimate: draft.priceIsEstimate,
		// Los precios por cantidad que se reemplazan por «varios precios» se descartan al guardar.
		priceTiers: hasPresentations
			? draft.hadPresentations === false
				? []
				: (draft.raw?.tiers ?? []).map(rawTierPayload)
			: draft.tiers.map(tierPayload),
		variants: draft.variants.map((variant) => variantPayload(variant, draft)),
		stock: stockPayload(draft, draft.stock, raw?.stock_count),
		stockStatus: familyStockStatus(draft),
		leadDays: raw?.prep_days ?? 0,
		productionPoints: raw?.production_points ?? 0,
		isActive: draft.isActive,
		isFeatured: draft.isFeatured,
		tags: raw?.tags ?? [],
		attributes: withLook(withContent(withColor(withCategory(raw?.attributes ?? {}, draft.category), draft.color), draft.content), draft),
		isNew: draft.isNew
	};
	if (raw) {
		payload.sortOrder = raw.sort_order;
		if (raw.updated_at) payload.expectedUpdatedAt = raw.updated_at;
	}
	if (draft.presentations !== null) {
		payload.presentations = draft.presentations.map((pack) => ({
			key: pack.slug,
			label: pack.label.trim(),
			contentQuantity: contentCleared(pack) || pack.contentQuantity.trim() === '' ? null : Number.parseInt(pack.contentQuantity.trim(), 10),
			contentUnit: contentCleared(pack) || pack.contentUnit.trim() === '' ? null : pack.contentUnit.trim(),
			price: parseDecimal(pack.price) ?? 0,
			isActive: pack.isActive,
			saleUnit: packSaleUnitPayload(pack)
		}));
	} else if (draft.hadPresentations === true) {
		// Pasó a «un precio con descuento por cantidad»: las presentaciones guardadas se quitan.
		payload.presentations = [];
	}
	if (imageChanged(draft.image) && draft.image.persisted !== '') {
		payload.imageUrl = draft.image.persisted;
		if (draft.image.replacement) {
			payload.coverThumbPath = draft.image.replacement.thumbPath;
			payload.coverDetailPath = draft.image.replacement.detailPath;
		}
	}
	return payload;
}

/** Identificador de un producto nuevo: el código (SKU) o, si falta, el nombre. */
export function newProductSlug(draft: Pick<ProductDraft, 'sku' | 'name'>): string {
	return normalizedDocumentId(draft.sku.trim() === '' ? draft.name : draft.sku);
}

/**
 * Copia de un producto: borrador nuevo, sin reutilizar identificadores, códigos ni cantidad.
 * El original no cambia; las fotos se reutilizan por su ruta (no se copian archivos).
 */
export function duplicateDraft(source: ProductDraft, options: { suffix: string; active: boolean }): ProductDraft {
	const copy = structuredClone(source);
	const family = copy.raw?.family;
	const stamp = Date.now();
	const reused = (image: ImageDraft, detail: string | null | undefined, thumb: string | null | undefined): ImageDraft => ({
		...image,
		initial: '',
		replacement: image.replacement ?? (detail || thumb ? { detailPath: detail ?? image.persisted, thumbPath: thumb ?? image.preview } : null)
	});
	return {
		...copy,
		isNew: true,
		slug: '',
		name: `${copy.name}${options.suffix}`.slice(0, 64),
		sku: '',
		isActive: options.active,
		// Ya no se eligen en el panel: una copia no las hereda.
		isFeatured: false,
		priceIsEstimate: false,
		stock: '',
		raw: null,
		image: reused(copy.image, family?.cover_detail_path, family?.cover_thumb_path),
		tiers: copy.tiers.map((tier) => ({ ...tier, key: nextKey('tier') })),
		presentations: copy.presentations?.map((pack) => ({ ...pack, key: nextKey('pack') })) ?? null,
		variants: copy.variants.map((variant, index) => ({
			// Con muchos colores, el identificador al azar podía repetirse.
			...newVariantDraft(`variante-${stamp}-${index}`),
			name: variant.name,
			status: variant.status,
			active: variant.active,
			unit: variant.unit,
			unitOther: variant.unitOther,
			image: reused(variant.image, variant.raw?.variant.detail_path, variant.raw?.variant.thumb_path)
		}))
	};
}

/** Huella del borrador para detectar cambios sin guardar (`_draftSnapshot`). */
export function draftSnapshot(draft: ProductDraft): string {
	return JSON.stringify({
		name: draft.name,
		category: draft.category,
		sku: draft.sku,
		description: draft.description,
		color: draft.color ?? '',
		emoji: draft.emoji ?? '',
		tone: draft.tone ?? null,
		unitLabel: draft.unitLabel,
		basePrice: draft.basePrice,
		isActive: draft.isActive,
		isFeatured: draft.isFeatured,
		priceIsEstimate: draft.priceIsEstimate,
		stockStatus: draft.stockStatus,
		stock: draft.stock.trim(),
		imageChanged: imageChanged(draft.image),
		tiers: draft.tiers.map((tier) => ({
			quantity: tier.quantity,
			unitPrice: tier.unitPrice,
			label: tier.label,
			initialQuantity: tier.initialQuantity
		})),
		presentations: draft.presentations?.map((pack) => ({ ...pack, key: undefined })) ?? null,
		variants: draft.variants.map((variant) => ({
			id: variant.slug,
			name: variant.name,
			sku: variant.sku,
			status: variant.status,
			stock: variant.stock.trim(),
			active: variant.active,
			unit: variant.unit,
			imageChanged: imageChanged(variant.image)
		}))
	});
}

export function stockLabel(key: StockKey): string {
	return stockLabels[key];
}
