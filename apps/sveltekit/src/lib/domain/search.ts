import { sanitizeText } from './validation';

/** Nombres de respaldo de las categorías conocidas; el nombre visible sale de la base. */
export const knownCategoryLabels: Readonly<Record<string, string>> = {
  materials: 'Materiales',
  korean_paper: 'Papel Coreano',
  crowns: 'Coronas',
  bouquets: 'Ramos',
  personalized_gifts: 'Regalos personalizados',
};

/** Slug de la categoría (la dueña puede crear nuevas desde el panel). */
export type SearchCategory = string;

export interface SearchVariant {
  readonly id: string;
  readonly name: string;
  readonly sku?: string | null;
  readonly attributes: Readonly<Record<string, string>>;
  readonly isActive: boolean;
}

export interface SearchProduct {
  readonly id: string;
  readonly name: string;
  readonly category: SearchCategory;
  /** Nombre visible de la categoría (de la base); si falta se usa el de respaldo. */
  readonly categoryName?: string;
  readonly description: string;
  readonly sku?: string | null;
  readonly tags: readonly string[];
  readonly attributes: Readonly<Record<string, string>>;
  readonly isActive: boolean;
  readonly sortOrder: number;
  readonly variants: readonly SearchVariant[];
}

export interface CatalogTile<P extends SearchProduct = SearchProduct> {
  readonly product: P;
  readonly variant: P['variants'][number] | null;
}

export const catalogSearchDefaults = {
  maxQueryLength: 80,
  pageSize: 24,
  inputFilterDebounceMs: 450,
} as const;

const stopwords = new Set([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'para',
  'por',
  'con',
  'en',
  'y',
  'o',
  'a',
]);
const genderExceptions = [
  'cinta',
  'corona',
  'rosa',
  'perla',
  'brocheta',
  'mariposa',
  'silicona',
  'pistola',
  'abejita',
  'margarita',
];

// The legacy catalog uses this explicit fold for Spanish and SKU matching.
const foldedLetters = {
  á: 'a',
  à: 'a',
  ä: 'a',
  â: 'a',
  é: 'e',
  è: 'e',
  ë: 'e',
  ê: 'e',
  í: 'i',
  ì: 'i',
  ï: 'i',
  î: 'i',
  ó: 'o',
  ò: 'o',
  ö: 'o',
  ô: 'o',
  ú: 'u',
  ù: 'u',
  ü: 'u',
  û: 'u',
  ñ: 'n',
} as const;

export function normalizeSearchText(input: string): string {
  return sanitizeText(input, { maxLength: 240, neutralizeFormula: false })
    .toLowerCase()
    .replace(
      /[áàäâéèëêíìïîóòöôúùüûñ]/g,
      (letter) => foldedLetters[letter as keyof typeof foldedLetters],
    )
    .replace(/[^0-9a-z]+/g, ' ')
    .trim();
}

export function stemSearchToken(token: string): string {
  let word = token.trim();
  if (word.length <= 2) return word;

  if (word.endsWith('ces') && word.length >= 5) return `${word.slice(0, -3)}z`;

  if (word.endsWith('es') && word.length >= 5) {
    const base = word.slice(0, -2);
    word = /[lrndzj]$/.test(base) ? base : word.slice(0, -1);
  } else if (
    word.length >= 4 &&
    /[^s]s$/.test(word) &&
    word !== 'limpiapipas'
  ) {
    word = word.slice(0, -1);
  }

  if (
    word.length >= 4 &&
    /[oa]$/.test(word) &&
    !genderExceptions.some((suffix) => word.endsWith(suffix))
  ) {
    return word.slice(0, -1);
  }
  return word;
}

function tokenizeNormalizedQuery(normalized: string): string[] {
  if (normalized === '') return [];
  const rawTokens = normalized.split(' ');
  if (rawTokens.length === 1) return rawTokens.map(stemSearchToken);
  const filtered = rawTokens.filter((token) => !stopwords.has(token));
  return (filtered.length === 0 ? rawTokens : filtered).map(stemSearchToken);
}

export function tokenizeSearchQuery(rawQuery: string): string[] {
  return tokenizeNormalizedQuery(normalizeSearchText(rawQuery));
}

export function familyDisplayName(
  product: Pick<SearchProduct, 'id' | 'name' | 'category'>,
): string {
  switch (product.id) {
    case 'limpiapipas-premium-8mm':
      return 'Limpiapipas';
    case 'cinta-satinada-100m':
      return 'Cinta satinada';
    case 'papel-coreano-impermeable':
    case 'papel-coreano':
      return 'Papel Coreano';
    default:
      return product.category === 'korean_paper'
        ? 'Papel Coreano'
        : product.name;
  }
}

export function variantDisplayName(
  variant: Pick<SearchVariant, 'name' | 'attributes'>,
): string {
  if (!Object.hasOwn(variant.attributes, 'paletteNumber')) return variant.name;
  const separator = variant.name.indexOf('·');
  if (separator < 0 || separator === variant.name.length - 1)
    return variant.name;
  return variant.name.slice(separator + 1).trim();
}

