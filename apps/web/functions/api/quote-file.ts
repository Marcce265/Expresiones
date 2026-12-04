import { z } from 'zod';
import { readBoundedJson } from '../../src/lib/catalog/document';
import { agenciesById } from '../../src/lib/coordination/directory';
import { parseCivilDate } from '../../src/lib/domain/capacity';
import { MAX_CART_LINES } from '../../src/lib/domain/cart';
import { quoteAmounts } from '../../src/lib/domain/pricing';
import {
  quoteId,
  quotePdfData,
  quoteSpreadsheetData,
  type CoordinationDetails,
} from '../../src/lib/domain/quote';
import {
  sanitizeCustomFields,
  sanitizeText,
  validateDni,
  validateName,
  validatePhone,
} from '../../src/lib/domain/validation';
import type { CatalogContext } from '../catalog-runtime';
import { writePdf } from '../quote/pdf';
import {
  deliverySelection,
  priceSignature,
  quotedLines,
} from '../quote/request';
import { writeSpreadsheet } from '../quote/spreadsheet';
import { checkCoordination } from './coordination';

const types = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const fileInput = z.strictObject({
  signature: priceSignature,
  lines: quotedLines,
  selection: deliverySelection,
  issuedAt: z.int().nonnegative(),
  customization: z.string().max(250).array().max(MAX_CART_LINES),
  contacts: z.strictObject({
    name: z.string().max(120),
    surname: z.string().max(120),
    phone: z.string().max(9),
    dni: z.string().max(8),
    note: z.string().max(500),
    customFields: z.record(z.string().max(80), z.string().max(300)),
  }),
});
const noCache = {
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff',
};
const empty = (status: number) =>
  new Response(null, { status, headers: noCache });

export async function onRequestPost({ request, env }: CatalogContext) {
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return empty(403);
  const format = url.searchParams.get('format');
  if (format !== 'pdf' && format !== 'xlsx') return empty(400);
  const input = fileInput.safeParse(
    await readBoundedJson(
      new Response(request.body, { headers: request.headers }),
      120_000,
    ).catch(() => null),
  );
  if (!input.success) return empty(400);
  const { signature, lines, selection, issuedAt, contacts, customization } =
    input.data;
  const age = Date.now() - issuedAt;
  if (
    age < -60_000 ||
    age > 900_000 ||
    lines.length !== customization.length ||
    validateName(contacts.name, 'name') ||
    validateName(contacts.surname, 'surname') ||
    validatePhone(contacts.phone) ||
    (selection.method === 'shalom' && validateDni(contacts.dni))
  )
    return empty(400);

  const result = await checkCoordination({ signature, lines, selection }, env);
  if (!result.rows) return empty(result.checked.status);
  const agency = agenciesById.get(selection.agencyId);
  const details: CoordinationDetails = {
    name: sanitizeText(contacts.name + ' ' + contacts.surname, {
      maxLength: 250,
    }),
    phone: contacts.phone,
    dni: selection.method === 'shalom' ? contacts.dni : '',
    pickupSlot: selection.slot,
    deliveryMethod: selection.method,
    destination: [result.pickupLocation?.name, result.pickupLocation?.address]
      .filter(Boolean)
      .join(' · '),
    desiredDate: parseCivilDate(selection.date),
    note: sanitizeText(contacts.note, {
      maxLength: 500,
      allowNewlines: true,
      neutralizeFormula: false,
    }),
    customFields: sanitizeCustomFields(contacts.customFields, false),
    ...(agency
      ? {
          agency: {
            id: agency.id,
            name: agency.name,
            locality: [
              agency.district,
              agency.province,
              agency.department,
            ].join(' · '),
            address: agency.address,
            ...(agency.latitude != null && agency.longitude != null
              ? {
                  coordinates: [agency.latitude, agency.longitude] as const,
                }
              : {}),
          },
        }
      : {}),
  };
  const prepared = result.rows.map((row, index) => ({
    ...row,
    line: { ...row.line, customization: sanitizeText(customization[index]!) },
  }));
  const now = new Date(issuedAt);
  const id = quoteId(now);
  try {
    let bytes: Uint8Array;
    if (format === 'pdf')
      bytes = await writePdf(quotePdfData(id, prepared, details, now));
    else {
      const data = quoteSpreadsheetData(id, prepared, details, now);
      const { transportAndPackingCents, totalCents } = quoteAmounts(
        prepared,
        selection.method,
      );
      data.rows = [
        ...data.rows.slice(0, 6 + lines.length),
        [
          null,
          null,
          selection.method === 'shalom' ? 'Transporte y embalaje' : 'Recojo',
          transportAndPackingCents / 100,
        ],
        [null, null, 'Total', totalCents / 100],
        ...data.rows.slice(6 + lines.length),
      ];
      bytes = writeSpreadsheet(data.sheetName, data.rows);
    }
    return new Response(Uint8Array.from(bytes).buffer, {
      headers: {
        ...noCache,
        'Content-Type': types[format],
        'Content-Disposition': `attachment; filename="${id}.${format}"`,
      },
    });
  } catch {
    return empty(503);
  }
}
