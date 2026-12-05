export interface CatalogCard {
  id: string;
  label: string;
  caption: string;
  unit: string;
  priceCents: number;
  category: string;
  terms: string;
  thumbnail: string | null;
  detail: string | null;
}

export interface CatalogDocument {
  version: number;
  items: CatalogCard[];
  products?: CatalogProduct[];
  home?: HomeContent;
}

export interface HomeContent {
  [key: string]: string | undefined;
  title?: string;
  subtitle?: string;
  hero?: string;
  searchHint?: string;
  featuredTitle?: string;
  catalogHint?: string;
}

export const maximumCatalogBytes = 256 * 1024;
export const catalogLifetime = 50_000;
export const catalogFreshnessHeader = 'X-Catalog-Fresh-For-Ms';
const safeImage =
  /^\/(?:media\/catalog|assets\/images)\/(?:[a-zA-Z0-9_%.-]+\/)*[a-zA-Z0-9_%.-]+\.(?:webp|png|jpe?g)$/iu;
const slug = /^[a-z\d]+(?:-[a-z\d]+)*$/u;
const categories =
  /^(?:materials|korean_paper|crowns|bouquets|personalized_gifts)$/u;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function image(value: unknown): value is string | null {
  if (value === null) return true;
  if (typeof value !== 'string' || !safeImage.test(value)) return false;
  return (
    !value.split('/').some((part) => ['.', '..'].includes(part)) &&
    !/%(?:2e|2f|5c|00|25)/iu.test(value)
  );
}

function isCard(value: unknown): value is CatalogCard {
  if (!record(value)) return false;
  const {
    id,
    label,
    caption,
    unit,
    priceCents,
    category,
    terms,
    thumbnail,
    detail,
  } = value;
  return (
    typeof id === 'string' &&
    slug.test(id) &&
    typeof label === 'string' &&
    label.length > 0 &&
    typeof caption === 'string' &&
    typeof unit === 'string' &&
    typeof priceCents === 'number' &&
    Number.isSafeInteger(priceCents) &&
    priceCents >= 0 &&
    priceCents <= 100_000_000_000 &&
    typeof category === 'string' &&
    categories.test(category) &&
    typeof terms === 'string' &&
    image(thumbnail) &&
    image(detail)
  );
}

function strings(value: unknown) {
  return (
    record(value) &&
    Object.values(value).every((entry) => typeof entry === 'string')
  );
}

function whole(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function pricing(value: unknown) {
  return (
    Array.isArray(value) &&
    value.every(
      (tier) =>
        record(tier) &&
        whole(tier['minQuantity']) &&
        whole(tier['unitPriceCents']) &&
        (tier['label'] == null || typeof tier['label'] === 'string'),
    )
  );
}

function productImages(value: Record<string, unknown>) {
  return image(value['imageUrl']) && image(value['thumbnailUrl']);
}

function item(value: unknown): value is Record<string, unknown> {
  return (
    record(value) &&
    typeof value['id'] === 'string' &&
    slug.test(value['id']) &&
    typeof value['name'] === 'string' &&
    value['isActive'] === true &&
    (value['sku'] == null || typeof value['sku'] === 'string') &&
    (value['stock'] == null || whole(value['stock'])) &&
    strings(value['attributes']) &&
    pricing(value['priceTiers']) &&
    productImages(value)
  );
}

export function isPublicProduct(value: unknown): value is CatalogProduct {
  return (
    item(value) &&
    typeof value['description'] === 'string' &&
    typeof value['unitLabel'] === 'string' &&
    typeof value['category'] === 'string' &&
    categories.test(value['category']) &&
    whole(value['basePriceCents']) &&
    whole(value['sortOrder']) &&
    Array.isArray(value['tags']) &&
    value['tags'].every((tag) => typeof tag === 'string') &&
    Array.isArray(value['variants']) &&
    value['variants'].every(
      (variant) =>
        item(variant) &&
        (variant['priceOverrideCents'] == null ||
          whole(variant['priceOverrideCents'])),
    )
  );
}

function homeContent(value: unknown): value is HomeContent {
  return (
    strings(value) &&
    record(value) &&
    (value['hero'] === undefined || image(value['hero']))
  );
}

export function readCatalog(value: unknown): CatalogDocument {
  if (
    !record(value) ||
    typeof value['version'] !== 'number' ||
    !Number.isSafeInteger(value['version']) ||
    value['version'] < 0 ||
    !Array.isArray(value['items']) ||
    !value['items'].every(isCard)
  ) {
    throw new TypeError('Catálogo inválido.');
  }
  const items: CatalogCard[] = value['items'];
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new TypeError('Catálogo duplicado.');
  const products = value['products'];
  const home = value['home'];
  if (
    products !== undefined &&
    (!Array.isArray(products) || !products.every(isPublicProduct))
  )
    throw new TypeError('Ficha del catálogo inválida.');
  if (home !== undefined && !homeContent(home))
    throw new TypeError('Contenido de portada inválido.');
  return {
    version: value['version'],
    items,
    ...(products === undefined ? {} : { products }),
    ...(home === undefined ? {} : { home }),
  };
}

export async function readBoundedJson(
  response: Response,
  maxBytes = maximumCatalogBytes,
): Promise<unknown> {
  if (
    !/^application\/json(?:\s*;|$)/iu.test(
      response.headers.get('content-type') ?? '',
    ) ||
    Number(response.headers.get('content-length')) > maxBytes ||
    !response.body
  ) {
    throw new TypeError('Respuesta de catálogo inválida.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new RangeError('El catálogo excede el presupuesto.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
}
import type { CatalogProduct } from '../domain/catalog';
