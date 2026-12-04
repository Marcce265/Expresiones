import { limaDateTime, type CivilDate } from './capacity';
import {
  findVariant,
  groupQuoteLines,
  quoteAmounts,
  type QuoteDeliveryMethod,
  type ResolvedQuoteLine,
} from './pricing';
import { spreadsheetText } from './validation';

export interface CoordinationDetails {
  readonly name: string;
  readonly phone: string;
  readonly dni?: string;
  readonly pickupSlot?: string;
  readonly deliveryMethod: QuoteDeliveryMethod;
  readonly destination?: string;
  readonly agency?: {
    readonly id: string;
    readonly name: string;
    readonly locality: string;
    readonly address: string;
    readonly coordinates?: readonly [latitude: number, longitude: number];
  };
  readonly desiredDate: CivilDate | null;
  readonly note?: string;
  readonly customFields?: Readonly<Record<string, string>>;
}

type Detail = readonly [label: string, value: string];
type SpreadsheetCell = string | number | null;

const legacyNames = new Set([
  'nombre',
  'nombres',
  'apellido',
  'apellidos',
  'nombre completo',
  'nombres y apellidos',
]);

function writtenDate(date: CivilDate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

function writtenDateTime(now: Date): string {
  const { date, minuteOfDay } = limaDateTime(now);
  const hours = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
  const minutes = String(minuteOfDay % 60).padStart(2, '0');
  return `${writtenDate(date)} ${hours}:${minutes}`;
}

function money(cents: number): string {
  return `S/ ${(cents / 100).toFixed(2)}`;
}

export function quoteId(now: Date): string {
  const { date } = limaDateTime(now);
  const seconds = Math.trunc(now.getTime() / 1000);
  const code = ((seconds % 65536) + 65536) % 65536;
  return `COT-${date.slice(2).replaceAll('-', '')}-${code.toString(16).padStart(4, '0').toUpperCase()}`;
}

export function deliveryLabel(details: CoordinationDetails): string {
  if (details.deliveryMethod === 'pickup') return 'Recojo en Huancayo';
  const destination = details.destination?.trim();
  return details.agency?.id || !destination
    ? 'Envío por Shalom'
    : `Envío por Shalom a ${destination}`;
}

function coordinationRows(
  details: CoordinationDetails,
  format: 'message' | 'pdf' | 'xlsx',
): Detail[] {
  const shalom = details.deliveryMethod === 'shalom';
  const agency = shalom && details.agency?.id ? details.agency : null;
  const fields: Detail[] = [
    ['Nombres y apellidos', details.name.trim()],
    ['Teléfono', details.phone.trim()],
  ];
  if (shalom || format === 'xlsx')
    fields.push(['Entrega', deliveryLabel(details)]);
  if (agency) {
    fields.push(
      [format === 'pdf' ? 'Agencia' : 'Agencia Shalom', agency.name],
      ['Ubicación', agency.locality],
      ['Dirección', agency.address],
    );
    if (format === 'xlsx' && agency.coordinates) {
      fields.push([
        'Geolocalización',
        `https://www.google.com/maps/search/?api=1&query=${agency.coordinates.join(',')}`,
      ]);
    }
  }
  const fallbackDate = format === 'message' ? 'no registrada' : 'No registrada';
  fields.push([
    'Fecha deseada',
    details.desiredDate ? writtenDate(details.desiredDate) : fallbackDate,
  ]);
  if (shalom && details.dni) fields.push(['DNI', details.dni]);
  if (!shalom && details.pickupSlot)
    fields.push(['Horario de recojo', details.pickupSlot]);
  for (const [label, value] of Object.entries(details.customFields ?? {})) {
    if (value.trim() && !legacyNames.has(label.trim().toLowerCase()))
      fields.push([label, value.trim()]);
  }
  if (details.note?.trim()) fields.push(['Nota', details.note.trim()]);
  return fields;
}

function quoteHeading(id: string): string {
  return `Resumen de cotización - ${id}`;
}

export function quoteMessage(
  id: string,
  lines: readonly ResolvedQuoteLine[],
  details: CoordinationDetails,
): string {
  const output = [quoteHeading(id), ''];
  for (const family of groupQuoteLines(lines)) {
    const first = family[0]!;
    const quantity = family.reduce((sum, item) => sum + item.line.quantity, 0);
    const total = family.reduce((sum, item) => sum + item.totalCents, 0);
    const hasBreakdown = family.length > 1 || first.variant !== null;
    const sharedPrice = family.every(
      (item) => item.unitPriceCents === first.unitPriceCents,
    );
    const dozen =
      first.priceTierLabel.toUpperCase() === 'DOCENA' &&
      family.every((item) => item.priceTierLabel === first.priceTierLabel);
    const unit = first.product.unitLabel;
    const count =
      quantity === 12 && dozen && unit === 'PAQUETE'
        ? '1 docena (12 paquetes)'
        : `${quantity} × ${unit}`;
    output.push(`• ${first.product.name} · ${count} · ${money(total)}`);
    if (quantity > 1 && sharedPrice) {
      output.push(
        `  ${dozen ? 'Precio de docena: ' : ''}${money(first.unitPriceCents)} c/u`,
      );
    }
    const breakdown = new Map<
      string,
      { variantId: string | null; text: string; cents: number; units: number }
    >();
    for (const item of family) {
      const { variantId, quantity: units, customization } = item.line;
      const text = customization.trim();
      const cents = item.unitPriceCents;
      const key = JSON.stringify([variantId, text, cents]);
      const row = breakdown.get(key);
      if (row) row.units += units;
      else breakdown.set(key, { variantId, text, cents, units });
    }
    for (const { variantId, text, cents, units } of breakdown.values()) {
      if (hasBreakdown) {
        const variant = findVariant(first.product, variantId);
        output.push(
          `  - ${units} × ${variant?.name ?? unit}${sharedPrice ? '' : ` · ${money(cents)} c/u`}`,
        );
      }
      if (text) output.push(`    Detalle: ${text}`);
    }
    output.push('');
  }
  const { subtotalCents, transportAndPackingCents, totalCents } = quoteAmounts(
    lines,
    details.deliveryMethod,
  );
  output.push(
    `Subtotal de productos: ${money(subtotalCents)}`,
    details.deliveryMethod === 'shalom'
      ? `Transporte y embalaje: ${money(transportAndPackingCents)}`
      : `Entrega: ${deliveryLabel(details)} (gratis)`,
    `Total: ${money(totalCents)}`,
    '',
    ...coordinationRows(details, 'message').map(
      ([label, value]) => `${label}: ${value}`,
    ),
    '',
    '¿Me confirman la disponibilidad y la fecha, por favor? ¡Gracias!',
  );
  return output.join('\n');
}

export function whatsappIntro(
  id: string,
  details: CoordinationDetails,
): string {
  const name = details.name.trim();
  const customer = name ? ` Soy ${name}.` : '';
  return `Hola, ya preparé mi cotización ${id} en Expresiones.${customer} ¿Me ayudan a confirmar stock y entrega?`;
}

export function whatsappQuoteUrl(
  phone: string,
  message: string,
): string | null {
  if (!/^\+?[\d ()-]+$/u.test(phone.trim())) return null;
  const digits = phone.replace(/[^0-9]/gu, '');
  const international = digits.length === 9 ? `51${digits}` : digits;
  if (!/^[1-9]\d{9,14}$/u.test(international)) return null;
  return `https://wa.me/${international}?text=${encodeURIComponent(message.toWellFormed())}`;
}

function lineDescription(item: ResolvedQuoteLine): string {
  const customization = item.line.customization.trim();
  return customization
    ? `${item.displayName}\n${customization}`
    : item.displayName;
}

export function quotePdfData(
  id: string,
  lines: readonly ResolvedQuoteLine[],
  details: CoordinationDetails,
  now: Date,
) {
  const { subtotalCents, transportAndPackingCents, totalCents } = quoteAmounts(
    lines,
    details.deliveryMethod,
  );
  const shalom = details.deliveryMethod === 'shalom';
  return {
    heading: quoteHeading(id),
    subtitle: `${writtenDateTime(now)} · Cotización comercial sin valor tributario`,
    headers: [
      'Descripción',
      'Unidad',
      'Cantidad',
      'Precio unitario',
      'Importe',
    ],
    rows: [
      ...lines.map((item) => [
        lineDescription(item),
        item.product.unitLabel,
        String(item.line.quantity),
        money(item.unitPriceCents),
        money(item.totalCents),
      ]),
      ['Subtotal de productos', '', '', '', money(subtotalCents)],
      [
        shalom ? 'Transporte y embalaje' : 'Entrega',
        '',
        '',
        '',
        shalom ? money(transportAndPackingCents) : 'Recojo gratis',
      ],
      ['Total', '', '', '', money(totalCents)],
    ],
    coordinationTitle: 'Coordinación',
    details: coordinationRows(details, 'pdf').map(
      ([label, value]) => [label, value || '—'] as const,
    ),
  };
}

export function quoteSpreadsheetData(
  id: string,
  lines: readonly ResolvedQuoteLine[],
  details: CoordinationDetails,
  now: Date,
): { sheetName: string; rows: readonly (readonly SpreadsheetCell[])[] } {
  const emptyRow = [null, null, null, null];
  const { subtotalCents } = quoteAmounts(lines);
  return {
    sheetName: 'Cotización',
    rows: [
      ['EXPRESIONES', null, 'Cotización', spreadsheetText(id)],
      ['Cotización de productos', null, 'Generada', writtenDateTime(now)],
      emptyRow,
      ['Producto', 'Cantidad', 'Precio unitario', 'Importe'],
      ...lines.map((item) => [
        spreadsheetText(lineDescription(item)),
        item.line.quantity,
        item.unitPriceCents / 100,
        item.totalCents / 100,
      ]),
      emptyRow,
      [null, null, 'Subtotal', subtotalCents / 100],
      emptyRow,
      emptyRow,
      ...coordinationRows(details, 'xlsx').map(([label, value]) => [
        spreadsheetText(label),
        spreadsheetText(value),
        null,
        null,
      ]),
    ],
  };
}
