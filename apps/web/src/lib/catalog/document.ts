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
}

export const maximumCatalogBytes = 256 * 1024;
export const catalogLifetime = 50_000;
export const catalogFreshnessHeader = 'X-Catalog-Fresh-For-Ms';
const safeImage =
  /^\/(?:media\/catalog|assets\/images)\/(?:[a-zA-Z0-9_%.-]+\/)*[a-zA-Z0-9_%.-]+\.(?:webp|png|jpe?g)$/iu;
const slug = /^[a-z\d]+(?:-[a-z\d]+)*$/u;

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
    /^(?:materials|korean_paper|crowns|bouquets|personalized_gifts)$/u.test(
      category,
    ) &&
    typeof terms === 'string' &&
    image(thumbnail) &&
    image(detail)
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
  return { version: value['version'], items };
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
