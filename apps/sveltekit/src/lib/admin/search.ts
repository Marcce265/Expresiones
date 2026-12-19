import type { CatalogProduct } from '#lib/catalog/types.ts';
import type { IconName } from '#lib/icons/paths.ts';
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

export type BadgeTone = 'muted' | 'error' | 'warn' | 'neutral' | 'rose';

/** Chips de estado de la tarjeta (máximo 2, por prioridad). «A consultar» solo si el precio está marcado como por revisar. */
export function productBadges(item: CatalogProduct): { label: string; tone: BadgeTone; icon: IconName }[] {
	const list: { label: string; tone: BadgeTone; icon: IconName }[] = [];
	if (!item.isActive) list.push({ label: 'Oculto', tone: 'muted', icon: 'visibility_off_outlined' });
	if (item.stockStatus === 'out_of_stock') list.push({ label: 'Agotado', tone: 'error', icon: 'block_rounded' });
	if (item.stockStatus === 'low_stock') list.push({ label: 'Pocas unidades', tone: 'warn', icon: 'error_outline_rounded' });
	if (item.priceIsReference) list.push({ label: 'A consultar', tone: 'neutral', icon: 'help_outline_rounded' });
	if (item.isFeatured) list.push({ label: 'Destacado', tone: 'rose', icon: 'favorite_rounded' });
	return list.slice(0, 2);
}
