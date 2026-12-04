import { z } from 'zod';
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from '../../src/lib/domain/cart';
import { productSlug } from '../../src/lib/routes';

const identifier = z.string().max(100).regex(productSlug);
export const cartLine = z.strictObject({
  productId: identifier,
  variantId: identifier.nullable(),
  quantity: z.int().min(1).max(MAX_LINE_QUANTITY),
});
export const quotedLines = cartLine.array().min(1).max(MAX_CART_LINES);
export const deliverySelection = z.strictObject({
  version: z.int().nonnegative(),
  method: z.enum(['pickup', 'shalom']),
  date: z.string().length(10),
  slot: z.string().max(100),
  agencyId: z.string().max(100),
});
export const priceSignature = z.string().max(30_000);
