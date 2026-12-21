import { toCents, type PriceTier, type StockStatus } from '#lib/domain/pricing.ts';
import { knownCategoryLabels, type SearchCategory } from '#lib/domain/search.ts';
import { catalogImageUrl, pickImagePaths } from './images';
import { parseSettings } from './settings';
import type {
	CatalogCategory,
	CatalogPresentation,
	CatalogProduct,
	CatalogVariant,
	SnapshotCategory,
	SnapshotFamily,
	SnapshotTier,
	SnapshotVariant,
	StorefrontCatalog,
	StorefrontSnapshot,
} from './types';

export interface AdaptOptions {
	/** URL base del proyecto Supabase, para componer las fotos públicas. */
	supabaseUrl: string;
}

const stockStatuses: readonly StockStatus[] = [
	'in_stock',
	'low_stock',
	'out_of_stock',
	'made_to_order',
	'check_availability',
];

function stockStatusOf(value: unknown, stock: number | null): StockStatus {
	const normalized = String(value ?? '')
		.trim()
		.toLowerCase();
	const found = stockStatuses.find((status) => status === normalized);
	if (found) return found;
	if (normalized === '' && stock !== null) return stock <= 0 ? 'out_of_stock' : 'in_stock';
	return 'check_availability';
}

/** Importe en soles (número o texto de Postgres) a céntimos enteros. */
export function priceCents(value: number | string | null | undefined): number {
	if (value === null || value === undefined || value === '') return 0;
	try {
		return toCents(typeof value === 'number' ? String(Number(value.toFixed(2))) : value);
	} catch {
		const parsed = Number(value);
		return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0;
	}
}

function upperAttributes(raw: Record<string, unknown> | null): Record<string, string> {
	const result: Record<string, string> = {};
	for (const [key, value] of Object.entries(raw ?? {})) {
		result[key] = String(value ?? '').toUpperCase();
	}
	return result;
}

/**
 * Misma regla que `CatalogProduct.fromMap`: el módulo (o el grupo de catálogo)
 * decide Papel Coreano y Coronas; si no, manda el tipo de la familia.
 */
export function resolveCategory(kind: string, attributes: Record<string, unknown> | null): SearchCategory {
	const raw = attributes ?? {};
	const moduleAttr = String(raw.module ?? raw.MODULE ?? raw.catalogGroup ?? raw.CATALOGGROUP ?? '').toLowerCase();
	if (
		moduleAttr.includes('papel_coreano') ||
		moduleAttr.includes('korean_paper') ||
		moduleAttr === 'papel coreano'
	) {
		return 'korean_paper';
	}
	if (moduleAttr.includes('corona') || moduleAttr.includes('crown')) return 'crowns';
	switch (kind.trim().toLowerCase().replace(/[^a-z0-9]/g, '')) {
		case 'koreanpaper':
		case 'papelcoreano':
		case 'papel':
			return 'korean_paper';
		case 'crown':
		case 'crowns':
		case 'corona':
		case 'coronas':
			return 'crowns';
		case 'bouquet':
		case 'bouquets':
		case 'ramo':
		case 'ramos':
			return 'bouquets';
		case 'gift':
		case 'gifts':
		case 'personalizedgift':
		case 'personalizedgifts':
			return 'personalized_gifts';
		default:
			return 'materials';
	}
}

function toTiers(rows: readonly SnapshotTier[] | undefined): PriceTier[] {
	return [...(rows ?? [])]
		.map((row) => ({
			minQuantity: Math.max(1, Math.trunc(row.min_qty)),
			unitPriceCents: priceCents(row.unit_price),
			label: row.label === null || row.label === undefined ? null : row.label.toUpperCase(),
		}))
		.sort((a, b) => a.minQuantity - b.minQuantity);
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string | undefined): Map<string, T[]> {
	const grouped = new Map<string, T[]>();
	for (const row of rows) {
		const id = key(row);
		if (!id) continue;
		const list = grouped.get(id);
		if (list) list.push(row);
		else grouped.set(id, [row]);
	}
	return grouped;
}

