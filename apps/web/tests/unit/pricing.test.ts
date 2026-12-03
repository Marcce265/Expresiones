import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import fixture from '../../../../docs/migracion/fixtures/fase-4/pricing.json';
import {
  canRequest,
  findVariant,
  groupQuoteLines,
  quoteAmounts,
  resolveQuoteLines,
  sharesQuoteUnitPrice,
  toCents,
  unitPriceFor,
  type PricingProduct,
  type ResolvedQuoteLine,
} from '../../src/lib/domain/pricing';

const products = new Map(
  (fixture.products as PricingProduct[]).map((product) => [
    product.id,
    product,
  ]),
);
const sample = products.get('familia-qa')!;

function lineFixture({ product, variant, ...line }: ResolvedQuoteLine) {
  return { ...line, productId: product.id, variantId: variant?.id ?? null };
}

describe('paridad de precios con Dart', () => {
  it.each(fixture.probes)(
    'calcula $productId/$variantId para $quantity unidades',
    (probe) => {
      expect(
        unitPriceFor(
          products.get(probe.productId)!,
          probe.quantity,
          probe.variantId,
        ),
      ).toBe(probe.unitPriceCents);
    },
  );

  it.each(fixture.scenarios)('resuelve $name campo por campo', (scenario) => {
    const resolved = resolveQuoteLines(scenario.input, products);
    const groups = groupQuoteLines(resolved);
    expect(resolved.map(lineFixture)).toEqual(scenario.resolved);
    expect(groups.map((group) => group.map(lineFixture))).toEqual(
      scenario.groups,
    );
    expect(groups.map(sharesQuoteUnitPrice)).toEqual(scenario.sharedPrices);
    expect(quoteAmounts(resolved)).toEqual(scenario.amounts.withoutDelivery);
    expect(quoteAmounts(resolved, 'pickup')).toEqual(scenario.amounts.pickup);
    expect(quoteAmounts(resolved, 'shalom')).toEqual(scenario.amounts.shalom);
  });
});

describe('precios y disponibilidad en centavos', () => {
  it.each([
    ['1', 100],
    ['0.01', 1],
    [0.29, 29],
    [' 012.50  ', 1250],
    ['2.1', 210],
    [1e9, 100_000_000_000],
  ] as const)('convierte %s a %i céntimos exactos', (input, cents) => {
    expect(toCents(input)).toBe(cents);
  });

  it.each([
    NaN,
    Infinity,
    -1,
    1.001,
    '',
    '1,20',
    '1e2',
    '1000000000.01',
    '100000000000000000000',
  ])('rechaza %s', (input) => {
    expect(() => toCents(input)).toThrow(RangeError);
  });

  it('elige el umbral aplicable más alto y preserva un precio de cero', () => {
    const product: PricingProduct = {
      ...sample,
      priceTiers: [
        { minQuantity: 12, unitPriceCents: 250 },
        { minQuantity: 2, unitPriceCents: 300 },
        { minQuantity: 12, unitPriceCents: 0 },
      ],
    };
    expect(unitPriceFor(product, 12)).toBe(0);
    expect(unitPriceFor(product, 6)).toBe(300);
    expect(unitPriceFor(product, 1)).toBe(333);
  });

  it('aplica inventario de variante o familia y rechaza selecciones inválidas', () => {
    const product: PricingProduct = {
      ...sample,
      stock: 2,
      variants: [
        {
          id: 'agotada',
          name: 'Agotada',
          priceTiers: [],
          stockStatus: 'out_of_stock',
        },
        { id: 'inactiva', name: 'Inactiva', isActive: false, priceTiers: [] },
        {
          id: 'propia',
          name: 'Propia',
          priceTiers: [],
          stock: 3,
          stockStatus: 'low_stock',
        },
        { id: 'heredada', name: 'Heredada', priceTiers: [] },
      ],
    };
    expect(canRequest(product, 1)).toBe(true);
    expect(canRequest(product, 3)).toBe(false);
    expect(canRequest(product, 0)).toBe(false);
    expect(canRequest(product, 1.1)).toBe(false);
    expect(canRequest({ ...product, isActive: false }, 1)).toBe(false);
    expect(canRequest(product, 1, 'inexistente')).toBe(false);
    expect(canRequest(product, 1, 'agotada')).toBe(false);
    expect(canRequest(product, 1, 'inactiva')).toBe(false);
    expect(canRequest(product, 3, 'propia')).toBe(true);
    expect(canRequest(product, 3, 'heredada')).toBe(false);
    expect(
      canRequest({ ...product, stockStatus: 'out_of_stock' }, 1, 'heredada'),
    ).toBe(false);
    expect(canRequest({ ...product, stock: null }, 500)).toBe(true);
    expect(findVariant(product, '')).toBeNull();
  });

  it('conserva el orden de familias y reconoce diferencias de etiqueta y de monto', () => {
    const product: PricingProduct = {
      ...sample,
      id: 'sin-sku',
      sku: null,
      priceTiers: [],
      variants: [],
    };
    const line = {
      productId: product.id,
      variantId: null,
      quantity: 1,
      customization: '',
    };
    const [first] = resolveQuoteLines([line], new Map([[product.id, product]]));
    expect(first).toMatchObject({ code: null, priceTierLabel: 'Por UNIDAD' });
    expect(sharesQuoteUnitPrice([])).toBe(true);
    expect(sharesQuoteUnitPrice([first!, first!])).toBe(true);
    expect(
      sharesQuoteUnitPrice([
        first!,
        { ...first!, appliedPriceTierLabel: 'MAYOREO' },
      ]),
    ).toBe(false);
    expect(
      sharesQuoteUnitPrice([first!, { ...first!, unitPriceCents: 150 }]),
    ).toBe(false);
  });

  it('conserva todos los centavos en conversiones, repartos de familia y subtotales', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000_000_000 }),
        fc.array(fc.integer({ min: 1, max: 500 }), {
          minLength: 1,
          maxLength: 40,
        }),
        (cents, quantities) => {
          expect(
            toCents(
              `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`,
            ),
          ).toBe(cents);
          const threshold = 12;
          const product: PricingProduct = {
            ...sample,
            basePriceCents: cents,
            priceTiers: [
              { minQuantity: threshold, unitPriceCents: Math.floor(cents / 2) },
            ],
            variants: [],
          };
          const lines = quantities.map((quantity, index) => ({
            productId: product.id,
            variantId: null,
            quantity,
            customization: `Línea ${index}`,
          }));
          const resolved = resolveQuoteLines(
            lines,
            new Map([[product.id, product]]),
          );
          const totalQuantity = quantities.reduce(
            (sum, quantity) => sum + quantity,
            0,
          );
          const price =
            totalQuantity >= threshold ? Math.floor(cents / 2) : cents;
          for (const item of resolved) {
            expect(item.tierQuantity).toBe(totalQuantity);
            expect(item.unitPriceCents).toBe(price);
            expect(item.totalCents).toBe(item.line.quantity * price);
          }
          expect(quoteAmounts(resolved).subtotalCents).toBe(
            totalQuantity * price,
          );
        },
      ),
      { seed: 20261201, numRuns: 160 },
    );
  });
});
