import type { PricingProduct, PricingVariant } from '#lib/domain/pricing.ts';
import type { SearchProduct, SearchVariant } from '#lib/domain/search.ts';

/** Estado crudo del snapshot público: `rpc/get_storefront_snapshot`. */
export interface SnapshotCategory {
	id: string;
	slug: string;
	name: string;
	kind: string;
	description: string;
	active: boolean;
	sort_order: number;
	/** Foto de portada (ausente en snapshots anteriores a las categorías dinámicas). */
	cover_path?: string | null;
	updated_at?: string;
}

export interface SnapshotFamily {
	id: string;
	slug: string;
	name: string;
	category_id: string;
	kind: string;
	description: string;
	sku: string | null;
	sale_unit: string;
	base_price: number | string;
	starting_at: boolean;
	price_is_reference: boolean;
	stock_count: number | null;
	stock_status: string;
	prep_days: number;
	production_points: number;
	tags: string[] | null;
	attributes: Record<string, unknown> | null;
	cover_path: string | null;
	cover_thumb_path: string | null;
	cover_detail_path: string | null;
	active: boolean;
	featured: boolean;
	sort_order: number;
}

export interface SnapshotVariant {
	id: string;
	family_id: string;
	slug: string;
	name: string;
	sku: string | null;
	color_hex: string | null;
	attributes: Record<string, unknown> | null;
	base_price: number | string | null;
	price_is_reference: boolean;
	stock_count: number | null;
	stock_status: string;
	prep_days: number | null;
	production_points: number | null;
	image_path: string | null;
	thumb_path: string | null;
	detail_path: string | null;
	active: boolean;
	sort_order: number;
	/** Unidad propia de la variante; ausente o `null` = la del producto. */
	sale_unit?: string | null;
}

export interface SnapshotTier {
	family_id?: string;
	variant_id?: string;
	min_qty: number;
	unit_price: number | string;
	label: string | null;
}

export interface SnapshotPresentation {
	family_id: string;
	key: string;
	label: string;
	content_quantity: number | null;
	content_unit: string | null;
	price: number | string;
	/** Unidad con la que se vende este precio; ausente o `null` = paquete. */
	sale_unit?: string | null;
}

export interface SnapshotSettings {
	texts?: Record<string, unknown>;
	checkoutFields?: unknown[];
	pickupLocation?: Record<string, unknown>;
	whatsappNumber?: unknown;
}

export interface StorefrontSnapshot {
	schemaVersion?: number;
	version: number;
	categories: SnapshotCategory[];
	families: SnapshotFamily[];
	variants: SnapshotVariant[];
	familyPriceTiers: SnapshotTier[];
	variantPriceTiers: SnapshotTier[];
	presentations: SnapshotPresentation[];
	settings: SnapshotSettings | null;
	availability: Record<string, unknown> | null;
}

/** Presentación comercial: se vende el paquete completo, nunca por pieza. */
export interface CatalogPresentation {
	key: string;
	label: string;
	contentQuantity: number | null;
	contentUnit: string | null;
	priceCents: number;
	/** Unidad con la que se vende este precio (`KILO`, `UNIDAD`…); ausente o `null` = paquete. */
	saleUnit?: string | null;
}

export type CatalogVariant = PricingVariant &
	SearchVariant & {
		readonly colorHex: string | null;
		/** Miniatura para tarjetas. */
		readonly thumbUrl: string | null;
		/** Imagen de detalle. */
		readonly detailUrl: string | null;
		readonly sortOrder: number;
	};

/**
 * Familia lista para la interfaz. Cumple los contratos de precios y búsqueda del
 * dominio sin modificarlos; lo propio de la tienda va en campos adicionales.
 */
export type CatalogProduct = Omit<PricingProduct, 'variants' | 'presentations'> &
	Omit<SearchProduct, 'variants'> & {
		readonly variants: readonly CatalogVariant[];
		readonly startingAt: boolean;
		readonly priceIsReference: boolean;
		readonly isFeatured: boolean;
		readonly thumbUrl: string | null;
		readonly detailUrl: string | null;
		/** Familias con presentaciones (perlas, alambre). El dominio aún no las calcula. */
		readonly presentations: readonly CatalogPresentation[];
	};

export type CatalogTile = { product: CatalogProduct; variant: CatalogVariant | null };

/** Categoría pública de la tienda (activa, en el orden de la dueña). */
export interface CatalogCategory {
	readonly slug: string;
	readonly name: string;
	readonly sortOrder: number;
}

export interface StorefrontCatalog {
	version: number;
	/** Categorías activas por `sort_order`; pueden estar vacías (ver `visibleCategories`). */
	categories: readonly CatalogCategory[];
	products: readonly CatalogProduct[];
	settings: StorefrontSettings;
	availability: Record<string, unknown> | null;
}

export interface StorefrontSettings {
	whatsappNumber: string;
	pickupLocation: { name: string; address: string; latitude: number | null; longitude: number | null };
	checkoutFields: readonly Record<string, unknown>[];
	texts: Readonly<Record<string, string>>;
}