function compareText(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

function adaptVariant(
	row: SnapshotVariant,
	tiers: readonly SnapshotTier[] | undefined,
	options: AdaptOptions,
): CatalogVariant {
	const images = pickImagePaths(row.image_path, row.thumb_path, row.detail_path);
	const stock = row.stock_count ?? null;
	return {
		id: row.slug,
		name: row.name.toUpperCase(),
		sku: row.sku === null ? null : row.sku.toUpperCase(),
		priceOverrideCents: row.base_price === null ? null : priceCents(row.base_price),
		unitLabel: row.sale_unit?.trim() ? row.sale_unit.trim().toUpperCase() : null,
		productionPoints: row.production_points ?? null,
		isActive: row.active,
		stock,
		stockStatus: stockStatusOf(row.stock_status, stock),
		priceTiers: toTiers(tiers),
		attributes: upperAttributes(row.attributes),
		colorHex: row.color_hex,
		thumbUrl: catalogImageUrl(images.thumbnail, options.supabaseUrl),
		detailUrl: catalogImageUrl(images.detail, options.supabaseUrl),
		sortOrder: row.sort_order,
	};
}

function adaptFamily(
	row: SnapshotFamily,
	variants: readonly SnapshotVariant[],
	familyTiers: readonly SnapshotTier[] | undefined,
	variantTiers: ReadonlyMap<string, SnapshotTier[]>,
	presentations: readonly CatalogPresentation[],
	category: { slug: string; name: string },
	options: AdaptOptions,
): CatalogProduct {
	const images = pickImagePaths(row.cover_path, row.cover_thumb_path, row.cover_detail_path);
	const stock = row.stock_count ?? null;
	const sortedVariants = [...variants].sort(
		(a, b) => a.sort_order - b.sort_order || compareText(a.name, b.name),
	);
	// Con presentaciones el precio de referencia es el del paquete más económico y
	// no hay escala ni precio por variante (el paquete se vende completo).
	const hasPresentations = presentations.length > 0;
	const cheapestPack = hasPresentations
		? Math.min(...presentations.map((presentation) => presentation.priceCents))
		: 0;
	// Unidad del precio más económico («Desde S/ 8.00 · por paquete»); sin unidad propia, paquete.
	const cheapestUnit = hasPresentations
		? (presentations.find((presentation) => presentation.priceCents === cheapestPack)?.saleUnit ?? null)
		: null;
	const adaptedVariants = sortedVariants.map((variant) => {
		const adapted = adaptVariant(variant, variantTiers.get(variant.id), options);
		return hasPresentations ? { ...adapted, priceOverrideCents: null, priceTiers: [], unitLabel: null } : adapted;
	});
	return {
		id: row.slug,
		name: row.name.toUpperCase(),
		category: category.slug,
		categoryName: category.name,
		description: row.description.toUpperCase(),
		sku: row.sku === null ? null : row.sku.toUpperCase(),
		unitLabel: hasPresentations ? (cheapestUnit ?? 'PAQUETE') : row.sale_unit.toUpperCase(),
		basePriceCents: hasPresentations ? cheapestPack : priceCents(row.base_price),
		startingAt: hasPresentations ? true : row.starting_at,
		priceIsReference: row.price_is_reference,
		priceTiers: hasPresentations ? [] : toTiers(familyTiers),
		variants: adaptedVariants,
		stock,
		stockStatus: stockStatusOf(row.stock_status, stock),
		productionPoints: Math.max(0, row.production_points ?? 0),
		isActive: row.active,
		isFeatured: row.featured,
		sortOrder: Math.max(0, row.sort_order),
		thumbUrl: catalogImageUrl(images.thumbnail, options.supabaseUrl),
		detailUrl: catalogImageUrl(images.detail, options.supabaseUrl),
		tags: (row.tags ?? []).map((tag) => tag.toUpperCase()),
		attributes: upperAttributes(row.attributes),
		presentations,
	};
}

const legacyOrder = ['materials', 'korean_paper', 'crowns', 'bouquets', 'personalized_gifts'];

function sortedActiveCategories(rows: readonly SnapshotCategory[] | undefined): SnapshotCategory[] {
	return (rows ?? [])
		.filter((row) => row.active !== false)
		.sort((a, b) => a.sort_order - b.sort_order || compareText(a.name.toLowerCase(), b.name.toLowerCase()));
}

/**
 * Categoría de una familia. La fuente de verdad es `category_id` contra las categorías del snapshot.
 * Snapshot anterior (sin `cover_path` en las categorías o sin categorías) o familia sin `category_id`:
 * regla antigua por módulo y tipo (`resolveCategory`). Una familia cuya categoría no está entre las
 * activas queda oculta (`null`): la base tampoco la deja cotizar.
 */
function categoryOfFamily(
	row: SnapshotFamily,
	byId: ReadonlyMap<string, SnapshotCategory>,
	legacy: boolean,
	activeSlugs: ReadonlySet<string>,
): { slug: string; name: string } | null {
	const found = row.category_id ? byId.get(row.category_id) : undefined;
	if (found && !legacy) return { slug: found.slug, name: found.name };
	if (!legacy && row.category_id) return null;
	const slug = resolveCategory(row.kind, row.attributes);
	if (!legacy && !activeSlugs.has(slug)) return null;
	const named = [...byId.values()].find((category) => category.slug === slug);
	return { slug, name: named?.name ?? knownCategoryLabels[slug] ?? slug };
}

/** Convierte el snapshot público de Supabase en el catálogo que consume la tienda. */
export function adaptSnapshot(snapshot: StorefrontSnapshot, options: AdaptOptions): StorefrontCatalog {
	const variantsByFamily = groupBy(snapshot.variants ?? [], (row) => row.family_id);
	const familyTiers = groupBy(snapshot.familyPriceTiers ?? [], (row) => row.family_id);
	const variantTiers = groupBy(snapshot.variantPriceTiers ?? [], (row) => row.variant_id);
	const presentationsByFamily = groupBy(snapshot.presentations ?? [], (row) => row.family_id);

	const snapshotCategories = sortedActiveCategories(snapshot.categories);
	const byId = new Map(snapshotCategories.map((category) => [category.id, category]));
	const activeSlugs = new Set(snapshotCategories.map((category) => category.slug));
	const legacy =
		snapshotCategories.length === 0 || snapshotCategories.some((category) => !('cover_path' in category));

	const products: CatalogProduct[] = [];
	for (const family of snapshot.families ?? []) {
		const category = categoryOfFamily(family, byId, legacy, activeSlugs);
		if (category === null) continue;
		const presentations: CatalogPresentation[] = (presentationsByFamily.get(family.id) ?? []).map(
			(row) => ({
				key: row.key,
				label: row.label,
				contentQuantity: row.content_quantity,
				contentUnit: row.content_unit,
				priceCents: priceCents(row.price),
				...(row.sale_unit?.trim() ? { saleUnit: row.sale_unit.trim().toUpperCase() } : {}),
			}),
		);
		products.push(
			adaptFamily(
				family,
				variantsByFamily.get(family.id) ?? [],
				familyTiers.get(family.id),
				variantTiers,
				presentations,
				category,
				options,
			),
		);
	}
	products.sort(
		(a, b) =>
			a.sortOrder - b.sortOrder || compareText(a.name.toLowerCase(), b.name.toLowerCase()),
	);

	let categories: CatalogCategory[];
	if (legacy) {
		// Sin categorías confiables: las que usan las familias, en el orden de siempre.
		const used = new Map<string, string>();
		for (const product of products) used.set(product.category, product.categoryName ?? product.category);
		categories = [...used.entries()]
			.sort(([a], [b]) => {
				const ia = legacyOrder.indexOf(a);
				const ib = legacyOrder.indexOf(b);
				return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || compareText(a, b);
			})
			.map(([slug, name], index) => ({ slug, name, sortOrder: (index + 1) * 10 }));
	} else {
		categories = snapshotCategories.map((category) => ({
			slug: category.slug,
			name: category.name,
			sortOrder: category.sort_order,
		}));
	}
	return {
		version: snapshot.version,
		categories,
		products,
		settings: parseSettings(snapshot.settings),
		availability: snapshot.availability ?? null,
	};
}
