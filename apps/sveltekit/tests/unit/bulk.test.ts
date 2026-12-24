import { describe, expect, it } from 'vitest';
import { bulkGoal, bulkSaved } from '../../src/lib/cart/bulk';
import { resolveQuoteLines, type PricingProduct } from '../../src/lib/domain/pricing';

const product: PricingProduct = {
  id: 'p',
  name: 'Coronita',
  unitLabel: 'unidad',
  basePriceCents: 400,
  productionPoints: 1,
  isActive: true,
  priceTiers: [
    { minQuantity: 12, unitPriceCents: 350 },
    { minQuantity: 50, unitPriceCents: 300 },
  ],
  variants: [],
};
const resolve = (quantity: number, p: PricingProduct = product, variantId: string | null = null) =>
  resolveQuoteLines([{ productId: 'p', variantId, quantity, customization: '' }], new Map([['p', p]]));
const goal = (quantity: number, p: PricingProduct = product) => bulkGoal(resolve(quantity, p)[0]!);

describe('meta de precio por mayor', () => {
  it('dice cuánto falta para el siguiente precio', () => {
    expect(goal(10)).toEqual({ missing: 2, unitPriceCents: 350, progress: 10 / 12, text: 'Te faltan 2 unidades para pagar S/ 3.50 cada una.' });
    expect(goal(11)!.text).toBe('Te falta 1 unidad para pagar S/ 3.50 cada una.');
  });
  it('de la escala 12 apunta a la de 50', () => {
    expect(goal(12)).toMatchObject({ missing: 38, unitPriceCents: 300 });
  });
  it('en la última escala lo celebra y sin escalas no dice nada', () => {
    expect(goal(50)).toMatchObject({ missing: 0, progress: 1, text: 'Ya tienes el mejor precio: S/ 3.00 cada una.' });
    expect(goal(3, { ...product, priceTiers: [] })).toBeNull();
  });
  it('usa las escalas de la variante cuando las tiene', () => {
    const v = { ...product, priceTiers: [], variants: [{ id: 'v', name: 'V', priceTiers: [{ minQuantity: 5, unitPriceCents: 380 }] }] };
    expect(bulkGoal(resolve(2, v, 'v')[0]!)!.missing).toBe(3);
  });
  it('suma lo ahorrado frente a llevar de a una', () => {
    expect(bulkSaved(resolve(11))).toBe(0);
    expect(bulkSaved(resolve(12))).toBe(50 * 12);
    expect(bulkSaved(resolve(60))).toBe(100 * 60);
  });
});
