import type { CatalogProduct } from '#lib/catalog/types.ts';
import { normalizeSearch } from './search.ts';

/** Estados de un producto: 1 Disponible · 2 Agotado · 3 Oculto. */
export const stateLabels = { 1: 'Disponible', 2: 'Agotado', 3: 'Oculto' } as const;

/** Oculto si no es visible, Agotado si es visible pero no se puede pedir, y Disponible en los demás casos. */
export function statusFor(product: Pick<CatalogProduct, 'isActive' | 'stockStatus'>): 1 | 2 | 3 {
	if (!product.isActive) return 3;
	return product.stockStatus === 'out_of_stock' ? 2 : 1;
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
