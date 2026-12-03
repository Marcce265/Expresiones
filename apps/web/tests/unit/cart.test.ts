import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import fixture from '../../../../docs/migracion/fixtures/fase-4/cart.json';
import {
  addCartLine,
  cartLineKey,
  cartQuantity,
  CART_STORAGE_KEY,
  deserializeCart,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  readCart,
  reconcileCart,
  removeCartLine,
  serializeCart,
  updateCartQuantity,
  writeCart,
} from '../../src/lib/domain/cart';
import type { PricingProduct, QuoteLine } from '../../src/lib/domain/pricing';

const products = new Map(
  (fixture.products as PricingProduct[]).map((product) => [
    product.id,
    product,
  ]),
);
const family = products.get('familia-qa')!;

function makeLine(fields: Partial<QuoteLine> = {}): QuoteLine {
  return {
    productId: family.id,
    variantId: null,
    quantity: 1,
    customization: '',
    ...fields,
  };
}

function snapshot(lines: readonly QuoteLine[]) {
  return {
    lines,
    lineKeys: lines.map(cartLineKey),
    quantity: cartQuantity(lines),
    storageValue: serializeCart(lines),
  };
}

type CartMutation = (
  | {
      type: 'add';
      productId: string;
      variantId: string | null;
      quantity: number;
      customization: string;
      added: boolean;
    }
  | { type: 'update'; line: QuoteLine; quantity: number }
) & { result: ReturnType<typeof snapshot> };

describe('paridad de carrito con AppStore de Flutter', () => {
  it('restaura y concilia el carrito antiguo con la misma clave y valor JSON de Web', () => {
    expect(CART_STORAGE_KEY).toBe(fixture.storageKey);
    const stored = deserializeCart(fixture.restore.inputStorageValue);
    const reconciled = reconcileCart(stored, products);
    expect(snapshot(reconciled)).toEqual(fixture.restore.result);
    expect(deserializeCart(serializeCart(reconciled))).toEqual(reconciled);
    expect(reconcileCart(reconciled, products)).toEqual(reconciled);
  });

  it('repite cada paso de agregar y editar y compara todos los datos persistidos', () => {
    let lines: readonly QuoteLine[] = [];
    for (const mutation of fixture.mutations as CartMutation[]) {
      if (mutation.type === 'add') {
        const previous = lines;
        lines = addCartLine(lines, products.get(mutation.productId)!, mutation);
        expect(lines !== previous).toBe(mutation.added);
      } else {
        lines = updateCartQuantity(
          lines,
          mutation.line,
          products.get(mutation.line.productId)!,
          mutation.quantity,
        );
      }
      expect(snapshot(lines)).toEqual(mutation.result);
    }
  });
});

