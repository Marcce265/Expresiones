import { resolveCategory } from '#lib/catalog/adapter.ts';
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
import { adminStockStatuses } from './types.ts';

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
export function tierHint(tier: Pick<TierDraft, 'quantity' | 'unitPrice'>): string {
	const quantity = tierQuantity(tier);
	const unitPrice = parseDecimal(tier.unitPrice);
	if (quantity === null || quantity < 1 || unitPrice === null) {
		return 'Completa cantidad y precio por unidad.';
	}
	return `${presentationName(quantity)} · Total S/ ${amount(unitPrice * quantity)} (${quantity} × S/ ${amount(unitPrice)})`;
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
	return {
		key: nextKey('variant'),
		slug: variant.slug,
		name: variant.name,
		sku: variant.sku ?? '',
		status: stockOf(variant.stock_status, variant.stock_count),
		active: variant.active,
		image: imageDraft(variant.image_path ?? variant.thumb_path, variant.thumb_path),
		raw: { variant, tiers: [...tiers] }
	};
}

/** Variante nueva (`_VariantDraft.create`): id provisional, disponible. */
export function newVariantDraft(slug = `variante-${Date.now()}${Math.floor(Math.random() * 1000)}`): VariantDraft {
	return {
		key: nextKey('variant'),
		slug,
		name: '',
		sku: '',
		status: 'in_stock',
		active: true,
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
		unitLabel: 'UNIDAD',
		basePrice: '',
		isActive: true,
		isFeatured: false,
		priceIsEstimate: false,
		stockStatus: 'in_stock',
		image: imageDraft('', ''),
		tiers: [],
		presentations: null,
		variants: [],
		raw: null
	};
}

export function presentationDraft(row: AdminRaw['presentations'][number]): PresentationDraft {
	return {
		key: nextKey('pack'),
		slug: row.key,
		label: row.label,
		contentQuantity: row.content_quantity === null ? '' : String(row.content_quantity),
		contentUnit: row.content_unit ?? '',
		price: amount(numeric(row.price)),
		isActive: row.active ?? true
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
		isActive: true
	};
}

/** Formulario de un producto existente a partir de lo que lee el panel. */
export function draftFromRaw(raw: AdminRaw, slug: string): ProductDraft | null {
	const family = raw.families.find((row) => row.slug === slug);
	if (!family) return null;
	const category = resolveCategory(family.kind, family.attributes) as ModuleKey;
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
		unitLabel: family.sale_unit,
		basePrice: amount(numeric(family.base_price)),
		isActive: family.active,
		isFeatured: family.featured,
		priceIsEstimate: family.price_is_reference,
		stockStatus: stockOf(family.stock_status, family.stock_count),
		image: imageDraft(family.cover_path ?? family.cover_thumb_path, family.cover_thumb_path),
		tiers: hasPresentations ? [] : familyTiers.map(tierDraft),
		presentations: hasPresentations ? presentationRows.map(presentationDraft) : null,
		variants,
		raw: { family, tiers: familyTiers }
	};
}

// ── Validación ────────────────────────────────────────────────────────────

const required = (value: string): string | null => (value.trim() === '' ? 'Este campo es obligatorio.' : null);
const nonNegativeDecimal = (value: string): string | null => {
	const parsed = parseDecimal(value);
	return parsed === null || parsed < 0 ? 'Ingresa un monto válido.' : null;
};
const positiveInt = (value: string): string | null => {
	const text = value.trim();
	const parsed = /^[+-]?\d+$/.test(text) ? Number.parseInt(text, 10) : null;
	return parsed === null || parsed < 2 ? 'Mínimo 2.' : null;
};

function tierListError(tiers: readonly TierDraft[], owner: string): string | null {
	const seen = new Set<number>();
	for (const tier of tiers) {
		const quantity = tierQuantity(tier);
		const unitPrice = parseDecimal(tier.unitPrice);
		if (quantity === null || quantity < 2 || unitPrice === null || unitPrice < 0) {
			return `Revisa las cantidades y precios por unidad de ${owner}.`;
		}
		if (seen.has(quantity)) return `La cantidad ${quantity} está repetida en ${owner}.`;
		seen.add(quantity);
	}
	return null;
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
		for (const pack of draft.presentations) {
			const price = parseDecimal(pack.price);
			if (!/^\d{1,8}(?:[.,]\d{1,2})?$/.test(pack.price.trim()) || price === null || price <= 0) {
				return 'Usa precios positivos con hasta dos decimales.';
			}
		}
		return null;
	}
	return tierListError(draft.tiers, 'el producto');
}

