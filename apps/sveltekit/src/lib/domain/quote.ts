import { limaDateTime, type CivilDate } from './capacity';
import {
  findVariant,
  groupQuoteLines,
  quoteAmounts,
  type QuoteDeliveryMethod,
  type ResolvedQuoteLine,
} from './pricing';
import type { ShalomCost } from './shipping.ts';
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
    /** Qué tamaño de paquete recibe, en palabras; ayuda a la dueña a no mandar algo que no aceptan. */
    readonly limit?: string;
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
    if (agency.limit) fields.push(['Tamaño', agency.limit]);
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
  verificationCode?: string,
  shalomCost?: ShalomCost,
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
    shalomCost,
  );
  output.push(
    `Subtotal de productos: ${money(subtotalCents)}`,
    details.deliveryMethod === 'shalom'
      ? `Transporte y embalaje: ${transportAndPackingCents === 0 && lines.length > 0 ? 'gratis' : money(transportAndPackingCents)}`
      : `Entrega: ${deliveryLabel(details)} (gratis)`,
    `Total: ${money(totalCents)}`,
    '',
    ...coordinationRows(details, 'message').map(
      ([label, value]) => `${label}: ${value}`,
    ),
    '',
    ...(verificationCode ? [`Código de verificación: ${verificationCode}`, ''] : []),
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
