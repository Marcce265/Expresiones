import { IDBFactory } from 'fake-indexeddb';
import { expect, test, vi } from 'vitest';
import pricing from '../../../../docs/migracion/fixtures/fase-4/cart.json';
import { fallbackCatalog } from '../../src/lib/catalog/build-snapshot';
import {
  addToDraft,
  decodeDraft,
  discardLine,
  emptyDraft,
  quoteFor,
  reviewDraft,
  reviseQuantity,
  type CartDraft,
} from '../../src/lib/cart/draft';
import { createCartRepository } from '../../src/lib/cart/repository';
import { CART_BADGE_KEY, CART_DRAFT_KEY } from '../../src/lib/cart/keys';
import { CART_STORAGE_KEY, serializeCart } from '../../src/lib/domain/cart';
import type { PricingProduct, QuoteLine } from '../../src/lib/domain/pricing';

const family = (pricing.products as PricingProduct[]).find(
  ({ id }) => id === 'familia-qa',
)!;
const model = {
  ...family,
  variants: family.variants.map((variant) => ({ ...variant, isActive: true })),
};
const red = {
  productId: model.id,
  variantId: 'rojo',
  quantity: 1,
  customization: '',
};
const blue = { ...red, variantId: 'azul' };
const map = (...products: PricingProduct[]) =>
  new Map(products.map((item) => [item.id, item]));
const add = (draft: CartDraft, line: QuoteLine = red) =>
  addToDraft(draft, model, line);