describe('límites y persistencia local del carrito', () => {
  it('rechaza la línea 41 y permite incrementar una línea existente hasta 500 unidades', () => {
    const full = Array.from({ length: MAX_CART_LINES }, (_, index) =>
      makeLine({ customization: `${index}` }),
    );
    expect(full).toHaveLength(40);
    expect(addCartLine(full, family, { customization: '41' })).toBe(full);
    const updated = addCartLine(full, family, {
      quantity: 500,
      customization: '0',
    });
    expect(updated).toHaveLength(40);
    expect(updated[0]?.quantity).toBe(500);
    expect(updated[1]).toBe(full[1]);
    expect(addCartLine(updated, family, { customization: '0' })).toBe(updated);
  });

  it('rechaza los cambios inválidos y permite disminuir las líneas agotadas', () => {
    const lines = [makeLine({ quantity: 3 }), makeLine({ variantId: 'rojo' })];
    const selected = lines[0]!;
    const unavailable: PricingProduct = {
      ...family,
      stockStatus: 'out_of_stock',
    };
    expect(addCartLine(lines, family, { quantity: NaN })).toBe(lines);
    expect(addCartLine(lines, family, { quantity: 1.25 })).toBe(lines);
    expect(addCartLine([], family)).toEqual([makeLine()]);
    expect(updateCartQuantity(lines, selected, family, Infinity)).toBe(lines);
    expect(
      updateCartQuantity(lines, selected, { ...family, id: 'equivocada' }, 5),
    ).toBe(lines);
    expect(
      updateCartQuantity(
        lines,
        makeLine({ customization: 'no existe' }),
        family,
        5,
      ),
    ).toBe(lines);
    expect(updateCartQuantity(lines, selected, unavailable, 5)).toBe(lines);
    expect(updateCartQuantity(lines, selected, unavailable, 2)).toEqual([
      makeLine({ quantity: 2 }),
      lines[1],
    ]);
    expect(removeCartLine(lines, selected)).toEqual([lines[1]]);
  });

  it('impone los límites también al recuperar y agrupar líneas históricas', () => {
    const source = Array.from({ length: 42 }, (_, index) =>
      makeLine({ quantity: 900, customization: `${index}` }),
    );
    const updated = makeLine({ quantity: 2, customization: ' 0 ' });
    const oversized = [...source, updated];
    const restored = deserializeCart(serializeCart(oversized));
    expect(restored).toHaveLength(40);
    expect(restored[0]).toEqual(updated);
    expect(restored[1]?.quantity).toBe(500);
    const reconciled = reconcileCart(oversized, products);
    expect(reconciled).toHaveLength(40);
    expect(reconciled[0]).toEqual({ ...updated, quantity: 500 });
  });

  it('aplica los valores por defecto del JSON de Flutter y trunca fracciones', () => {
    const items = [
      null,
      [],
      7,
      {},
      { productId: null },
      { productId: 'a', quantity: -1 },
      { productId: 'a' },
      { productId: 'b', variantId: null, quantity: null, customization: null },
      { productId: 'c', variantId: 'd', quantity: 2.99, customization: 'QA' },
    ];
    expect(deserializeCart(JSON.stringify(JSON.stringify(items)))).toEqual([
      makeLine({ productId: 'a' }),
      makeLine({ productId: 'b' }),
      makeLine({
        productId: 'c',
        variantId: 'd',
        quantity: 2,
        customization: 'QA',
      }),
    ]);
  });

  it.each([
    null,
    'no-JSON',
    '[]',
    '"{}"',
    JSON.stringify('[{"productId":"a","quantity":1e1000}]'),
    ...[
      { productId: 3 },
      { variantId: 3 },
      { quantity: '2' },
      { customization: 3 },
    ].map((bad) =>
      JSON.stringify(JSON.stringify([makeLine(), { productId: 'a', ...bad }])),
    ),
  ])('tolera entradas corruptas %s sin restaurar datos incompletos', (raw) => {
    expect(deserializeCart(raw)).toEqual([]);
  });

  it('mantiene la lectura y el borrado interoperables y recupera si el navegador bloquea Storage', () => {
    const items = new Map<string, string>([['otra-preferencia', 'conservada']]);
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    };
    const lines = [makeLine()];
    expect(readCart(storage)).toEqual([]);
    expect(writeCart(storage, lines)).toBe(true);
    expect(readCart(storage)).toEqual(lines);
    expect(writeCart(storage, [])).toBe(true);
    expect(items).toEqual(new Map([['otra-preferencia', 'conservada']]));
    const denied = () => {
      throw new DOMException('Storage desactivado', 'SecurityError');
    };
    const blockedStorage = {
      getItem: denied,
      setItem: denied,
      removeItem: denied,
    };
    expect(readCart(blockedStorage)).toEqual([]);
    expect(writeCart(blockedStorage, lines)).toBe(false);
  });

  it('respeta los límites, conserva cantidades y reconstruye carritos para cualquier secuencia de altas', () => {
    const operation = fc.record({
      quantity: fc.integer({ min: -1000, max: 1000 }),
      personalization: fc.integer({ min: 0, max: 50 }),
      variantId: fc.constantFrom(null, 'rojo', 'azul'),
    });
    fc.assert(
      fc.property(fc.array(operation, { maxLength: 120 }), (operations) => {
        let lines: readonly QuoteLine[] = [];
        const expected = new Map<string, number>();
        for (const { quantity, personalization, variantId } of operations) {
          const customization = `Rosa ñ ${personalization}`;
          const key = `${family.id}::${variantId ?? ''}::${customization}`;
          if (expected.has(key) || expected.size < MAX_CART_LINES) {
            expected.set(
              key,
              Math.min(
                MAX_LINE_QUANTITY,
                (expected.get(key) ?? 0) + Math.max(1, quantity),
              ),
            );
          }
          lines = addCartLine(lines, family, {
            quantity,
            variantId,
            customization,
          });
        }
        expect(lines.length).toBeLessThanOrEqual(MAX_CART_LINES);
        expect(
          new Map(lines.map((line) => [cartLineKey(line), line.quantity])),
        ).toEqual(expected);
        expect(deserializeCart(serializeCart(lines))).toEqual(lines);
        expect(reconcileCart(lines, products)).toEqual(lines);
        expect(cartQuantity(lines)).toBe(
          [...expected.values()].reduce((total, units) => total + units, 0),
        );
      }),
      { seed: 20261201, numRuns: 150 },
    );
  });
});
