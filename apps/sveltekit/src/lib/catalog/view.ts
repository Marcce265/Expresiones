import type { StockStatus } from '#lib/domain/pricing.ts';
import {
	expandCatalogTiles,
	filterFamilyTiles,
	searchProducts,
	type SearchCategory,
} from '#lib/domain/search.ts';
import type { CatalogProduct, CatalogTile, CatalogVariant } from './types';

/** Etiquetas de disponibilidad (`StockStatus.label` de Flutter). */
export const stockStatusLabels: Record<StockStatus, string> = {
	in_stock: 'Disponible',
	low_stock: 'Pocas unidades',
	out_of_stock: 'Agotado',
	made_to_order: 'Hecho a pedido',
	check_availability: 'Consultar disponibilidad',
};

export function stockStatusFor(product: CatalogProduct, variant: CatalogVariant | null): StockStatus {
	return variant?.stockStatus ?? product.stockStatus ?? 'check_availability';
}

/** Texto de la píldora de disponibilidad (`_AvailabilityPill`). */
export function availabilityLabel(
	status: StockStatus,
	stock: number | null | undefined,
	unitLabel: string,
): string {
	const label = stockStatusLabels[status];
	if (stock === null || stock === undefined || status === 'out_of_stock') return label;
	const units = stock === 1 ? unitLabel : unitLabel === 'unidad' ? 'unidades' : `${unitLabel}s`;
	return `${label} · ${stock} ${units}`;
}

export function activeVariants(product: CatalogProduct): CatalogVariant[] {
	return product.variants.filter((variant) => variant.isActive);
}

/** `usesSharedFamilyPricing`: todas las opciones activas cuestan lo mismo. */
export function usesSharedFamilyPricing(product: CatalogProduct): boolean {
	const variants = activeVariants(product);
	return (
		variants.length > 0 &&
		variants.every((variant) => variant.priceOverrideCents == null && variant.priceTiers.length === 0)
	);
}

/** Rótulo sobre el buscador de la familia (`_familyOptionLabel`). */
export function familyOptionLabel(family: CatalogProduct): string {
	if (
		family.id === 'limpiapipas-premium-8mm' ||
		family.id === 'cinta-satinada-100m' ||
		family.id === 'papel-coreano-impermeable' ||
		family.id === 'papel-coreano'
	) {
		return 'Elige un color';
	}
	return family.category === 'korean_paper' ? 'Elige un color' : 'Elige una opción';
}

/** La portada de la familia y la foto del detalle son cuadradas en estas líneas. */
export function isSquareFamilyCover(product: CatalogProduct): boolean {
	return product.id === 'limpiapipas-premium-8mm' || product.category === 'korean_paper';
}

export function isSquareDetail(product: CatalogProduct): boolean {
	return (
		product.id === 'limpiapipas-premium-8mm' ||
		product.id === 'cinta-satinada-100m' ||
		product.category === 'korean_paper'
	);
}

const hiddenAttributeKeys = new Set([
	'cropbottom',
	'catalogindex',
	'palettenumber',
	'sourceimage',
	'imagesource',
	'sku',
	'codigo',
	'código',
	// Dato interno del catálogo (en inglés): la clienta ya está viendo el módulo.
	'module',
]);

/** Etiquetas de la tarjeta «Descripción del producto» (`ProductDescriptionCard._badges`). */
export function descriptionBadges(product: CatalogProduct): string[] {
	if (product.presentations.length > 0) return [];
	const badges: string[] = [];
	for (const [key, value] of Object.entries(product.attributes)) {
		const lower = key.toLowerCase();
		if (lower.startsWith('merged') || hiddenAttributeKeys.has(lower) || value.trim() === '') continue;
		if (lower === 'assetcount') {
			const count =
				product.variants.length > 0 ? String(activeVariants(product).length) : value.trim();
			badges.push(`OPCIONES: ${count} ${count === '1' ? 'TONO' : 'TONOS'}`);
		} else if (lower === 'cataloggroup') {
			badges.push(`SECCIÓN: ${value.toUpperCase()}`);
		} else {
			badges.push(`${key.toUpperCase()}: ${value}`);
		}
	}
	return badges;
}

export const defaultProductDescription =
	'Elaborado artesanalmente con materiales seleccionados de la más alta calidad para garantizar acabados impecables.';

/** Hasta cuatro fotos de opciones para el mosaico cuando la familia no tiene portada. */
export function familyMosaicImages(product: CatalogProduct): string[] {
	const images: string[] = [];
	for (const variant of activeVariants(product)) {
		const image = variant.thumbUrl ?? variant.detailUrl;
		if (image && !images.includes(image)) images.push(image);
		if (images.length === 4) break;
	}
	if (images.length === 0) {
		const image = product.thumbUrl ?? product.detailUrl;
		if (image) images.push(image);
	}
	return images;
}

/** Productos públicos de una sección del catálogo. */
export function productsInCategory(
	products: readonly CatalogProduct[],
	category: SearchCategory,
): CatalogProduct[] {
	return products.filter((product) => product.isActive && product.category === category);
}

/** Tarjetas de la pantalla de catálogo (raíz de la sección o dentro de una familia). */
export function catalogTiles(
	available: readonly CatalogProduct[],
	family: CatalogProduct | null,
	query: string,
): CatalogTile[] {
	const text = query.trim();
	if (text === '') {
		return family === null
			? available.map((product) => ({ product, variant: null }))
			: (expandCatalogTiles([family]) as CatalogTile[]);
	}
	if (family === null) return searchProducts(available, text) as CatalogTile[];
	return filterFamilyTiles(expandCatalogTiles([family]) as CatalogTile[], text) as CatalogTile[];
}

/** Destino de una tarjeta: abrir la familia o ir al detalle (`_openTile`). */
export function tileHref(tile: CatalogTile, category: string, insideFamily: boolean): string {
	const variants = activeVariants(tile.product);
	if (!insideFamily && tile.variant === null && variants.length > 1) {
		return `/catalogo?categoria=${encodeURIComponent(category)}&familia=${encodeURIComponent(tile.product.id)}`;
	}
	const base = `/producto/${encodeURIComponent(tile.product.id)}`;
	return tile.variant ? `${base}?variante=${encodeURIComponent(tile.variant.id)}` : base;
}

/** Identificador de variante que añade el botón del carrito de una tarjeta, o `undefined` si no aplica. */
export function tileAddTarget(tile: CatalogTile): { variantId: string | null } | null {
	const variants = activeVariants(tile.product);
	const individual = tile.variant !== null || variants.length <= 1;
	// Las presentaciones se eligen en el detalle.
	if (!individual || tile.product.presentations.length > 0) return null;
	return { variantId: tile.variant?.id ?? variants[0]?.id ?? null };
}
