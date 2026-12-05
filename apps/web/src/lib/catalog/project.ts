import { parseStorefrontSnapshot } from '../domain/catalog';
import { catalogImageResolver } from '../domain/image-path';
import { unitPriceFor } from '../domain/pricing';
import { normalizeSearchText, variantDisplayName } from '../domain/search';
import { readCatalog, type CatalogDocument } from './document';

const mediaOrigin = 'https://imagenes.example.invalid';

export function projectCatalog(
  input: unknown,
  supabaseOrigin?: string,
): CatalogDocument {
  const origins = {
    mediaOrigin,
    ...(supabaseOrigin ? { supabaseOrigin } : {}),
  };
  const parsed = parseStorefrontSnapshot(input, origins);
  const publicImage = (url: string | null) => {
    if (!url) return null;
    return url.startsWith(mediaOrigin + '/')
      ? '/media' + url.slice(mediaOrigin.length)
      : url;
  };
  const products = parsed.products.map((product) => ({
    ...product,
    thumbnailUrl: publicImage(product.thumbnailUrl),
    imageUrl: publicImage(product.imageUrl),
    variants: product.variants.map((variant) => ({
      ...variant,
      thumbnailUrl: publicImage(variant.thumbnailUrl),
      imageUrl: publicImage(variant.imageUrl),
    })),
  }));
  const {
    'home.heroImage': heroPath,
    'home.title': title,
    'home.subtitle': subtitle,
    'home.searchHint': searchHint,
    'home.featuredTitle': featuredTitle,
    'catalog.searchHint': catalogHint,
    ...copy
  } = parsed.settings.texts;
  const hero = publicImage(catalogImageResolver(origins)(heroPath ?? null));
  const content = {
    ...copy,
    title,
    subtitle,
    searchHint,
    featuredTitle,
    catalogHint,
    hero,
    phone: parsed.settings.whatsappNumber,
  };
  return readCatalog({
    version: parsed.version,
    products,
    home: Object.fromEntries(
      Object.entries(content).filter(([, value]) => value?.trim()),
    ),
    items: products.map((product) => {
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
        thumbnail: variant?.thumbnailUrl ?? product.thumbnailUrl,
        detail: variant?.imageUrl ?? product.imageUrl,
      };
    }),
  });
}
