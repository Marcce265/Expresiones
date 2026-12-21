import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { adaptSnapshot } from '../../src/lib/catalog/adapter';
import type { StorefrontSnapshot } from '../../src/lib/catalog/types';
import {
  groupQuoteLines,
  resolveQuoteLines,
  type PricingProduct,
  type PricingVariant,
} from '../../src/lib/domain/pricing';
import { quoteMessage } from '../../src/lib/domain/quote';

const tiers = [
  { minQuantity: 1, unitPriceCents: 500 },
  { minQuantity: 10, unitPriceCents: 400 },
];

function variant(id: string, extra: Partial<PricingVariant> = {}): PricingVariant {
  return { id, name: id.toUpperCase(), priceTiers: [], ...extra };
}

function product(variants: PricingVariant[], unitLabel = 'PAQUETE'): PricingProduct {
  return {
    id: 'fam',
    name: 'FAMILIA',
    unitLabel,
    basePriceCents: 500,
    productionPoints: 0,
    isActive: true,
    priceTiers: tiers,
    variants,
  };
}

const line = (variantId: string, quantity: number) => ({
  productId: 'fam',
  variantId,
  quantity,
  customization: '',
});

function resolve(p: PricingProduct, lines: ReturnType<typeof line>[]) {
  return resolveQuoteLines(lines, new Map([[p.id, p]]));
}

describe('unidad de venta por variante (paridad con app_private.price_quote)', () => {
  it('la variante que hereda usa la unidad y el grupo del producto', () => {
    const p = product([variant('a'), variant('b')]);
    const rows = resolve(p, [line('a', 6), line('b', 4)]);
    expect(rows.map((r) => r.product.unitLabel)).toEqual(['PAQUETE', 'PAQUETE']);
    expect(rows.map((r) => r.tierQuantity)).toEqual([10, 10]);
    expect(rows.map((r) => r.unitPriceCents)).toEqual([400, 400]);
  });

  it('una variante con unidad distinta cuenta aparte para el precio por mayor', () => {
    const p = product([variant('a'), variant('k', { unitLabel: 'KILO' })]);
    const rows = resolve(p, [line('a', 6), line('k', 4)]);
    expect(rows.map((r) => r.tierQuantity)).toEqual([6, 4]);
    expect(rows.map((r) => r.unitPriceCents)).toEqual([500, 500]);
    expect(rows[1]!.product.unitLabel).toBe('KILO');
    expect(rows[1]!.priceTierLabel).toBe('Desde 1');
    expect(groupQuoteLines(rows)).toHaveLength(2);
  });

  it('dos variantes con la misma unidad propia suman entre sí, no con el producto', () => {
    const p = product([
      variant('a'),
      variant('k1', { unitLabel: 'KILO' }),
      variant('k2', { unitLabel: 'kilo' }),
    ]);
    const rows = resolve(p, [line('a', 9), line('k1', 6), line('k2', 4)]);
    expect(rows.map((r) => r.tierQuantity)).toEqual([9, 10, 10]);
    expect(rows.map((r) => r.unitPriceCents)).toEqual([500, 400, 400]);
  });

  it('la misma unidad escrita en minúsculas sí suma con las demás', () => {
    const p = product([variant('a'), variant('b', { unitLabel: ' paquete ' })]);
    const rows = resolve(p, [line('a', 6), line('b', 4)]);
    expect(rows.map((r) => r.tierQuantity)).toEqual([10, 10]);
    expect(rows[1]!.product.unitLabel).toBe('PAQUETE');
  });

  it('la variante con escalas propias conserva su propio grupo', () => {
    const own = [{ minQuantity: 1, unitPriceCents: 300 }, { minQuantity: 5, unitPriceCents: 250 }];
    const p = product([
      variant('a'),
      variant('t', { unitLabel: 'KILO', priceTiers: own }),
    ]);
    const rows = resolve(p, [line('a', 6), line('t', 5)]);
    expect(rows.map((r) => r.tierQuantity)).toEqual([6, 5]);
    expect(rows[1]!.unitPriceCents).toBe(250);
    expect(rows[1]!.product.unitLabel).toBe('KILO');
  });

  it('con presentaciones la unidad de la variante no aplica', () => {
    const p: PricingProduct = {
      ...product([variant('a', { unitLabel: 'KILO' })]),
      presentations: [{ key: 'pack-100', label: 'PAQUETE 100', priceCents: 1500 }],
    };
    const rows = resolve(p, [line('a--pack-100', 2)]);
    expect(rows[0]!.product.unitLabel).toBe('PAQUETE 100');
  });

  it('el mensaje de WhatsApp muestra la unidad de la variante', () => {
    const p = product([variant('a'), variant('k', { unitLabel: 'KILO' })]);
    const rows = resolve(p, [line('a', 2), line('k', 3)]);
    const text = quoteMessage('EXP-1', rows, {
      name: 'Ana',
      phone: '999999999',
      deliveryMethod: 'pickup',
      desiredDate: null,
      customFields: {},
    });
    expect(text).toContain('2 × PAQUETE');
    expect(text).toContain('3 × KILO');
  });
});

describe('adaptador del catálogo', () => {
  it('lleva variants.sale_unit a la variante como unitLabel en mayúsculas', () => {
    const snapshot = structuredClone(fixture) as unknown as StorefrontSnapshot;
    snapshot.variants[0]!.sale_unit = ' kilo ';
    snapshot.variants[1]!.sale_unit = null;
    const catalog = adaptSnapshot(snapshot, { supabaseUrl: 'https://x.supabase.co' });
    const all = catalog.products.flatMap((item) => item.variants);
    expect(all.some((item) => item.unitLabel === 'KILO')).toBe(true);
    expect(all.every((item) => item.unitLabel === null || item.unitLabel === 'KILO')).toBe(true);
  });
});
