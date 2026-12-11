import type { CatalogProduct } from '../domain/catalog';
import { unitPriceFor } from '../domain/pricing';
import {
  expandCatalogTiles,
  familyDisplayName,
  searchProducts,
  variantDisplayName,
  type CatalogTile,
} from '../domain/search';
import type { CatalogCard } from './document';

export type Tile = CatalogTile<CatalogProduct>;

export function catalogTileCaption({ product, variant }: Tile) {
  if (variant) return product.name;
  if (product.category === 'korean_paper') return 'Papel Coreano';
  return product.attributes['catalogGroup'] || 'Materiales';
}

export function tileCard({ product, variant }: Tile): CatalogCard {
  return {
    id: product.id,
    label: variant ? variantDisplayName(variant) : familyDisplayName(product),
    caption: product.name,
    unit: product.unitLabel,
    priceCents: unitPriceFor(product, 1, variant?.id ?? null),
    category: product.category,
    terms: '',
    thumbnail: variant?.thumbnailUrl ?? product.thumbnailUrl,
    detail:
      variant?.imageUrl ??
      variant?.thumbnailUrl ??
      product.imageUrl ??
      product.thumbnailUrl,
  };
}

export function availableTiles(
  products: readonly CatalogProduct[],
  query: string,
  category?: string,
  expandFamilyMatches = false,
): Tile[] {
  const permitted = products.filter(
    (product) =>
      product.isActive && (!category || product.category === category),
  );
  return query.trim()
    ? searchProducts(permitted, query, { expandFamilyMatches })
    : permitted.map((product) => ({ product, variant: null }));
}

export function homeProducts(products: readonly CatalogProduct[]) {
  return products.filter(
    ({ category }) => category === 'materials' || category === 'korean_paper',
  );
}

export function featuredTiles(products: readonly CatalogProduct[]): Tile[] {
  const ranked = homeProducts(products)
    .filter((product) => product.isActive)
    .sort(
      (a, b) =>
        Number(b.isFeatured) - Number(a.isFeatured) ||
        a.sortOrder - b.sortOrder,
    );
  const perFamily = ranked.flatMap((product): Tile[] => {
    if (product.variants.length === 0)
      return product.stockStatus === 'out_of_stock'
        ? []
        : [{ product, variant: null }];
    const variant = product.variants.find(
      (item) => item.isActive && item.stockStatus !== 'out_of_stock',
    );
    return variant ? [{ product, variant }] : [];
  });
  const candidates = [
    ...perFamily,
    ...expandCatalogTiles(ranked).filter(
      ({ product, variant }) =>
        (variant?.stockStatus ?? product.stockStatus) !== 'out_of_stock',
    ),
  ];
  const keys = new Set<string>();
  return candidates
    .filter(({ product, variant }) => {
      const key = `${product.id}:${variant?.id ?? ''}`;
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    })
    .slice(0, 6);
}

export function tileHref({ product, variant }: Tile) {
  return (
    `/producto/${product.id}/` +
    (variant ? `?opcion=${encodeURIComponent(variant.id)}` : '')
  );
}
