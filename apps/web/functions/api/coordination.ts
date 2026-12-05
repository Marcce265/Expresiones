import { z } from 'zod';
import { readBoundedJson } from '../../src/lib/catalog/document';
import { agenciesById } from '../../src/lib/coordination/directory';
import {
  quoteSignature,
  type CoordinationOptions,
} from '../../src/lib/coordination/protocol';
import { deliveryOptions } from '../../src/lib/coordination/schedule';
import { parseStorefrontSnapshot } from '../../src/lib/domain/catalog';
import { canRequest, resolveQuoteLines } from '../../src/lib/domain/pricing';
import { readPublicSnapshot, type CatalogContext } from '../catalog-runtime';
import {
  deliverySelection,
  priceSignature,
  quotedLines,
} from '../quote/request';

const bodySchema = z.strictObject({
  signature: priceSignature,
  lines: quotedLines,
  selection: deliverySelection.optional(),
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

  const { checked } = await checkCoordination(parsed.data, env);
  return checked;
}

const capacityContract = z.object({
  capacity: z.object({ minimumLeadDays: z.int().min(0).max(90).optional() }),
});
function configuredLeadDays(value: unknown) {
  return capacityContract.safeParse(value).data?.capacity.minimumLeadDays ?? 0;
}

export async function checkCoordination(
  input: z.output<typeof bodySchema>,
  env: CatalogContext['env'],
) {
  const { lines, signature, selection } = input;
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
      return {
        checked: reply(409, {
          message:
            'El carrito cambió. Revisa los precios y la disponibilidad antes de continuar.',
        }),
      };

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
    const configuredLead = configuredLeadDays(origin.data);
    const dates = deliveryOptions(
      capacity,
      points,
      Math.max(lead, configuredLead),
      new Date(),
    );
    const options: CoordinationOptions = {
      version,
      dates,
      fields: settings.checkoutFields,
      pickupLocation: settings.pickupLocation,
      ...(settings.whatsappNumber
        ? { whatsappNumber: settings.whatsappNumber }
        : {}),
    };
    if (!selection) return { checked: reply(200, options) };

    const { date, method, slot, agencyId } = selection;
    const available = dates[method].find((option) => option.date === date);
    if (
      selection.version !== version ||
      !available ||
      (method === 'pickup'
        ? agencyId !== '' || !available.slots.includes(slot)
        : slot !== '' || !agenciesById.has(agencyId))
    )
      return {
        checked: reply(409, {
          message:
            'La fecha, el horario o la agencia ya no están disponibles. Vuelve a elegir.',
          options,
        }),
      };
    return {
      checked: reply(200, { validated: true }),
      rows,
      pickupLocation: options.pickupLocation,
    };
  } catch {
    return {
      checked: reply(503, {
        message: 'No pudimos comprobar la disponibilidad. Inténtalo de nuevo.',
      }),
    };
  }
}
