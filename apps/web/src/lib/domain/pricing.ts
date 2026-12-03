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
  productionPoints?: number | null;
  isActive?: boolean;
  stock?: number | null;
  stockStatus?: StockStatus;
  priceTiers: readonly PriceTier[];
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

export function findVariant(
  product: PricingProduct,
  variantId: string | null,
): PricingVariant | null {
  if (!variantId) return null;
  return product.variants.find((variant) => variant.id === variantId) ?? null;
}

export function canRequest(
  product: PricingProduct,
  quantity: number,
  variantId: string | null = null,
): boolean {
  if (!product.isActive || !Number.isInteger(quantity) || quantity < 1)
    return false;
  const variant = findVariant(product, variantId);
  if (variantId !== null && (variant === null || variant.isActive === false))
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
    const product = products.get(line.productId);
    if (!product) continue;
    const variant = findVariant(product, line.variantId);
    const group =
      variant !== null && variant.priceTiers.length > 0
        ? `${product.id}::${variant.id}`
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
    const family = families.get(line.product.id);
    if (family) family.push(line);
    else families.set(line.product.id, [line]);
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
  let transportAndPackingCents = 0;
  if (method === 'shalom' && quantity > 0) {
    transportAndPackingCents = quantity >= 100 ? 700 : 500;
  }
  return {
    subtotalCents,
    transportAndPackingCents,
    totalCents: subtotalCents + transportAndPackingCents,
  };
}
