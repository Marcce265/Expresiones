import { describe, expect, it } from 'vitest';
import { bulkHint } from '../../src/lib/cart/bulk';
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
const hint = (quantity: number, p: PricingProduct = product) =>
  bulkHint(resolveQuoteLines([{ productId: 'p', variantId: null, quantity, customization: '' }], new Map([['p', p]]))[0]!);

describe('bulkHint', () => {
  it('avisa de la siguiente escala', () => {
    const h = hint(10)!;
    expect(h.missing).toBe(2);
    expect(h.unitPriceCents).toBe(350);
    expect(h.savingsCents).toBe(50 * 12);
    expect(h.text).toBe('Agrega 2 más y paga S/ 3.50 c/u (ahorras S/ 6.00)');
  });
  it('de la escala 12 apunta a la de 50', () => {
    expect(hint(12)!.missing).toBe(38);
    expect(hint(12)!.unitPriceCents).toBe(300);
  });
  it('sin aviso en la última escala o sin escalas', () => {
    expect(hint(50)).toBeNull();
    expect(hint(3, { ...product, priceTiers: [] })).toBeNull();
  });
  it('usa las escalas de la variante cuando las tiene', () => {
    const v = { ...product, priceTiers: [], variants: [{ id: 'v', name: 'V', priceTiers: [{ minQuantity: 5, unitPriceCents: 380 }] }] };
    const [line] = resolveQuoteLines([{ productId: 'p', variantId: 'v', quantity: 2, customization: '' }], new Map([['p', v]]));
    expect(bulkHint(line!)!.missing).toBe(3);
  });
});
