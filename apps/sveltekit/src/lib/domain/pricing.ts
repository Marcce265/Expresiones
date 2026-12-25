import { defaultShalomCost, shalomCostCents, type ShalomCost } from './shipping.ts';

export type StockStatus =
  | 'in_stock'
  | 'low_stock'
  | 'out_of_stock'
  | 'made_to_order'
  | 'check_availability';

export interface PriceTier {
  minQuantity: number;
  unitPriceCents: number;
  label?: string | null;
}

export interface PricingVariant {
  id: string;
  name: string;
  sku?: string | null;
  priceOverrideCents?: number | null;
  /** Unidad propia de la variante (mayúsculas); `null` o ausente = la del producto. */
  unitLabel?: string | null;
  productionPoints?: number | null;
  isActive?: boolean;
  stock?: number | null;
  stockStatus?: StockStatus;
  priceTiers: readonly PriceTier[];
}

/**
 * Presentación comercial (paquete completo). El precio es el del paquete: nunca
 * se divide entre las piezas que trae (`sale_presentations.dart` de Flutter).
 */
export interface PricingPresentation {
  key: string;
  label: string;
  priceCents: number;
  contentQuantity?: number | null;
  contentUnit?: string | null;
  /** Unidad con la que se vende (kilo, unidad…); ausente = paquete. Solo es texto: no cambia el precio. */
  saleUnit?: string | null;
}

export interface PricingProduct {
  id: string;
  name: string;
  unitLabel: string;
  basePriceCents: number;
  productionPoints: number;
  isActive: boolean;
  sku?: string | null;
  stock?: number | null;
  stockStatus?: StockStatus;
  priceTiers: readonly PriceTier[];
  variants: readonly PricingVariant[];
  /** Familias que se venden por paquete (perlas, alambre). La cantidad cuenta paquetes. */
  presentations?: readonly PricingPresentation[];
}

export interface QuoteLine {
  productId: string;
  variantId: string | null;
  quantity: number;
  customization: string;
}

export interface ResolvedQuoteLine {
  line: QuoteLine;
  product: PricingProduct;
  variant: PricingVariant | null;
  tierQuantity: number;
  unitPriceCents: number;
  totalCents: number;
  displayName: string;
  code: string | null;
  productionPoints: number;
  appliedPriceTierLabel: string | null;
  priceTierLabel: string;
}

export type QuoteDeliveryMethod = 'pickup' | 'shalom';

export function toCents(value: number | string): number {
  const decimal = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/u.test(decimal)) {
    throw new RangeError(
      'El monto debe tener hasta dos decimales y ser positivo o cero.',
    );
  }
  const [soles, fraction = ''] = decimal.split('.');
  const cents = Number(soles) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > 100_000_000_000) {
    throw new RangeError('El monto supera el máximo admitido por el catálogo.');
  }
  return cents;
}

/** Separador del paquete en el identificador de la línea: `<variante>--pack-<tamaño>`. */
export const PACK_SEPARATOR = '--pack-';

export function usesPresentations(product: PricingProduct): boolean {
  return (product.presentations?.length ?? 0) > 0;
}

/**
 * Sufijo de paquete de una presentación. Conserva el formato de Flutter:
 * `pack-100` → `100` y el kilo (`kilo`) → `0`; otras claves se usan tal cual.
 */
export function packSuffix(presentation: Pick<PricingPresentation, 'key'>): string {
  const { key } = presentation;
  if (key === 'kilo') return '0';
  return key.startsWith('pack-') ? key.slice('pack-'.length) : key;
}

/** Identificador de línea para una variante (o ninguna) y una presentación. */
export function packedVariantId(
  variantId: string | null,
  presentation: Pick<PricingPresentation, 'key'>,
): string {
  return `${variantId ?? ''}${PACK_SEPARATOR}${packSuffix(presentation)}`;
}

