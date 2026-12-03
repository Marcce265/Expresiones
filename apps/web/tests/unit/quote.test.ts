import { describe, expect, it } from 'vitest';
import reference from '../../../../docs/migracion/fixtures/fase-4/quote.json';
import { parseCivilDate } from '../../src/lib/domain/capacity';
import {
  resolveQuoteLines,
  toCents,
  type PricingProduct,
} from '../../src/lib/domain/pricing';
import {
  deliveryLabel,
  quoteId,
  quoteMessage,
  quotePdfData,
  quoteSpreadsheetData,
  whatsappIntro,
  whatsappQuoteUrl,
  type CoordinationDetails,
} from '../../src/lib/domain/quote';

const products = new Map<string, PricingProduct>(
  reference.products.map((product) => [
    product.id,
    {
      ...product,
      basePriceCents: toCents(product.basePrice),
      stockStatus: 'check_availability',
      priceTiers: product.priceTiers.map((tier) => ({
        ...tier,
        unitPriceCents: toCents(tier.unitPrice),
      })),
      variants: product.variants.map((variant) => ({
        ...variant,
        stockStatus: 'check_availability',
        priceOverrideCents:
          variant.priceOverride === undefined
            ? null
            : toCents(variant.priceOverride),
        priceTiers: variant.priceTiers.map((tier) => ({
          ...tier,
          unitPriceCents: toCents(tier.unitPrice),
        })),
      })),
    },
  ]),
);
const now = new Date(reference.instant);

describe('paridad con las cotizaciones generadas por Flutter', () => {
  it.each(reference.cases.map((fixture, index) => ({ ...fixture, index })))(
    'coteja mensaje, PDF y cada celda de XLSX de la cotización $index',
    ({ id, details: raw, lines, message, intro, spreadsheet, pdfText }) => {
      const details: CoordinationDetails = {
        name: raw.name,
        phone: raw.phone,
        destination: raw.destination,
        deliveryMethod: raw.deliveryMethod === 'shalom' ? 'shalom' : 'pickup',
        desiredDate: parseCivilDate(raw.desiredDate),
        note: raw.note,
        customFields: raw.customFields,
        ...(raw.agency
          ? {
              agency: {
                id: raw.agency.id,
                name: raw.agency.name,
                locality: raw.agency.locality,
                address: raw.agency.address,
                ...(raw.agency.coordinates
                  ? {
                      coordinates: [
                        raw.agency.coordinates[0]!,
                        raw.agency.coordinates[1]!,
                      ] as const,
                    }
                  : {}),
              },
            }
          : {}),
      };
      const resolved = resolveQuoteLines(lines, products);
      expect(quoteId(now)).toBe(id);
      expect(quoteMessage(id, resolved, details)).toBe(message);
      expect(whatsappIntro(id, details)).toBe(intro);
      expect(quoteSpreadsheetData(id, resolved, details, now)).toEqual(
        spreadsheet,
      );
      const pdf = quotePdfData(id, resolved, details, now);
      const expectedPdf = [
        'Página 1 de 1',
        pdf.heading,
        pdf.subtitle,
        ...pdf.headers,
        ...pdf.rows.flat(),
        pdf.coordinationTitle,
        ...pdf.details.flat(),
      ]
        .join(' ')
        .replace(/\s+/gu, ' ');
      expect(expectedPdf).toBe(pdfText);
    },
  );

  it('construye enlaces HTTPS con el texto completo y valida el teléfono comercial', () => {
    const message = 'S/ 7.50 & detalle: 🎁';
    for (const phone of ['+51 (900) 000-123', '900000123']) {
      const url = new URL(whatsappQuoteUrl(phone, message)!);
      expect(url.origin).toBe('https://wa.me');
      expect(url.pathname).toBe('/51900000123');
      expect(url.searchParams.get('text')).toBe(message);
    }
    expect(whatsappQuoteUrl('javascript:51900000123', '')).toBeNull();
    expect(whatsappQuoteUrl('+51 123', '')).toBeNull();
    expect(whatsappQuoteUrl('+1 800 555 0199', '\uD800')).toContain(
      'text=%EF%BF%BD',
    );
  });

  it('usa el nombre genérico de Shalom y prepara celdas de fórmula como texto', () => {
    const details: CoordinationDetails = {
      name: '@A',
      phone: '900000123',
      desiredDate: null,
      deliveryMethod: 'shalom',
      customFields: { '+prueba': ' =2+3' },
      note: '|nota',
    };
    expect(deliveryLabel(details)).toBe('Envío por Shalom');
    expect(
      quoteSpreadsheetData('COT', [], details, now).rows.slice(-2),
    ).toEqual([
      ["'+prueba", "'=2+3", null, null],
      ['Nota', "'|nota", null, null],
    ]);
    expect(quoteMessage('COT', [], { ...details, customFields: {} })).toContain(
      'Fecha deseada: no registrada',
    );
    expect(
      quoteMessage('COT', [], {
        name: '',
        phone: '',
        deliveryMethod: 'pickup',
        desiredDate: null,
      }),
    ).toContain('Recojo en Huancayo (gratis)');
  });

  it('muestra variante y cotización por unidad aun cuando sus etiquetas de tramo difieren', () => {
    const lines = resolveQuoteLines(
      [
        {
          productId: 'papel-qa',
          variantId: 'azul',
          quantity: 1,
          customization: '',
        },
      ],
      products,
    );
    const details = {
      name: '',
      phone: '',
      deliveryMethod: 'pickup',
      desiredDate: null,
    } as const;
    expect(quoteMessage('COT', lines, details)).toContain('  - 1 × AZUL');
    const multiple = resolveQuoteLines(
      [
        {
          productId: 'papel-qa',
          variantId: 'azul',
          quantity: 12,
          customization: '',
        },
        {
          productId: 'papel-qa',
          variantId: 'crema',
          quantity: 2,
          customization: '',
        },
      ],
      products,
    );
    expect(quoteMessage('COT', multiple, details)).not.toContain(
      'Precio de docena',
    );
  });
});