function productHaystack(product: SearchProduct): string {
  return normalizeSearchText(
    [
      product.name,
      familyDisplayName(product),
      product.description,
      product.sku ?? '',
      product.categoryName ?? knownCategoryLabels[product.category] ?? '',
      ...product.tags,
      ...Object.values(product.attributes),
    ].join(' '),
  );
}

/** Datos internos de la foto: su nombre de archivo suele repetir el de la familia. */
const imageAttributes = new Set(['sourceImage', 'imageSource']);

function variantHaystack(variant: SearchVariant, withImages = true): string {
  return normalizeSearchText(
    [
      variant.name,
      variantDisplayName(variant),
      variant.sku ?? '',
      ...Object.entries(variant.attributes)
        .filter(([key]) => withImages || !imageAttributes.has(key))
        .map(([, value]) => value),
    ].join(' '),
  );
}

function matchesAllTokens(
  normalizedText: string,
  tokens: readonly string[],
): boolean {
  const words = normalizedText.split(' ');
  return tokens.every(
    (token) =>
      normalizedText.includes(token) ||
      words.some(
        (word) =>
          word.startsWith(token) || stemSearchToken(word).startsWith(token),
      ),
  );
}

function scoreMatch(
  name: string,
  sku: string,
  fullQuery: string,
  tokens: readonly string[],
  isFamilyCard: boolean,
): number {
  let score = isFamilyCard ? 40 : 20;
  if (sku !== '' && sku === fullQuery) score += 200;
  if (name === fullQuery) score += 160;
  if (name.startsWith(fullQuery)) score += 90;
  for (const token of tokens) {
    if (name.includes(token)) score += 30;
    if (sku.includes(token)) score += 25;
  }
  return score;
}

export function expandCatalogTiles<P extends SearchProduct>(
  products: Iterable<P>,
): CatalogTile<P>[] {
  const tiles: CatalogTile<P>[] = [];
  for (const product of products) {
    const variants = product.variants.filter((variant) => variant.isActive);
    if (variants.length === 0) tiles.push({ product, variant: null });
    for (const variant of variants) tiles.push({ product, variant });
  }
  return tiles;
}

/**
 * Return the best matching families and variants. Expand family matches on the
 * home page and keep them grouped at the root of the catalog.
 */
export function searchProducts<P extends SearchProduct>(
  products: Iterable<P>,
  rawQuery: string,
  {
    expandFamilyMatches = false,
  }: { readonly expandFamilyMatches?: boolean } = {},
): CatalogTile<P>[] {
  const fullQuery = normalizeSearchText(rawQuery);
  const tokens = tokenizeNormalizedQuery(fullQuery);
  if (tokens.length === 0) return [];

  const scored: { tile: CatalogTile<P>; score: number }[] = [];

  for (const product of products) {
    if (!product.isActive) continue;

    const variants = product.variants.filter((variant) => variant.isActive);
    const productText = productHaystack(product);
    const productMatchesAll = matchesAllTokens(productText, tokens);
    const matchingVariants: typeof scored = [];
    let hasVariantSpecificToken = false;

    for (const variant of variants) {
      const variantText = variantHaystack(variant);
      if (!matchesAllTokens(`${productText} ${variantText}`, tokens)) continue;

      // Que el archivo de la foto se llame como la familia no significa que se busque esa variante.
      const ownText = variantHaystack(variant, false);
      const variantWords = ownText.split(' ');
      hasVariantSpecificToken ||= tokens.some(
        (token) =>
          ownText.includes(token) ||
          variantWords.some((word) => stemSearchToken(word).startsWith(token)),
      );
      matchingVariants.push({
        tile: { product, variant },
        score: scoreMatch(
          normalizeSearchText(`${product.name} ${variant.name}`),
          normalizeSearchText(variant.sku ?? ''),
          fullQuery,
          tokens,
          false,
        ),
      });
    }

    const groupFamily = !expandFamilyMatches && !hasVariantSpecificToken;
    if (productMatchesAll && (variants.length === 0 || groupFamily)) {
      scored.push({
        tile: { product, variant: null },
        score:
          scoreMatch(
            normalizeSearchText(product.name),
            normalizeSearchText(product.sku ?? ''),
            fullQuery,
            tokens,
            true,
          ) + (variants.length === 0 ? 0 : 25),
      });
    } else {
      for (const entry of matchingVariants) scored.push(entry);
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score || a.tile.product.sortOrder - b.tile.product.sortOrder,
  );
  return scored.map(({ tile }) => tile);
}

export function filterFamilyTiles<P extends SearchProduct>(
  tiles: Iterable<CatalogTile<P>>,
  rawQuery: string,
): CatalogTile<P>[] {
  const tokens = tokenizeSearchQuery(rawQuery);
  return Array.from(tiles).filter(
    ({ product, variant }) =>
      tokens.length === 0 ||
      matchesAllTokens(
        `${productHaystack(product)} ${variant === null ? '' : variantHaystack(variant)}`,
        tokens,
      ),
  );
}
