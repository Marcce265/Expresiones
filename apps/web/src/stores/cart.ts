import { addToDraft } from '../lib/cart/draft';
import { CART_DRAFT_KEY } from '../lib/cart/keys';
import { createCartRepository } from '../lib/cart/repository';
import { cartQuantity, CART_STORAGE_KEY } from '../lib/domain/cart';
import type { PricingProduct, QuoteLine } from '../lib/domain/pricing';

let connected: ReturnType<typeof setup> | undefined;

function setup() {
  let channel: BroadcastChannel | undefined;
  let indexed: IDBFactory | undefined;
  try {
    if (typeof BroadcastChannel === 'function')
      channel = new BroadcastChannel(CART_DRAFT_KEY);
  } catch {
    /* Storage events remain available. */
  }
  try {
    indexed = window.indexedDB;
  } catch {
    /* Use the local storage fallback. */
  }
  const repository = createCartRepository(
    {
      indexed,
      storage: () => localStorage,
      locks: navigator.locks,
    },
    (units) => channel?.postMessage(units),
  );
  const refresh = () => void repository.refresh();
  channel?.addEventListener('message', refresh);
  window.addEventListener('storage', (event) => {
    if (!event.key || [CART_DRAFT_KEY, CART_STORAGE_KEY].includes(event.key))
      refresh();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refresh();
  });
  window.addEventListener('focus', refresh);
  repository.state.subscribe(({ draft, persistence }) => {
    if (persistence !== 'loading')
      window.dispatchEvent(
        new CustomEvent('cart-units', { detail: cartQuantity(draft.lines) }),
      );
  });
  refresh();
  return repository;
}

export function cartStore() {
  return (connected ??= setup());
}

export async function addSelection(
  product: PricingProduct,
  line: Omit<QuoteLine, 'productId'>,
) {
  const repository = cartStore();
  const changed = await repository.apply((draft) =>
    addToDraft(draft, product, line),
  );
  if (!changed)
    return 'No se pudo añadir. Revisa la disponibilidad y los límites de 40 líneas y 500 unidades por línea.';
  return repository.state.get().persistence === 'memory'
    ? 'Añadido en esta página. El navegador no pudo guardar el carrito para otra página o recarga.'
    : 'Añadido al carrito.';
}
