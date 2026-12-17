import {
  canRequest,
  findVariant,
  PACK_SEPARATOR,
  presentationFor,
  splitPackedVariantId,
  usesPresentations,
  type PricingProduct,
  type QuoteLine,
} from './pricing';
import { sanitizeText } from './validation';

export const MAX_CART_LINES = 40;
export const MAX_LINE_QUANTITY = 500;
export const CART_STORAGE_KEY = 'flutter.expresiones.quote.v1';

export function cartLineKey(line: QuoteLine): string {
  return `${line.productId}::${line.variantId ?? ''}::${line.customization.trim()}`;
}

export function cartQuantity(lines: readonly QuoteLine[]): number {
  return lines.reduce((total, line) => total + line.quantity, 0);
}

export function addCartLine(
  lines: readonly QuoteLine[],
  product: PricingProduct,
  {
    quantity = 1,
    variantId = null,
    customization = '',
  }: Partial<Omit<QuoteLine, 'productId'>> = {},
): readonly QuoteLine[] {
  if (!Number.isSafeInteger(quantity)) return lines;
  const incoming: QuoteLine = {
    productId: product.id,
    variantId,
    quantity: Math.min(MAX_LINE_QUANTITY, Math.max(1, quantity)),
    customization: sanitizeText(customization, { maxLength: 160 }),
  };
  const key = cartLineKey(incoming);
  const current = lines.find((line) => cartLineKey(line) === key);
  if (!current && lines.length >= MAX_CART_LINES) return lines;
  const previous = current?.quantity ?? 0;
  incoming.quantity = Math.min(MAX_LINE_QUANTITY, previous + incoming.quantity);
  if (
    incoming.quantity === previous ||
    !canRequest(product, incoming.quantity, variantId)
  ) {
    return lines;
  }
  return current
    ? lines.map((line) => (line === current ? incoming : line))
    : [...lines, incoming];
}

export function updateCartQuantity(
  lines: readonly QuoteLine[],
  selected: QuoteLine,
  product: PricingProduct,
  quantity: number,
): readonly QuoteLine[] {
  if (!Number.isSafeInteger(quantity) || product.id !== selected.productId)
    return lines;
  if (quantity <= 0) return removeCartLine(lines, selected);
  const key = cartLineKey(selected);
  const current = lines.find((line) => cartLineKey(line) === key);
  const safeQuantity = Math.min(MAX_LINE_QUANTITY, quantity);
  if (!current || current.quantity === safeQuantity) return lines;
  // Reductions remain possible when the catalog marks a product as sold out.
  if (
    safeQuantity > current.quantity &&
    !canRequest(product, safeQuantity, current.variantId)
  ) {
    return lines;
  }
  return lines.map((line) =>
    line === current ? { ...line, quantity: safeQuantity } : line,
  );
}

export function removeCartLine(
  lines: readonly QuoteLine[],
  selected: QuoteLine,
): QuoteLine[] {
  const key = cartLineKey(selected);
  return lines.filter((line) => cartLineKey(line) !== key);
}

const oldSatinPalette = new Map([
  [18, 54],
  [43, 54],
  [19, 51],
  [44, 51],
  [20, 10],
  [45, 10],
  [21, 17],
  [46, 17],
  [22, 19],
  [47, 19],
  [23, 21],
  [48, 21],
  [24, 6],
  [49, 6],
  [50, 5],
  [51, 30],
  [52, 31],
  [53, 8],
  [56, 8],
  [54, 11],
  [57, 11],
  [60, 11],
  [61, 11],
  [55, 18],
  [58, 18],
  [59, 15],
  [66, 15],
  [62, 1],
  [67, 1],
  [64, 2],
  [68, 2],
  [73, 2],
  [69, 82],
  [70, 32],
]);

export function migrateCartLine(line: QuoteLine): QuoteLine | null {
  const { productId, variantId } = line;
  if (
    productId === 'cinta-satinada-100m' &&
    variantId?.startsWith('catalogo-')
  ) {
    const palette = oldSatinPalette.get(Number(variantId.slice(9)));
    return palette === undefined
      ? null
      : { ...line, variantId: `satin-${String(palette).padStart(2, '0')}` };
  }
  if (productId === 'limpiapipas-premium-8mm' && variantId === 'catalogo-042') {
    return { ...line, variantId: 'marron' };
  }
  if (productId !== 'coronitas-decorativas') return line;

  switch (variantId) {
    case 'catalogo-063':
    case 'catalogo-072':
      return null;
    case 'catalogo-065':
    case 'catalogo-074':
      return {
        ...line,
        productId: 'corona-perlada-plateada',
        variantId: 'catalogo-065',
      };
    case 'catalogo-075':
      return { ...line, productId: 'corona-dorada-perlada-5cm' };
    case 'catalogo-076':
      return { ...line, productId: 'corona-dorada-perlada-7cm' };
    default:
      return line;
  }
}