/** Separa `<variante>--pack-<tamaño>` en sus dos partes. */
export function splitPackedVariantId(variantId: string | null): {
  variantId: string | null;
  pack: string | null;
} {
  if (variantId === null) return { variantId: null, pack: null };
  const index = variantId.indexOf(PACK_SEPARATOR);
  if (index < 0) return { variantId: variantId === '' ? null : variantId, pack: null };
  const base = variantId.slice(0, index);
  return {
    variantId: base === '' ? null : base,
    pack: variantId.slice(variantId.lastIndexOf(PACK_SEPARATOR) + PACK_SEPARATOR.length),
  };
}

/** Presentación elegida por el identificador de línea, o `null` si no existe. */
export function presentationFor(
  product: PricingProduct,
  variantId: string | null,
): PricingPresentation | null {
  if (!usesPresentations(product)) return null;
  const { pack } = splitPackedVariantId(variantId);
  if (pack === null) return null;
  return product.presentations!.find((item) => packSuffix(item) === pack) ?? null;
}

/**
 * `forPackage` de Flutter: el producto tal como se cotiza con una presentación
 * (etiqueta y precio del paquete, sin escalas ni precios por variante).
 */
export function withPresentation(
  product: PricingProduct,
  presentation: PricingPresentation,
): PricingProduct {
  return {
    ...product,
    unitLabel: presentation.label,
    basePriceCents: presentation.priceCents,
    priceTiers: [],
    variants: product.variants.map((variant) => ({
      ...variant,
      priceOverrideCents: null,
      priceTiers: [],
    })),
  };
}

export function findVariant(
  product: PricingProduct,
  variantId: string | null,
): PricingVariant | null {
  const id = usesPresentations(product)
    ? splitPackedVariantId(variantId).variantId
    : variantId;
  if (!id) return null;
  return product.variants.find((variant) => variant.id === id) ?? null;
}

export function canRequest(
  product: PricingProduct,
  quantity: number,
  variantId: string | null = null,
): boolean {
  if (!product.isActive || !Number.isInteger(quantity) || quantity < 1)
    return false;
  // Con presentaciones, la línea debe indicar un paquete que exista.
  if (usesPresentations(product) && presentationFor(product, variantId) === null)
    return false;
  const variant = findVariant(product, variantId);
  const requestedVariant = usesPresentations(product)
    ? splitPackedVariantId(variantId).variantId
    : variantId;
  if (requestedVariant !== null && (variant === null || variant.isActive === false))
    return false;
  if ((variant?.stockStatus ?? product.stockStatus) === 'out_of_stock')
    return false;
  const stock = variant?.stock ?? product.stock;
  return stock == null || stock >= quantity;
}

function matchingTier(
  product: PricingProduct,
  variant: PricingVariant | null,
  quantity: number,
): PriceTier | undefined {
  const tiers =
    variant !== null && variant.priceTiers.length > 0
      ? variant.priceTiers
      : product.priceTiers;
  let selected: PriceTier | undefined;
  for (const tier of tiers) {
    if (
      tier.minQuantity <= quantity &&
      (!selected || tier.minQuantity >= selected.minQuantity)
    ) {
      selected = tier;
    }
  }
  return selected;
}

export function unitPriceFor(
  product: PricingProduct,
  quantity: number,
  variantId: string | null = null,
): number {
  const presentation = presentationFor(product, variantId);
  if (presentation) return presentation.priceCents;
  const variant = findVariant(product, variantId);
  const tier = matchingTier(product, variant, Math.max(1, quantity));
  return (
    tier?.unitPriceCents ??
    variant?.priceOverrideCents ??
    product.basePriceCents
  );
}

