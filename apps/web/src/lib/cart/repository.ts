import { atom } from 'nanostores';
import { CART_STORAGE_KEY, cartQuantity, writeCart } from '../domain/cart';
import { CART_BADGE_KEY, CART_DRAFT_KEY } from './keys';
import { decodeDraft, emptyDraft, readDraft, type CartDraft } from './draft';

const databaseName = 'expresiones-carrito';
const storeName = 'carrito';
const rowKey = 'vigente';

type Mutation = (draft: CartDraft) => CartDraft;
type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface Device {
  indexed?: IDBFactory | undefined;
  storage?: (() => StorageAccess) | undefined;
  locks?: Pick<LockManager, 'request'> | undefined;
}

interface CartStatus {
  draft: CartDraft;
  persistence: 'loading' | 'disk' | 'memory';
}

function open(indexed: IDBFactory | undefined) {
  if (!indexed) return Promise.reject(new Error('IndexedDB no disponible.'));
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexed.open(databaseName, 1);
    let expired = false;
    const stop = (error: unknown) => {
      clearTimeout(timeout);
      expired = true;
      reject(error);
    };
    const timeout = setTimeout(
      () => stop(new Error('IndexedDB no respondió.')),
      750,
    );
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onblocked = () => stop(new Error('IndexedDB está bloqueada.'));
    request.onerror = () => stop(request.error);
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (expired) request.result.close();
      else resolve(request.result);
    };
  });
}

function transact(
  database: IDBDatabase,
  alternate: () => CartDraft,
  mutate?: Mutation,
) {
  return new Promise<{ draft: CartDraft; changed: boolean }>(
    (resolve, reject) => {
      const transaction = database.transaction(
        storeName,
        mutate ? 'readwrite' : 'readonly',
      );
      const store = transaction.objectStore(storeName);
      const request = store.get(rowKey);
      let draft: CartDraft = emptyDraft;
      let changed = false;
      request.onsuccess = () => {
        const old = readDraft(request.result);
        const base = old ?? alternate();
        draft = mutate?.(base) ?? base;
        changed = base !== draft;
        if (mutate && (changed || !old)) {
          store.put(JSON.parse(JSON.stringify(draft)), rowKey);
        }
      };
      transaction.onabort = () =>
        reject(
          transaction.error ??
            new Error('La operación del carrito se canceló.'),
        );
      transaction.oncomplete = () => resolve({ draft, changed });
    },
  );
}

export function createCartRepository(
  device: Device,
  shared?: (units: number) => void,
) {
  const state = atom<CartStatus>({ draft: emptyDraft, persistence: 'loading' });
  let database: Promise<IDBDatabase> | undefined;
  let tail = Promise.resolve();
  let memoryOnly = false;

  function recover() {
    try {
      const storage = device.storage?.();
      return storage
        ? decodeDraft(
            storage.getItem(CART_DRAFT_KEY),
            storage.getItem(CART_STORAGE_KEY),
          )
        : state.get().draft;
    } catch {
      return state.get().draft;
    }
  }

  function mirror(draft: CartDraft) {
    try {
      const storage = device.storage?.();
      storage?.setItem(CART_DRAFT_KEY, JSON.stringify(draft));
      storage?.setItem(CART_BADGE_KEY, String(cartQuantity(draft.lines)));
      if (storage) writeCart(storage, draft.lines);
    } catch {
      // IndexedDB already committed the cart. The local mirror is optional.
    }
    try {
      shared?.(cartQuantity(draft.lines));
    } catch {
      // Other tabs also refresh the committed cart when they receive focus.
    }
  }

  async function run(mutate?: Mutation) {
    if (!memoryOnly) {
      let opened = false;
      try {
        database ??= open(device.indexed);
        const db = await database;
        opened = true;
        const { draft, changed } = await transact(db, recover, mutate);
        state.set({ draft, persistence: 'disk' });
        if (changed) {
          mirror(draft);
        }
        return changed;
      } catch {
        if (!opened && device.locks && device.storage) {
          try {
            const storage = device.storage;
            return await device.locks.request(CART_DRAFT_KEY, () => {
              const local = storage();
              const base = decodeDraft(
                local.getItem(CART_DRAFT_KEY),
                local.getItem(CART_STORAGE_KEY),
              );
              const draft = mutate?.(base) ?? base;
              if (draft !== base)
                local.setItem(CART_DRAFT_KEY, JSON.stringify(draft));
              state.set({ draft, persistence: 'disk' });
              if (draft !== base) {
                mirror(draft);
              }
              return draft !== base;
            });
          } catch {
            // Retain the tab's draft if persistent storage is disabled or full.
          }
        }
        if (state.get().persistence === 'loading')
          state.set({ draft: recover(), persistence: 'memory' });
        memoryOnly = true;
      }
    }
    const base = state.get().draft;
    const draft = mutate?.(base) ?? base;
    state.set({ draft, persistence: 'memory' });
    return draft !== base;
  }

  function apply(mutate?: Mutation) {
    const pending = tail.then(() => run(mutate));
    tail = pending.then(
      () => undefined,
      () => undefined,
    );
    return pending;
  }

  return { state, apply, refresh: () => apply() };
}