/** La variante (y el paquete, si la familia los usa) de la línea siguen en el catálogo. */
function lineTargetExists(
  product: PricingProduct,
  variantId: string | null,
): boolean {
  if (usesPresentations(product)) {
    if (presentationFor(product, variantId) === null) return false;
    const base = splitPackedVariantId(variantId).variantId;
    return base === null || findVariant(product, base) !== null;
  }
  return variantId === null || findVariant(product, variantId) !== null;
}

export function reconcileCart(
  lines: readonly QuoteLine[],
  products: ReadonlyMap<string, PricingProduct>,
): QuoteLine[] {
  const reconciled = new Map<string, QuoteLine>();
  for (const original of lines) {
    const line = migrateCartLine(original);
    if (!line) continue;
    const product = products.get(line.productId);
    if (!product?.isActive || !lineTargetExists(product, line.variantId))
      continue;
    const key = cartLineKey(line);
    const existing = reconciled.get(key);
    const quantity = Math.min(
      MAX_LINE_QUANTITY,
      (existing?.quantity ?? 0) + line.quantity,
    );
    if (existing || reconciled.size < MAX_CART_LINES)
      reconciled.set(key, { ...line, quantity });
  }
  return [...reconciled.values()];
}

// Flutter marca con `unitVersion: 3` las líneas de venta por paquete; sin la marca
// interpretaría la cantidad como piezas sueltas (formato anterior).
const packSaleProductIds = new Set(['perlas-decorativas', 'alambre-floral']);

// SharedPreferences Web stores the JSON cart string as a second JSON string.
export function serializeCart(lines: readonly QuoteLine[]): string {
  const cart = lines.map(
    ({ productId, variantId, quantity, customization }) => ({
      productId,
      ...(packSaleProductIds.has(productId) ? { unitVersion: 3 } : {}),
      variantId,
      quantity,
      customization,
    }),
  );
  return JSON.stringify(JSON.stringify(cart));
}

/**
 * Carritos de versiones anteriores de perlas y alambre (`QuoteLine.fromJson`):
 * guardaban piezas sueltas (v2) o paquetes por clave de tono; ahora son paquetes.
 */
function migrateLegacyPackLine(
  item: Record<string, unknown>,
  variantId: string | null,
  quantity: number,
): { variantId: string | null; quantity: number } | null {
  const productId = item.productId;
  if (
    item.unitVersion === 3 ||
    typeof productId !== 'string' ||
    !packSaleProductIds.has(productId)
  )
    return null;
  const id = variantId ?? '';
  const bits = id.split('--');
  const pearls = productId === 'perlas-decorativas';
  const units = item.unitVersion === 2 && id !== 'kilo';
  const lastBit = Number.parseInt(bits[bits.length - 1]!, 10);
  const size = units
    ? quantity
    : pearls
      ? bits.length > 1 && !Number.isNaN(lastBit)
        ? lastBit
        : 1800
      : id === 'kilo'
        ? 0
        : id === 'ciento'
          ? 100
          : 50;
  const tone = pearls ? bits[0]! : '';
  return {
    variantId: `${tone}${PACK_SEPARATOR}${size}`,
    quantity: units ? 1 : quantity,
  };
}

export function deserializeCart(raw: string | null): QuoteLine[] {
  if (raw === null) return [];
  try {
    const decoded: unknown = JSON.parse(raw);
    if (typeof decoded !== 'string') return [];
    const stored: unknown = JSON.parse(decoded);
    if (!Array.isArray(stored)) return [];

    const cart = new Map<string, QuoteLine>();
    for (const item of stored) {
      if (typeof item !== 'object' || item === null || Array.isArray(item))
        continue;
      const {
        productId = '',
        variantId = null,
        quantity = 1,
        customization = '',
      } = item as Record<string, unknown>;
      if (
        (productId !== null && typeof productId !== 'string') ||
        (variantId !== null && typeof variantId !== 'string') ||
        (quantity !== null &&
          (typeof quantity !== 'number' || !Number.isFinite(quantity))) ||
        (customization !== null && typeof customization !== 'string')
      )
        return [];
      let units = Math.min(MAX_LINE_QUANTITY, Math.trunc(quantity ?? 1));
      let storedVariantId = variantId;
      const legacy = migrateLegacyPackLine(
        item as Record<string, unknown>,
        variantId,
        Math.trunc(quantity ?? 1),
      );
      if (legacy) {
        storedVariantId = legacy.variantId;
        units = Math.min(MAX_LINE_QUANTITY, legacy.quantity);
      }
      if (!productId || units <= 0) continue;
      const line = {
        productId,
        variantId: storedVariantId,
        quantity: units,
        customization: customization ?? '',
      };
      const key = cartLineKey(line);
      if (cart.has(key) || cart.size < MAX_CART_LINES) cart.set(key, line);
    }
    return [...cart.values()];
  } catch {
    return [];
  }
}

export function readCart(storage: Pick<Storage, 'getItem'>): QuoteLine[] {
  try {
    return deserializeCart(storage.getItem(CART_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function writeCart(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  lines: readonly QuoteLine[],
): boolean {
  try {
    if (lines.length > 0)
      storage.setItem(CART_STORAGE_KEY, serializeCart(lines));
    else storage.removeItem(CART_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
