import { parseStorefrontSnapshot } from '../domain/catalog';
import { unitPriceFor } from '../domain/pricing';
import { normalizeSearchText, variantDisplayName } from '../domain/search';
import { readCatalog, type CatalogDocument } from './document';

const mediaOrigin = 'https://imagenes.example.invalid';

export function projectCatalog(
  input: unknown,
  supabaseOrigin?: string,
): CatalogDocument {
  const parsed = parseStorefrontSnapshot(input, {
    mediaOrigin,
    ...(supabaseOrigin ? { supabaseOrigin } : {}),
  });
  const publicImage = (url: string | null) => {
    if (!url) return null;
    return url.startsWith(mediaOrigin + '/')
      ? '/media' + url.slice(mediaOrigin.length)
      : url;
  };
  return readCatalog({
    version: parsed.version,
    items: parsed.products.map((product) => {
      const variant = product.variants[0];
      return {
        id: product.id,
        label: variant ? variantDisplayName(variant) : product.name,
        caption: product.name,
        unit: product.unitLabel,
        priceCents: unitPriceFor(product, 1, variant?.id ?? null),
        category: product.category,
        terms: normalizeSearchText(
          [
            product.description,
            product.sku,
            ...product.tags,
            ...Object.values(product.attributes),
            ...product.variants.flatMap((option) => [
              option.name,
              option.sku,
              ...Object.values(option.attributes),
            ]),
          ].join(' '),
        ),
        thumbnail: publicImage(variant?.thumbnailUrl ?? product.thumbnailUrl),
        detail: publicImage(variant?.imageUrl ?? product.imageUrl),
      };
    }),
  });
}
