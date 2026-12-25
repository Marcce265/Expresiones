import type { CatalogProduct } from '#lib/catalog/types.ts';
import type { ModuleKey } from './types.ts';

/** `_normalizeSearch`: minúsculas sin acentos. */
export function normalizeSearch(value: string): string {
	return value
		.trim()
		.toLowerCase()
		.replace(/[áàäâ]/g, 'a')
		.replace(/[éèëê]/g, 'e')
		.replace(/[íìïî]/g, 'i')
		.replace(/[óòöô]/g, 'o')
		.replace(/[úùüû]/g, 'u')
		.replace(/ñ/g, 'n');
}

/** Texto en el que busca el catálogo del administrador. */
export function productHaystack(product: CatalogProduct): string {
	const text = [product.name, product.sku ?? '', product.description, ...product.variants.map((variant) => variant.name), ...product.variants.map((variant) => variant.sku ?? '')]
		.join(' ');
	return normalizeSearch(text);
}

/** `_countModuleProducts`. */
export function countModuleProducts(count: number, module: ModuleKey): string {
	const term =
		module === 'materials'
			? count === 1 ? 'material' : 'materiales'
			: module === 'korean_paper'
				? count === 1 ? 'papel coreano' : 'papeles coreanos'
				: module === 'crowns'
					? count === 1 ? 'corona' : 'coronas'
					: count === 1 ? 'producto' : 'productos';
	return `${count} ${term}`;
}
