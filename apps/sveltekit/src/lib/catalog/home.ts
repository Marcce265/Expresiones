import { expandCatalogTiles } from '#lib/domain/search.ts';
import type { CatalogProduct, CatalogTile } from './types';

/** Familias visibles en la portada: activas, de Materiales o Papel Coreano. */
export function isHomeProduct(product: CatalogProduct): boolean {
	return product.isActive && (product.category === 'materials' || product.category === 'korean_paper');
}

/** Catálogo de la portada, con destacados primero y luego por orden. */
export function homeProducts(products: readonly CatalogProduct[]): CatalogProduct[] {
	return products
		.filter(isHomeProduct)
		.map((product, index) => ({ product, index }))
		.sort(
			(a, b) =>
				Number(b.product.isFeatured) - Number(a.product.isFeatured) ||
				a.product.sortOrder - b.product.sortOrder ||
				a.index - b.index,
		)
		.map(({ product }) => product);
}

/**
 * Hasta seis familias distintas por actividad pública; las que falten se completan
 * con el orden del catálogo (`AppStore.popularProducts` de Flutter).
 */
export function popularProducts(
	products: readonly CatalogProduct[],
	popularSlugs: readonly string[],
	limit = 6,
): CatalogProduct[] {
	const materials = products.filter(isHomeProduct);
	const bySlug = new Map(materials.map((product) => [product.id, product]));
	const selected: CatalogProduct[] = [];
	const seen = new Set<string>();
	for (const slug of popularSlugs) {
		const product = bySlug.get(slug);
		if (product && !seen.has(product.id)) {
			seen.add(product.id);
			selected.push(product);
		}
		if (selected.length === limit) break;
	}
	for (const product of materials) {
		if (selected.length === limit) break;
		if (!seen.has(product.id)) {
			seen.add(product.id);
			selected.push(product);
		}
	}
	return selected;
}

/** Tarjetas de «Más consultados»: la primera variante disponible de cada familia. */
export function featuredTiles(
	ranked: readonly CatalogProduct[],
	fallback: readonly CatalogProduct[],
	limit = 6,
): CatalogTile[] {
	const tiles: CatalogTile[] = [];
	const seen = new Set<string>();
	const add = (tile: CatalogTile): void => {
		const key = `${tile.product.id}::${tile.variant?.id ?? ''}`;
		if (!seen.has(key)) {
			seen.add(key);
			tiles.push(tile);
		}
	};

	for (const product of ranked) {
		const active = product.variants.filter((variant) => variant.isActive);
		const available = active.filter((variant) => variant.stockStatus !== 'out_of_stock');
		if (active.length > 0 && available.length === 0) continue;
		if (active.length === 0 && product.stockStatus === 'out_of_stock') continue;
		add({ product, variant: available[0] ?? null });
		if (tiles.length === limit) return tiles;
	}

	for (const tile of expandCatalogTiles(fallback) as CatalogTile[]) {
		const status = tile.variant?.stockStatus ?? tile.product.stockStatus;
		if (!tile.product.isActive || status === 'out_of_stock') continue;
		add(tile);
		if (tiles.length === limit) break;
	}
	return tiles;
}

/** Selección completa de la portada a partir del catálogo y la popularidad. */
export function homeFeatured(
	products: readonly CatalogProduct[],
	popularSlugs: readonly string[],
): CatalogTile[] {
	const fallback = homeProducts(products);
	const ranked = popularProducts(products, popularSlugs).filter(isHomeProduct);
	return featuredTiles(ranked.length === 0 ? fallback : ranked, fallback);
}
