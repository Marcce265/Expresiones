import { z } from 'zod';
import { readBoundedJson } from '../../src/lib/catalog/document';
import { agenciesById } from '../../src/lib/coordination/directory';
import {
  quoteSignature,
  type CoordinationOptions,
} from '../../src/lib/coordination/protocol';
import { deliveryOptions } from '../../src/lib/coordination/schedule';
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from '../../src/lib/domain/cart';
import { parseStorefrontSnapshot } from '../../src/lib/domain/catalog';
import { canRequest, resolveQuoteLines } from '../../src/lib/domain/pricing';
import { productSlug } from '../../src/lib/routes';
import { readPublicSnapshot, type CatalogContext } from '../catalog-runtime';

const identifier = z.string().max(100).regex(productSlug);
const bodySchema = z.strictObject({
  signature: z.string().max(30_000),
  lines: z
    .array(
      z.strictObject({
        productId: identifier,
        variantId: identifier.nullable(),
        quantity: z.int().min(1).max(MAX_LINE_QUANTITY),
      }),
    )
    .min(1)
    .max(MAX_CART_LINES),
  selection: z
    .strictObject({
      version: z.int().nonnegative(),
      method: z.enum(['pickup', 'shalom']),
      date: z.string().length(10),
      slot: z.string().max(100),
      agencyId: z.string().max(100),
    })
    .optional(),
});

function reply(status: number, body: unknown) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequestPost({ request, env }: CatalogContext) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return reply(403, { message: 'Solicitud de origen no permitido.' });

  const raw = await readBoundedJson(
    new Response(request.body, { headers: request.headers }),
    48_000,
  ).catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success)
    return reply(400, { message: 'La solicitud contiene datos inválidos.' });

  const { lines, signature, selection } = parsed.data;
  try {
    const origin = await readPublicSnapshot(env);
    if (!origin) throw new Error();
    const { productsById, capacity, settings, version } =
      parseStorefrontSnapshot(origin.data, {
        mediaOrigin: 'https://imagenes.example.invalid',
        supabaseOrigin: origin.base,
      });
    const rows = resolveQuoteLines(
      lines.map((line) => ({ ...line, customization: '' })),
      productsById,
    );
    const stockByItem = new Map<string, number>();
    for (const { product, variant, line } of rows) {
      const stockKey =
        variant?.stock == null ? product.id : product.id + '/' + variant.id;
      stockByItem.set(
        stockKey,
        (stockByItem.get(stockKey) ?? 0) + line.quantity,
      );
    }
    if (
      version < 1 ||
      rows.length !== lines.length ||
      quoteSignature(rows) !== signature ||
      rows.some(
        ({ line, product, variant }) =>
          (line.variantId === null &&
            product.variants.some(({ isActive }) => isActive !== false)) ||
          !canRequest(
            product,
            stockByItem.get(
              variant?.stock == null
                ? product.id
                : product.id + '/' + variant.id,
            )!,
            line.variantId,
          ),
      )
    )
      return reply(409, {
        message:
          'El carrito cambió. Revisa los precios y la disponibilidad antes de continuar.',
      });

    const points = rows.reduce((total, row) => total + row.productionPoints, 0);
    const lead = Math.max(
      ...lines.map(({ productId, variantId }) => {
        const product = productsById.get(productId)!;
        return (
          product.variants.find(({ id }) => id === variantId)?.prepDays ??
          product.prepDays
        );
      }),
    );
    const dates = deliveryOptions(capacity, points, lead, new Date());
    const options: CoordinationOptions = {
      version,
      dates,
      fields: settings.checkoutFields,
      pickupLocation: settings.pickupLocation,
    };
    if (!selection) return reply(200, options);

    const { date, method, slot, agencyId } = selection;
    const available = dates[method].find((option) => option.date === date);
    if (
      selection.version !== version ||
      !available ||
      (method === 'pickup'
        ? agencyId !== '' || !available.slots.includes(slot)
        : slot !== '' || !agenciesById.has(agencyId))
    )
      return reply(409, {
        message:
          'La fecha, el horario o la agencia ya no están disponibles. Vuelve a elegir.',
        options,
      });
    return reply(200, { validated: true });
  } catch {
    return reply(503, {
      message: 'No pudimos comprobar la disponibilidad. Inténtalo de nuevo.',
    });
  }
}