export function resolveQuoteLines(
  lines: Iterable<QuoteLine>,
  products: ReadonlyMap<string, PricingProduct>,
): ResolvedQuoteLine[] {
  const pricingQuantities = new Map<string, number>();
  const entries = [];
  for (const line of lines) {
    let product = products.get(line.productId);
    if (!product) continue;
    if (usesPresentations(product)) {
      const presentation = presentationFor(product, line.variantId);
      if (!presentation) continue;
      product = withPresentation(product, presentation);
    }
    const variant = findVariant(product, line.variantId);
    // Unidad propia de la variante (misma regla que app_private.price_quote). Con presentaciones no aplica.
    const ownUnit = usesPresentations(product) ? '' : (variant?.unitLabel ?? '').trim().toUpperCase();
    const baseUnit = product.unitLabel.trim().toUpperCase();
    if (ownUnit !== '' && ownUnit !== product.unitLabel) {
      product = { ...product, unitLabel: ownUnit };
    }
    const group = usesPresentations(product)
      ? `${product.id}::${product.unitLabel}`
      : variant !== null && variant.priceTiers.length > 0
        ? `${product.id}::${variant.id}`
        : ownUnit !== '' && ownUnit !== baseUnit
          ? `${product.id}::u::${ownUnit}`
          : product.id;
    const quantity = Math.max(1, line.quantity);
    pricingQuantities.set(
      group,
      (pricingQuantities.get(group) ?? 0) + quantity,
    );
    entries.push({ line, product, variant, group, quantity });
  }

  return entries.map(({ line, product, variant, group, quantity }) => {
    const tierQuantity = pricingQuantities.get(group)!;
    const tier = matchingTier(product, variant, tierQuantity);
    const unitPriceCents =
      tier?.unitPriceCents ??
      variant?.priceOverrideCents ??
      product.basePriceCents;
    const appliedPriceTierLabel = tier
      ? (tier.label ?? `Desde ${tier.minQuantity}`)
      : null;
    return {
      line,
      product,
      variant,
      tierQuantity,
      unitPriceCents,
      totalCents: unitPriceCents * quantity,
      displayName: variant ? `${product.name} · ${variant.name}` : product.name,
      code: variant?.sku ?? product.sku ?? null,
      productionPoints:
        (variant?.productionPoints ?? product.productionPoints) * line.quantity,
      appliedPriceTierLabel,
      priceTierLabel:
        appliedPriceTierLabel ??
        (line.quantity === 1 ? `Por ${product.unitLabel}` : 'Precio aplicado'),
    };
  });
}

export function groupQuoteLines(
  lines: Iterable<ResolvedQuoteLine>,
): ResolvedQuoteLine[][] {
  const families = new Map<string, ResolvedQuoteLine[]>();
  for (const line of lines) {
    // Como en Flutter: cada presentación (etiqueta de unidad) forma su propio grupo.
    const key = `${line.product.id}:${line.product.unitLabel}`;
    const family = families.get(key);
    if (family) family.push(line);
    else families.set(key, [line]);
  }
  return [...families.values()];
}

export function sharesQuoteUnitPrice(
  family: readonly ResolvedQuoteLine[],
): boolean {
  const [first, ...rest] = family;
  if (!first) return true;
  return rest.every(
    (line) =>
      line.unitPriceCents === first.unitPriceCents &&
      line.appliedPriceTierLabel === first.appliedPriceTierLabel,
  );
}

export function quoteAmounts(
  lines: readonly ResolvedQuoteLine[],
  method: QuoteDeliveryMethod | null = null,
  shalomCost: ShalomCost = defaultShalomCost,
): {
  subtotalCents: number;
  transportAndPackingCents: number;
  totalCents: number;
} {
  let subtotalCents = 0;
  let quantity = 0;
  for (const item of lines) {
    subtotalCents += item.totalCents;
    quantity += item.line.quantity;
  }
  const transportAndPackingCents =
    method === 'shalom' ? shalomCostCents(shalomCost, quantity) : 0;
  return {
    subtotalCents,
    transportAndPackingCents,
    totalCents: subtotalCents + transportAndPackingCents,
  };
}
