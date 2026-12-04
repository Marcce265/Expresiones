import { quoteFor, type CartDraft } from '../cart/draft';
import {
  quoteSignature,
  type CoordinationOptions,
  type DeliverySelection,
} from './protocol';

export function coordinationRequest(
  draft: CartDraft,
  selection?: DeliverySelection,
) {
  return {
    signature: quoteSignature(quoteFor(draft).resolved),
    selection,
    lines: draft.lines.map(({ productId, variantId, quantity }) => ({
      productId,
      variantId,
      quantity,
    })),
  };
}

export async function lookup(draft: CartDraft, selection?: DeliverySelection) {
  const response = await fetch('/api/coordination', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5_000),
    body: JSON.stringify(coordinationRequest(draft, selection)),
  });
  const data = (await response.json()) as CoordinationOptions & {
    validated?: boolean;
    message?: string;
    options?: CoordinationOptions;
  };
  return { data, ok: response.ok };
}
