import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import publicSeed from '../../../../../scripts/catalog_seed_publico.json';
import { projectCatalog } from './project';

const categories = publicSeed.categories.filter((category) => category.active);
const categoryIds = new Set(categories.map((category) => category.id));
const families = publicSeed.families.filter(
  (family) => family.active && categoryIds.has(family.category_id),
);
const familyIds = new Set(families.map((family) => family.id));
const variants = publicSeed.variants.filter(
  (variant) => variant.active && familyIds.has(variant.family_id),
);
const variantIds = new Set(variants.map((variant) => variant.id));
const variantTiers: readonly { variant_id: string }[] = publicSeed.variantTiers;

export const fallbackCatalog = projectCatalog({
  schemaVersion: 1,
  contentVersion: 0,
  categories,
  families,
  variants,
  familyPriceTiers: publicSeed.familyTiers.filter((tier) =>
    familyIds.has(tier.family_id),
  ),
  variantPriceTiers: variantTiers.filter((tier) =>
    variantIds.has(tier.variant_id),
  ),
  settings: { pickupLocation: {}, texts: {}, checkoutFields: [] },
  capacity: {},
});

export function fallbackAssetPaths() {
  const urls = new Set([
    ...fallbackCatalog.items.flatMap(({ thumbnail, detail }) => [
      thumbnail,
      detail,
    ]),
    ...(fallbackCatalog.products ?? []).flatMap((product) =>
      product.variants.flatMap(({ imageUrl, thumbnailUrl }) => [
        imageUrl,
        thumbnailUrl,
      ]),
    ),
    ...families
      .flatMap(({ cover_path, cover_thumb_path, cover_detail_path }) => [
        cover_path,
        cover_thumb_path,
        cover_detail_path,
      ])
      .map((path) =>
        path?.startsWith('assets/images/')
          ? '/' + path.replace(/\.jpg$/u, '.webp')
          : null,
      ),
  ]);
  return [...urls].flatMap((url) =>
    url?.startsWith('/assets/images/')
      ? [url.slice('/assets/images/'.length)]
      : [],
  );
}

export function readFallbackAsset(path: string) {
  return new Uint8Array(readFileSync(resolve('../../assets/images', path)));
}
