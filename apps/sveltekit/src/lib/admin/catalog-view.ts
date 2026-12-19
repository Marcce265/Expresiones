import type { CatalogProduct } from '#lib/catalog/types.ts';
import { normalizeSearch } from './search.ts';

/** Estados del HTML aprobado, en su orden: 0 Destacado · 1 Disponible · 2 Agotado · 3 Oculto. */
export const stateLabels = ['Destacado', 'Disponible', 'Agotado', 'Oculto'] as const;

/**
 * Prioridad del prototipo: Oculto si no es visible, Agotado si es visible pero no disponible,
 * Destacado si está disponible y destacado, y Disponible en los demás casos.
 */
export function statusFor(product: Pick<CatalogProduct, 'isActive' | 'stockStatus' | 'isFeatured'>): 0 | 1 | 2 | 3 {
	if (!product.isActive) return 3;
	if (product.stockStatus === 'out_of_stock') return 2;
	return product.isFeatured ? 0 : 1;
}

/** Búsqueda del HTML: nombre, color, código y nombre/código de cada variante, sin tildes ni mayúsculas. */
export function catalogHaystack(product: Pick<CatalogProduct, 'name' | 'sku' | 'attributes' | 'variants'>): string {
	const color = typeof product.attributes.color === 'string' ? product.attributes.color : '';
	return normalizeSearch(
		[product.name, color, product.sku ?? '', ...product.variants.flatMap((variant) => [variant.name, variant.sku ?? ''])].join(' ')
	);
}

/** Recuento de la categoría con singular y plural (`['material','papel','corona']`). */
export function countLabel(count: number, module: string): string {
	const words: Record<string, [string, string]> = {
		materials: ['material', 'materiales'],
		korean_paper: ['papel', 'papeles'],
		crowns: ['corona', 'coronas']
	};
	const [one, many] = words[module] ?? ['producto', 'productos'];
	return `${count} ${count === 1 ? one : many}`;
}

/** Tamaño del precio según su largo (`long` > 5 caracteres, `verylong` > 7), como el HTML. */
export function priceSize(cost: string): '' | 'long' | 'verylong' {
	return cost.length > 7 ? 'verylong' : cost.length > 5 ? 'long' : '';
}
