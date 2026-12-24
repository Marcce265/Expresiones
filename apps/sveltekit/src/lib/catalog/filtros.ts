import type { CatalogCategory, CatalogProduct } from './types';

/** Un botón del filtro del catálogo: una categoría de la dueña. */
export interface CatalogFilter {
	key: string;
	label: string;
	href: string;
	/** `null` = todo el catálogo. */
	category: string | null;
}

/** Grupo de un producto dentro de su categoría (`attributes.catalogGroup`); solo para sugerir parecidos en la ficha. */
export function groupOf(product: Pick<CatalogProduct, 'attributes'>): string {
	const raw = (product.attributes.catalogGroup ?? '').trim().toLowerCase();
	if (raw.includes('cinta')) return 'cintas';
	return raw === 'envolturas' || raw === 'herramientas' ? raw : 'accesorios';
}

export const allFilter: CatalogFilter = { key: 'todo', label: 'Todo', href: '/catalogo', category: null };

/** «Todo» y las categorías del panel, en su orden: pocas, para que entren sin deslizar. */
export function catalogFilters(categories: readonly CatalogCategory[]): CatalogFilter[] {
	return [
		allFilter,
		...categories.map(({ slug, name }) => ({ key: slug, label: name, href: `/catalogo?categoria=${encodeURIComponent(slug)}`, category: slug }))
	];
}

/** Filtro pedido en la dirección; lo que no existe (o está vacío) muestra todo. */
export function requestedFilter(filters: readonly CatalogFilter[], category: string | null): CatalogFilter {
	return filters.find((item) => item.category !== null && item.category === category) ?? allFilter;
}

export function matchesFilter(product: CatalogProduct, filter: CatalogFilter): boolean {
	return product.isActive && (filter.category === null || product.category === filter.category);
}
