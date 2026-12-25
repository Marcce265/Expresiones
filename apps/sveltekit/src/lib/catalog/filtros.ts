import type { CatalogCategory, CatalogProduct } from './types';

/** Un botón del filtro del catálogo: una categoría de la dueña. */
export interface CatalogFilter {
	key: string;
	label: string;
	href: string;
	category: string;
}

/** Grupo de un producto dentro de su categoría (`attributes.catalogGroup`); solo para sugerir parecidos en la ficha. */
export function groupOf(product: Pick<CatalogProduct, 'attributes'>): string {
	const raw = (product.attributes.catalogGroup ?? '').trim().toLowerCase();
	if (raw.includes('cinta')) return 'cintas';
	return raw === 'envolturas' || raw === 'herramientas' ? raw : 'accesorios';
}

/** Las categorías del panel, en su orden: cada una aparece sola cuando la dueña la crea y le pone su primer producto. */
export function catalogFilters(categories: readonly CatalogCategory[]): CatalogFilter[] {
	return categories.map(({ slug, name }) => ({ key: slug, label: name, href: `/catalogo?categoria=${encodeURIComponent(slug)}`, category: slug }));
}

/** Filtro pedido en la dirección; sin pedido, o si no existe o está vacío, la primera categoría. */
export function requestedFilter(filters: readonly CatalogFilter[], category: string | null): CatalogFilter | null {
	return filters.find((item) => item.category === category) ?? filters[0] ?? null;
}

/** Sin ninguna categoría visible (`null`) se muestra todo, para no dejar la tienda vacía. */
export function matchesFilter(product: CatalogProduct, filter: CatalogFilter | null): boolean {
	return product.isActive && (filter === null || product.category === filter.category);
}
