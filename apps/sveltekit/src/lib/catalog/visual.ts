import { knownCategoryLabels } from '#lib/domain/search.ts';
import type { CatalogProduct, CatalogVariant } from './types';

export type ImageFit = 'cover' | 'contain';

const heroAssets: Record<string, string> = {
	'limpiapipas-premium-8mm': '/images/family_heroes/limpiapipas.webp',
	'cinta-satinada-100m': '/images/family_heroes/cinta_satinada_todos_colores.webp',
	'papel-coreano-impermeable': '/images/family_heroes/papel_coreano.webp',
	'papel-coreano': '/images/family_heroes/papel_coreano.webp',
};

/** Portada editorial local que solo respalda productos sin foto publicada. */
export function familyHeroAsset(product: Pick<CatalogProduct, 'id' | 'category'>): string | null {
	return (
		heroAssets[product.id] ??
		(product.category === 'korean_paper' ? '/images/family_heroes/papel_coreano.webp' : null)
	);
}

/** Imagen de la tarjeta de una familia (portada del administrador manda). */
export function familyCoverImage(product: CatalogProduct): string | null {
	const cover = product.thumbUrl ?? product.detailUrl ?? familyHeroAsset(product);
	if (cover) return cover;
	for (const variant of product.variants) {
		const preview = variant.thumbUrl ?? variant.detailUrl;
		if (variant.isActive && preview) return preview;
	}
	return null;
}

/** Miniatura de una variante (o de su familia si no tiene variante). */
export function tileImage(product: CatalogProduct, variant: CatalogVariant | null): string | null {
	return (variant?.thumbUrl ?? variant?.detailUrl ?? null) || familyCoverImage(product);
}

export function productImageFit(product: CatalogProduct, variant: CatalogVariant | null): ImageFit {
	if (product.category === 'korean_paper') return 'cover';
	if (product.id === 'limpiapipas-premium-8mm' && variant) return 'cover';
	if (product.id === 'brochetas') return 'contain';
	if (product.id === 'floratape' && variant?.id === 'catalogo-134') return 'contain';
	const index = Number.parseInt(variant?.attributes.catalogIndex ?? '', 10);
	if (product.id === 'frases-en-vinil' && Number.isFinite(index) && index >= 157 && index <= 170) {
		return 'contain';
	}
	return 'cover';
}

/** Fracción inferior de la foto que se recorta (solo cinta satinada). */
export function productImageCropBottom(
	product: CatalogProduct,
	variant: CatalogVariant | null,
): number {
	if (product.id !== 'cinta-satinada-100m') return 0;
	const crop = Number.parseFloat(variant?.attributes.cropBottom ?? '');
	return Number.isFinite(crop) && crop > 0 && crop < 1 ? crop : 0;
}

/** Nombres de respaldo de las categorías conocidas (el nombre visible sale de la base). */
export const categoryLabels: Record<string, string> = { ...knownCategoryLabels };

/** Nombre visible de la categoría de una familia. */
export function categoryNameOf(product: Pick<CatalogProduct, 'category' | 'categoryName'>): string {
	return product.categoryName ?? categoryLabels[product.category] ?? product.category;
}

/** `S/ 5.00`: importe en céntimos con dos decimales, como `unitAmount` de Flutter. */
export function formatSoles(cents: number): string {
	return `S/ ${(cents / 100).toFixed(2)}`;
}

/** Precio de una pieza: con tres decimales si a dos perdería el detalle («S/ 0.027»). */
export function formatEach(cents: number): string {
	return `S/ ${(cents / 100).toFixed(cents < 10 && Math.abs(cents - Math.round(cents)) > 0.04 ? 3 : 2)}`;
}
