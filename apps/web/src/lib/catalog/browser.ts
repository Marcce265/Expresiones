import {
  catalogFreshnessHeader,
  catalogLifetime,
  readBoundedJson,
  readCatalog,
  type CatalogDocument,
} from './document';

interface SavedCatalog {
  document: CatalogDocument;
  etag: string | null;
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('expresiones-catalogo', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('snapshots');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB bloqueada.'));
  });
}

async function fromDisk(): Promise<SavedCatalog | null> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction('snapshots')
        .objectStore('snapshots')
        .get('publico');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        try {
          const raw: unknown = request.result;
          if (raw === null || typeof raw !== 'object') return resolve(null);
          const { document, etag } = raw as Record<string, unknown>;
          resolve({
            document: readCatalog(document),
            etag: typeof etag === 'string' ? etag : null,
          });
        } catch {
          resolve(null);
        }
      };
    });
  } finally {
    db.close();
  }
}

async function save(record: SavedCatalog) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('snapshots', 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore('snapshots').put(record, 'publico');
    });
  } finally {
    db.close();
  }
}

export type CatalogStatus = 'loading' | 'ready' | 'offline' | 'error';

export function createCatalogClient(
  publish: (catalog: CatalogDocument) => void,
  status?: (state: CatalogStatus) => void,
) {
  let current: SavedCatalog | null = null;
  let pending: Promise<void> | null = null;
  let checkedAt = -Infinity;
  let retryAfter = catalogLifetime;
  let fallbackRequested = false;
  const disk = fromDisk().catch(() => null);

  function update(incoming: SavedCatalog) {
    if (incoming.document.version !== current?.document.version)
      publish(incoming.document);
    current = incoming;
  }

  function refresh() {
    if (pending) return pending;
    if (Date.now() - checkedAt < retryAfter) return Promise.resolve();
    pending = (async () => {
      try {
        if (!current) status?.('loading');
        const previous =
          current ??
          (await Promise.race([
            disk,
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 120),
            ),
          ]));
        const response = await fetch('/api/catalog', {
          headers: previous?.etag ? { 'If-None-Match': previous.etag } : {},
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(3_500),
        });
        const freshFor = Number(
          response.headers.get(catalogFreshnessHeader) ?? catalogLifetime,
        );
        retryAfter = Number.isFinite(freshFor)
          ? Math.min(catalogLifetime, Math.max(1_000, freshFor))
          : catalogLifetime;
        if (response.status === 304 && previous) {
          update(previous);
          status?.('ready');
          return;
        }
        if (!response.ok) throw new Error('Catálogo sin conexión.');
        const document = readCatalog(await readBoundedJson(response));
        if (previous && previous.document.version > document.version) {
          update(previous);
          status?.('ready');
          return;
        }
        const incoming = { document, etag: response.headers.get('ETag') };
        update(incoming);
        status?.('ready');
        void save(incoming).catch(() => undefined);
      } catch {
        status?.(
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'offline'
            : 'error',
        );
        if (current) return;
        const restored = await Promise.race([
          disk,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 120)),
        ]);
        if (restored) {
          update(restored);
          return;
        }
        if (fallbackRequested) return;
        fallbackRequested = true;
        try {
          const response = await fetch('/catalog-fallback.json', {
            signal: AbortSignal.timeout(2_000),
          });
          if (response.ok)
            update({
              document: readCatalog(await readBoundedJson(response)),
              etag: null,
            });
        } catch {
          // Keep the initial HTML visible if neither network copy is reachable.
        }
      }
    })().finally(() => {
      checkedAt = Date.now();
      pending = null;
    });
    return pending;
  }

  return { refresh };
}

export { renderCatalogCard } from '../../components/storefront/catalog-card';
export {
  availableTiles,
  featuredTiles,
  homeProducts,
  tileCard,
  tileHref,
} from './tiles';
export { renderHomeCards, updateHomeContent } from './home-browser';
export { normalizeSearchText } from '../domain/search';