function persistentStorage(values = new Map<string, string>()) {
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

test('recalcula agrupación y aplica las fronteras con el motor de precios', () => {
  const read = add(add(emptyDraft, { ...red, quantity: 5 }), {
    ...blue,
    quantity: 7,
  });
  const calc = quoteFor(read);
  expect(calc.resolved.map(({ tierQuantity }) => tierQuantity)).toEqual([
    12, 12,
  ]);
  expect(calc.total).toBe(
    calc.resolved.reduce(
      (total, line) => total + line.unitPriceCents * line.line.quantity,
      0,
    ),
  );
  expect(read.products[0]!.variants).toHaveLength(2);
  const edited = reviseQuantity(read, read.lines[0]!, 6);
  expect(reviseQuantity(edited, read.lines[0]!, 8)).toBe(edited);
  expect(reviseQuantity(edited, edited.lines[0]!, 0).lines).toEqual([
    read.lines[1],
  ]);
  expect(
    discardLine(read, read.lines[0]!).products[0]!.variants.map(({ id }) => id),
  ).toEqual(['azul']);
  expect(add(emptyDraft, { ...red, variantId: null })).toBe(emptyDraft);
});

test('conserva la cotización anterior hasta aceptar el nuevo precio o retirar una variante', () => {
  const draft = add(add(emptyDraft), blue);
  const before = quoteFor(draft).total;
  const changed = {
    ...model,
    variants: model.variants.map((variant) =>
      variant.id === 'rojo'
        ? { ...variant, priceOverrideCents: 11111, stock: 0 }
        : variant,
    ),
  };
  const review = reviewDraft(draft, map(changed));
  expect(review.changes.map(({ type }) => type)).toEqual(['stock', 'price']);
  expect(review.changes.find(({ type }) => type === 'price')?.next).toBe(11111);
  expect(quoteFor(draft).total).toBe(before);
  expect(quoteFor(review.proposed).total).not.toBe(before);
  expect(reviewDraft(draft, map(model)).changes).toEqual([]);
  const removed = reviewDraft(
    draft,
    map({
      ...model,
      variants: model.variants.filter(({ id }) => id !== 'rojo'),
    }),
  );
  expect(removed.changes.map(({ type }) => type)).toContain('unavailable');
  expect(removed.proposed.lines).toEqual([blue]);
  expect(reviewDraft(draft, map()).proposed.lines).toEqual([]);
});

test('recupera Flutter y datos corruptos sin usar un total persistido', () => {
  const legacy = serializeCart([red]);
  for (const raw of [null, 'inválido', '{"version":4}']) {
    const restored = decodeDraft(raw, legacy);
    expect(restored.lines).toEqual([red]);
    expect(quoteFor(restored).total).toBeNull();
    expect(reviewDraft(restored, map(model)).changes[0]?.type).toBe('restored');
  }
  const cart = add(emptyDraft);
  const raw = JSON.stringify({
    ...cart,
    total: 3,
    products: [...cart.products, { id: model.id, basePriceCents: -1 }],
  });
  expect(quoteFor(decodeDraft(raw, null))).toEqual(quoteFor(cart));
  expect(
    decodeDraft(
      JSON.stringify({
        ...cart,
        products: [{ ...cart.products[0], priceTiers: [null] }],
      }),
      null,
    ).products,
  ).toEqual([]);
});

test('propone migrar un alias antiguo sin perder la línea antes de confirmar', () => {
  const ribbon = fallbackCatalog.products!.find(
    ({ id }) => id === 'cinta-satinada-100m',
  )!;
  const old = {
    productId: ribbon.id,
    variantId: 'catalogo-062',
    quantity: 2,
    customization: 'QA',
  };
  const withdrawn = { ...old, variantId: 'catalogo-999' };
  const legacy = decodeDraft(null, serializeCart([old, withdrawn]));
  const proposed = reviewDraft(legacy, map(ribbon));
  expect(legacy.lines).toEqual([old, withdrawn]);
  expect(proposed.proposed.lines).toEqual([{ ...old, variantId: 'satin-01' }]);
  expect(proposed.changes.map(({ type }) => type)).toEqual([
    'unavailable',
    'restored',
  ]);
});

test('IndexedDB aplica dos escrituras simultáneas y sobrevive al cierre del consumidor', async () => {
  const factory = new IDBFactory();
  const storage = persistentStorage(
    new Map([[CART_STORAGE_KEY, serializeCart([red])]]),
  );
  const shared = vi.fn();
  const device = { indexed: factory, storage: () => storage };
  const first = createCartRepository(device, shared);
  const second = createCartRepository(device, shared);
  await Promise.all([first.refresh(), second.refresh()]);
  expect(first.state.get().draft.lines).toEqual([red]);
  await Promise.all([
    first.apply((draft) => add(draft)),
    second.apply((draft) => add(draft, blue)),
  ]);
  const reopened = createCartRepository(device);
  await reopened.refresh();
  expect(reopened.state.get().draft.lines).toEqual([
    { ...red, quantity: 2 },
    blue,
  ]);
  expect(storage.getItem(CART_BADGE_KEY)).toBe('3');
  expect(shared).toHaveBeenCalledTimes(2);
  expect(await reopened.apply((draft) => draft)).toBe(false);
  await first.apply(() => emptyDraft);
  await second.refresh();
  expect(second.state.get().draft.lines).toEqual([]);
});

test.each(['bloqueado', 'lleno'])(
  'el carrito funciona con localStorage %s',
  async (failure) => {
    const factory = new IDBFactory();
    const storage = persistentStorage();
    const deny = () => {
      throw new DOMException('No disponible', 'QuotaExceededError');
    };
    if (failure === 'lleno') storage.setItem = deny;
    const device = {
      indexed: factory,
      storage: failure === 'lleno' ? () => storage : deny,
    };
    const repository = createCartRepository(device);
    expect(await repository.apply((draft) => add(draft))).toBe(true);
    const reopened = createCartRepository(device);
    await reopened.refresh();
    expect(reopened.state.get()).toMatchObject({
      draft: { lines: [red] },
      persistence: 'disk',
    });
  },
);

test('sin persistencia conserva los cambios en memoria y avisa al consumidor', async () => {
  const deny = () => {
    throw new DOMException('No disponible', 'SecurityError');
  };
  const repository = createCartRepository({ storage: deny });
  const extras: QuoteLine = { ...red, customization: 'QA' };
  await Promise.all([
    repository.apply((draft) => add(draft, red)),
    repository.apply((draft) => add(draft, extras)),
  ]);
  await repository.refresh();
  expect(repository.state.get()).toMatchObject({
    draft: { lines: [red, extras] },
    persistence: 'memory',
  });
});

test('usa almacenamiento local con bloqueo si IndexedDB falta', async () => {
  const storage = persistentStorage();
  const useLock = vi.fn((_name: string, callback: () => unknown) =>
    Promise.resolve().then(callback),
  );
  const device = {
    storage: () => storage,
    locks: { request: useLock as unknown as LockManager['request'] },
  };
  const repository = createCartRepository(device);
  await repository.apply((draft) => add(draft));
  const reopened = createCartRepository(device);
  await reopened.refresh();
  expect(useLock).toHaveBeenCalledTimes(2);
  expect(storage.getItem(CART_DRAFT_KEY)).not.toBeNull();
  expect(reopened.state.get().draft.lines).toEqual([red]);
});
