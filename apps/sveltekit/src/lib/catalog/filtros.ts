import type { CatalogCategory, CatalogProduct } from './types';

/** Un botón del filtro del catálogo: una categoría entera o uno de sus grupos. */
export interface CatalogFilter {
	key: string;
	label: string;
	href: string;
	/** `null` = todo el catálogo. */
	category: string | null;
	group: string | null;
}

const ordenDeGrupos = ['cintas', 'accesorios', 'envolturas', 'herramientas'];

/** Grupo de un producto dentro de su categoría (`attributes.catalogGroup`); lo suelto va a Accesorios. */
export function groupOf(product: Pick<CatalogProduct, 'attributes'>): string {
	const raw = (product.attributes.catalogGroup ?? '').trim().toLowerCase();
	if (raw.includes('cinta')) return 'cintas';
	return raw === 'envolturas' || raw === 'herramientas' ? raw : 'accesorios';
}

export const allFilter: CatalogFilter = { key: 'todo', label: 'Todo', href: '/catalogo', category: null, group: null };

/** Categorías que se muestran divididas en grupos (tienen productos de dos o más). */
function groupsOf(products: readonly CatalogProduct[], category: string): string[] {
	const found = new Set(products.filter((item) => item.isActive && item.category === category).map(groupOf));
	return found.size < 2 ? [] : ordenDeGrupos.filter((group) => found.has(group));
}

/** Filtros en el orden de la dueña: «Todo», los grupos de las categorías grandes y las demás categorías. */
export function catalogFilters(categories: readonly CatalogCategory[], products: readonly CatalogProduct[]): CatalogFilter[] {
	const filters: CatalogFilter[] = [allFilter];
	for (const category of categories) {
		const base = `/catalogo?categoria=${encodeURIComponent(category.slug)}`;
		// Solo los materiales traen grupos con sentido; el resto se muestra entero.
		const groups = category.slug === 'materials' ? groupsOf(products, category.slug) : [];
		if (groups.length === 0) {
			filters.push({ key: category.slug, label: category.name, href: base, category: category.slug, group: null });
			continue;
		}
		for (const group of groups) {
			filters.push({
				key: `${category.slug}:${group}`,
				label: group.replace(/^./, (letter) => letter.toUpperCase()),
				href: `${base}&grupo=${group}`,
				category: category.slug,
				group
			});
		}
	}
	return filters;
}

/** Filtro pedido en la dirección; lo que no existe (o está vacío) muestra todo. */
export function requestedFilter(filters: readonly CatalogFilter[], category: string | null, group: string | null): CatalogFilter {
	return (
		filters.find((item) => item.category !== null && item.category === category && item.group === group) ??
		filters.find((item) => item.category !== null && item.category === category && item.group === null) ??
		allFilter
	);
}

export function matchesFilter(product: CatalogProduct, filter: CatalogFilter): boolean {
	if (!product.isActive) return false;
	if (filter.category === null) return true;
	return product.category === filter.category && (filter.group === null || groupOf(product) === filter.group);
}
