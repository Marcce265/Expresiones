import type { IconName } from '#lib/icons/paths.ts';
import type { CatalogCategory, CatalogProduct, StorefrontCatalog } from './types';

/** Secciones que se muestran mientras el catálogo aún no carga (las dos de siempre). */
export const defaultCategories: readonly CatalogCategory[] = [
	{ slug: 'materials', name: 'Materiales', sortOrder: 10 },
	{ slug: 'korean_paper', name: 'Papel Coreano', sortOrder: 12 },
];

/** Categorías activas con al menos una familia pública, en el orden de la dueña. */
export function visibleCategories(
	catalog: Pick<StorefrontCatalog, 'categories' | 'products'> | null,
): readonly CatalogCategory[] {
	if (catalog === null) return defaultCategories;
	const withProducts = new Set<string>();
	for (const product of catalog.products as readonly CatalogProduct[]) {
		if (product.isActive) withProducts.add(product.category);
	}
	return catalog.categories.filter((category) => withProducts.has(category.slug));
}

/** Categoría que se muestra: la pedida si existe entre las visibles; si no, la primera. */
export function resolveRequestedCategory(
	requested: string | null,
	categories: readonly CatalogCategory[],
	catalogLoaded = true,
): string {
	if (requested !== null && (!catalogLoaded || categories.some((category) => category.slug === requested))) {
		return requested;
	}
	return categories[0]?.slug ?? 'materials';
}

export interface CategoryIcons {
	outline: IconName;
	filled: IconName;
}

/** Icono de la categoría: los de siempre para Materiales y Papel Coreano; uno genérico para las nuevas. */
export function categoryIcons(slug: string): CategoryIcons {
	if (slug === 'materials') return { outline: 'auto_awesome_outlined', filled: 'auto_awesome_rounded' };
	if (slug === 'korean_paper') return { outline: 'layers_outlined', filled: 'layers_rounded' };
	return { outline: 'grid_view_outlined', filled: 'grid_view_rounded' };
}
