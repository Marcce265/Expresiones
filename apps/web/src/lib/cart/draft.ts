import {
  addCartLine,
  cartLineKey,
  deserializeCart,
  MAX_LINE_QUANTITY,
  migrateCartLine,
  removeCartLine,
  updateCartQuantity,
} from '../domain/cart';
import {
  canRequest,
  findVariant,
  quoteAmounts,
  resolveQuoteLines,
  type PricingProduct,
  type PricingVariant,
  type QuoteLine,
} from '../domain/pricing';
import { productSlug } from '../routes';

export const emptyDraft: CartDraft = { version: 2, lines: [], products: [] };

export interface CartDraft {
  version: 2;
  lines: readonly QuoteLine[];
  products: readonly PricingProduct[];
}

export interface CartChange {
  line: QuoteLine;
  type: 'restored' | 'price' | 'unavailable' | 'stock';
  previous?: number;
  next?: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unsigned(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && Number.isSafeInteger(value);
}

function price(value: unknown) {
  return unsigned(value) && value <= 100_000_000_000;
}

function item(value: unknown): value is Record<string, unknown> {
  return (
    record(value) &&
    typeof value['id'] === 'string' &&
    productSlug.test(value['id']) &&
    typeof value['name'] === 'string' &&
    value['isActive'] === true &&
    (value['stock'] == null || unsigned(value['stock'])) &&
    (value['sku'] == null || typeof value['sku'] === 'string') &&
    (value['productionPoints'] == null ||
      unsigned(value['productionPoints'])) &&
    (value['stockStatus'] == null ||
      /^(?:in_stock|low_stock|out_of_stock|made_to_order|check_availability)$/u.test(
        String(value['stockStatus']),
      )) &&
    Array.isArray(value['priceTiers']) &&
    value['priceTiers'].every(
      (tier) =>
        record(tier) &&
        unsigned(tier['minQuantity']) &&
        tier['minQuantity'] > 0 &&
        price(tier['unitPriceCents']) &&
        (tier['label'] == null || typeof tier['label'] === 'string'),
    )
  );
}

function storedProduct(value: unknown): value is PricingProduct {
  return (
    item(value) &&
    typeof value['unitLabel'] === 'string' &&
    price(value['basePriceCents']) &&
    unsigned(value['productionPoints']) &&
    Array.isArray(value['variants']) &&
    value['variants'].every(
      (variant) =>
        item(variant) &&
        (variant['priceOverrideCents'] == null ||
          price(variant['priceOverrideCents'])),
    )
  );
}

export function readDraft(value: unknown): CartDraft | null {
  if (
    !record(value) ||
    value['version'] !== 2 ||
    !Array.isArray(value['lines']) ||
    !Array.isArray(value['products'])
  )
    return null;
  const lines = deserializeCart(JSON.stringify(JSON.stringify(value['lines'])));
  return trim({
    version: 2,
    lines,
    products: value['products'].filter(storedProduct),
  });
}

export function decodeDraft(
  raw: string | null,
  legacy: string | null,
): CartDraft {
  try {
    return (
      readDraft(JSON.parse(raw ?? 'null')) ?? {
        ...emptyDraft,
        lines: deserializeCart(legacy),
      }
    );
  } catch {
    return { ...emptyDraft, lines: deserializeCart(legacy) };
  }
}

function trim(draft: CartDraft): CartDraft {
  const references = new Map<string, Set<string | null>>();
  for (const line of draft.lines) {
    const variants = references.get(line.productId) ?? new Set<string | null>();
    variants.add(line.variantId);
    references.set(line.productId, variants);
  }
  const seen = new Set<string>();
  const products = draft.products.flatMap((product) => {
    const refs = references.get(product.id);
    if (!refs || seen.has(product.id)) return [];
    seen.add(product.id);
    return [
      {
        ...product,
        variants: product.variants.filter(({ id }) => refs.has(id)),
      },
    ];
  });
  return { ...draft, products };
}

function quoteVariant(variant: PricingVariant): PricingVariant {
  const {
    id,
    name,
    sku,
    priceOverrideCents,
    productionPoints,
    stock,
    stockStatus,
    priceTiers,
  } = variant;
  return {
    id,
    name,
    isActive: true,
    sku: sku ?? null,
    priceOverrideCents: priceOverrideCents ?? null,
    productionPoints: productionPoints ?? null,
    stock: stock ?? null,
    ...(stockStatus ? { stockStatus } : {}),
    priceTiers,
  };
}

function quoteProduct(
  product: PricingProduct,
  variants: readonly PricingVariant[],
): PricingProduct {
  const {
    id,
    name,
    unitLabel,
    basePriceCents,
    sku,
    stock,
    stockStatus,
    priceTiers,
    productionPoints,
  } = product;
  return {
    id,
    name,
    unitLabel,
    basePriceCents,
    sku: sku ?? null,
    isActive: true,
    stock: stock ?? null,
    ...(stockStatus ? { stockStatus } : {}),
    priceTiers,
    productionPoints,
    variants: variants.map(quoteVariant),
  };
}

export function addToDraft(
  draft: CartDraft,
  product: PricingProduct,
  line: Omit<QuoteLine, 'productId'>,
): CartDraft {
  if (
    product.variants.some(({ isActive }) => isActive !== false) &&
    line.variantId === null
  )
    return draft;
  const lines = addCartLine(draft.lines, product, line);
  if (lines === draft.lines) return draft;
  const previous = draft.products.find(({ id }) => id === product.id);
  const selected = findVariant(product, line.variantId);
  const variants = [...(previous?.variants ?? [])];
  if (selected && !variants.some(({ id }) => id === selected.id))
    variants.push(selected);
  const family = quoteProduct(previous ?? product, variants);
  return trim({
    ...draft,
    lines,
    products: [...draft.products.filter(({ id }) => id !== product.id), family],
  });
}

export function reviseQuantity(
  draft: CartDraft,
  line: QuoteLine,
  quantity: number,
  current?: PricingProduct,
): CartDraft {
  const stored = draft.lines.find(
    (item) => cartLineKey(item) === cartLineKey(line),
  );
  if (stored?.quantity !== line.quantity) return draft;
  if (quantity === 0) return discardLine(draft, line);
  const product =
    current ?? draft.products.find(({ id }) => id === line.productId);
  if (!product) return draft;
  const lines = updateCartQuantity(draft.lines, line, product, quantity);
  return lines === draft.lines ? draft : { ...draft, lines };
}

export function discardLine(draft: CartDraft, line: QuoteLine): CartDraft {
  return trim({ ...draft, lines: removeCartLine(draft.lines, line) });
}

export function groupCartLines(lines: readonly QuoteLine[]) {
  const groups = new Map<string, QuoteLine[]>();
  for (const line of lines) {
    const group = groups.get(line.productId) ?? [];
    group.push(line);
    groups.set(line.productId, group);
  }
  return [...groups];
}

export function quoteFor(draft: CartDraft) {
  const products = new Map(
    draft.products.map((product) => [product.id, product]),
  );
  const priced = draft.lines.filter((line) => {
    const product = products.get(line.productId);
    return (
      product &&
      (line.variantId === null || findVariant(product, line.variantId))
    );
  });
  const resolved = resolveQuoteLines(priced, products);
  return {
    resolved,
    total:
      resolved.length === draft.lines.length
        ? quoteAmounts(resolved).totalCents
        : null,
  };
}

function identity(product: PricingProduct, variant: PricingVariant | null) {
  return JSON.stringify([
    product.name,
    product.unitLabel,
    product.sku ?? null,
    product.basePriceCents,
    product.priceTiers,
    variant?.name,
    variant?.sku ?? null,
    variant?.priceOverrideCents ?? null,
    variant?.priceTiers,
  ]);
}

export function reviewDraft(
  draft: CartDraft,
  catalog: ReadonlyMap<string, PricingProduct>,
) {
  const prepared = new Map<string, PricingProduct>();
  const retained = new Map<string, QuoteLine>();
  const changes: CartChange[] = [];
  const accepted = new Map(
    quoteFor(draft).resolved.map((row) => [cartLineKey(row.line), row]),
  );
  for (const original of draft.lines) {
    const migrated = migrateCartLine(original);
    if (!migrated) {
      changes.push({ line: original, type: 'unavailable' });
      continue;
    }
    const key = cartLineKey(migrated);
    const quantity = migrated.quantity + (retained.get(key)?.quantity ?? 0);
    const line = { ...migrated, quantity };
    const product = catalog.get(line.productId);
    const option = product ? findVariant(product, line.variantId) : null;
    if (
      quantity > MAX_LINE_QUANTITY ||
      !product?.isActive ||
      (line.variantId !== null
        ? !option || option.isActive === false
        : product.variants.some(({ isActive }) => isActive !== false))
    ) {
      changes.push({ line: original, type: 'unavailable' });
      continue;
    }
    retained.set(key, line);
    const variants = prepared.get(product.id)?.variants ?? [];
    prepared.set(
      product.id,
      quoteProduct(
        product,
        option && !variants.some(({ id }) => id === option.id)
          ? [...variants, option]
          : variants,
      ),
    );
  }
  for (const line of retained.values()) {
    if (
      !canRequest(catalog.get(line.productId)!, line.quantity, line.variantId)
    )
      changes.push({ line, type: 'stock' });
  }
  const proposed = {
    ...draft,
    lines: [...retained.values()],
    products: [...prepared.values()],
  };
  for (const row of quoteFor(proposed).resolved) {
    const previous = accepted.get(cartLineKey(row.line));
    if (!previous)
      changes.push({
        line: row.line,
        type: 'restored',
        next: row.unitPriceCents,
      });
    else if (
      previous.line.quantity !== row.line.quantity ||
      previous.unitPriceCents !== row.unitPriceCents ||
      identity(previous.product, previous.variant) !==
        identity(row.product, row.variant)
    ) {
      changes.push({
        line: row.line,
        type: 'price',
        previous: previous.unitPriceCents,
        next: row.unitPriceCents,
      });
    }
  }
  return { proposed, changes };
}
