import type { DeliveryMethod } from '../domain/capacity';
import type { parseStorefrontSnapshot } from '../domain/catalog';
import type { ResolvedQuoteLine } from '../domain/pricing';

type Settings = ReturnType<typeof parseStorefrontSnapshot>['settings'];

export interface DeliveryOption {
  date: string;
  slots: readonly string[];
}

export interface CoordinationOptions {
  version: number;
  whatsappNumber?: string;
  pickupLocation: Settings['pickupLocation'];
  fields: Settings['checkoutFields'];
  dates: Record<DeliveryMethod, readonly DeliveryOption[]>;
}

export interface DeliverySelection {
  version: number;
  method: DeliveryMethod;
  date: string;
  slot: string;
  agencyId: string;
}

export function quoteSignature(rows: readonly ResolvedQuoteLine[]) {
  return JSON.stringify(
    rows.map(({ line, displayName, code, product, unitPriceCents }) => [
      line.productId,
      line.variantId,
      line.quantity,
      displayName,
      code,
      product.unitLabel,
      unitPriceCents,
    ]),
  );
}