/** Errores en línea (`TextFormField.validator`) más el recuadro de precios. */
export function validateDraft(draft: ProductDraft): DraftValidation {
	const fields: FieldErrors = {};
	const set = (field: string, message: string | null) => {
		if (message !== null) fields[field] = message;
	};
	set('name', required(draft.name));
	if (draft.presentations === null) set('basePrice', nonNegativeDecimal(draft.basePrice));
	for (const tier of draft.tiers) {
		set(`tier:${tier.key}:quantity`, positiveInt(tier.quantity));
		set(`tier:${tier.key}:unitPrice`, nonNegativeDecimal(tier.unitPrice));
	}
	for (const pack of draft.presentations ?? []) {
		set(`pack:${pack.key}:label`, required(pack.label));
		const quantity = pack.contentQuantity.trim();
		if (quantity !== '' && !/^[1-9]\d*$/.test(quantity)) fields[`pack:${pack.key}:quantity`] = 'Ingresa un número entero.';
		set(`pack:${pack.key}:price`, nonNegativeDecimal(pack.price));
	}
	for (const variant of draft.variants) set(`variant:${variant.key}:name`, required(variant.name));
	return { fields, banner: pricingError(draft) };
}

// ── Formulario → carga útil de `admin_save_catalog_family` ────────────────

/** Disponibilidad de la familia: con variantes la deducen sus opciones activas. */
export function familyStockStatus(draft: ProductDraft): StockKey {
	if (draft.variants.length === 0 || hidesVariants(draft.slug)) return draft.stockStatus;
	const active = draft.variants.filter((variant) => variant.active);
	if (active.length === 0 || active.every((variant) => variant.status === 'out_of_stock')) return 'out_of_stock';
	return active.some((variant) => variant.status === 'in_stock') ? 'in_stock' : 'low_stock';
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

/** Las secciones Papel Coreano y Coronas se guardan como `materials` con su módulo en `attributes`. */
export function storedCategory(category: ModuleKey): string {
	return category === 'korean_paper' || category === 'crowns' ? 'materials' : category;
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

function variantPayload(variant: VariantDraft): SavePayload {
	const raw = variant.raw?.variant ?? null;
	const payload: SavePayload = {
		id: variant.slug,
		name: upperUnlessUnchanged(variant.name, raw?.name),
		sku: variant.sku.trim().toUpperCase(),
		colorHex: raw?.color_hex ?? null,
		priceOverride: raw?.base_price === null || raw?.base_price === undefined ? null : numeric(raw.base_price),
		priceIsEstimate: raw?.price_is_reference ?? false,
		stock: raw?.stock_count ?? null,
		stockStatus: variant.status,
		leadDays: raw?.prep_days ?? null,
		productionPoints: raw?.production_points ?? null,
		attributes: raw?.attributes ?? {},
		isActive: variant.active,
		priceTiers: (variant.raw?.tiers ?? []).map(rawTierPayload)
	};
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

/** Carga útil exacta que recibe `public.admin_save_catalog_family`. */
export function buildPayload(draft: ProductDraft, slug: string = draft.slug): SavePayload {
	const raw = draft.raw?.family ?? null;
	const hasPresentations = draft.presentations !== null;
	const payload: SavePayload = {
		id: slug,
		name: upperUnlessUnchanged(draft.name, raw?.name),
		category: storedCategory(draft.category),
		description: upperUnlessUnchanged(draft.description, raw?.description),
		sku: draft.sku.trim().toUpperCase(),
		unitLabel: draft.unitLabel.trim() === '' ? 'UNIDAD' : draft.unitLabel.trim(),
		basePrice: hasPresentations ? numeric(raw?.base_price) : (parseDecimal(draft.basePrice) ?? 0),
		startingAt: raw?.starting_at ?? false,
		priceIsEstimate: draft.priceIsEstimate,
		priceTiers: hasPresentations
			? (draft.raw?.tiers ?? []).map(rawTierPayload)
			: draft.tiers.map(tierPayload),
		variants: draft.variants.map(variantPayload),
		stock: raw?.stock_count ?? null,
		stockStatus: familyStockStatus(draft),
		leadDays: raw?.prep_days ?? 0,
		productionPoints: raw?.production_points ?? 0,
		isActive: draft.isActive,
		isFeatured: draft.isFeatured,
		tags: raw?.tags ?? [],
		attributes: { ...(raw?.attributes ?? {}), ...categoryAttributes(draft.category) },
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
			contentQuantity: pack.contentQuantity.trim() === '' ? null : Number.parseInt(pack.contentQuantity.trim(), 10),
			contentUnit: pack.contentUnit.trim() === '' ? null : pack.contentUnit.trim(),
			price: parseDecimal(pack.price) ?? 0,
			isActive: pack.isActive
		}));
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

/** Huella del borrador para detectar cambios sin guardar (`_draftSnapshot`). */
export function draftSnapshot(draft: ProductDraft): string {
	return JSON.stringify({
		name: draft.name,
		category: draft.category,
		sku: draft.sku,
		description: draft.description,
		unitLabel: draft.unitLabel,
		basePrice: draft.basePrice,
		isActive: draft.isActive,
		isFeatured: draft.isFeatured,
		priceIsEstimate: draft.priceIsEstimate,
		stockStatus: draft.stockStatus,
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
			active: variant.active,
			imageChanged: imageChanged(variant.image)
		}))
	});
}

export function stockLabel(key: StockKey): string {
	return adminStockStatuses.find((status) => status.key === key)?.label ?? '';
}
