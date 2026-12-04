import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createCatalogClient } from '../../src/lib/catalog/browser';
import { catalogLifetime, readCatalog } from '../../src/lib/catalog/document';

const sample = { version: 5, items: [] };
const etag = '"catalog-v2-5"';
const fixtureDB = 'expresiones-catalogo';
let network: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  network = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', network);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function record(mode: IDBTransactionMode, value?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(fixtureDB, 1);
    opening.onupgradeneeded = () =>
      opening.result.createObjectStore('snapshots');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction('snapshots', mode);
      const store = transaction.objectStore('snapshots');
      const operation =
        mode === 'readonly'
          ? store.get('publico')
          : store.put(value, 'publico');
      transaction.oncomplete = () => {
        db.close();
        resolve(operation.result);
      };
    };
  });
}

it('reutiliza una sola petición, conserva ETag y entrega la copia de disco al recibir 304', async () => {
  network.mockResolvedValueOnce(
    Response.json(sample, { headers: { ETag: etag } }),
  );
  const publish = vi.fn();
  const client = createCatalogClient(publish);
  const first = client.refresh();
  expect(client.refresh()).toBe(first);
  await first;
  await client.refresh();
  expect(publish).toHaveBeenCalledExactlyOnceWith(sample);
  expect(network).toHaveBeenCalledTimes(1);
  await vi.waitFor(async () =>
    expect(await record('readonly')).toEqual({ document: sample, etag }),
  );
  network.mockResolvedValueOnce(new Response(null, { status: 304 }));
  const reloaded = vi.fn();
  await createCatalogClient(reloaded).refresh();
  expect(reloaded).toHaveBeenCalledExactlyOnceWith(sample);
  expect(network).toHaveBeenLastCalledWith(
    '/api/catalog',
    expect.objectContaining({
      headers: { 'If-None-Match': etag },
    }),
  );
});

it('conserva una versión local más reciente y vuelve a confirmar después de un stale', async () => {
  await record('readwrite', { document: { ...sample, version: 7 }, etag });
  const publish = vi.fn();
  const client = createCatalogClient(publish);
  network.mockResolvedValueOnce(
    Response.json(sample, { headers: { 'X-Catalog-Fresh-For-Ms': '0' } }),
  );
  await client.refresh();
  expect(publish).toHaveBeenLastCalledWith({ ...sample, version: 7 });
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + 1000);
  network.mockResolvedValueOnce(Response.json({ ...sample, version: 8 }));
  await client.refresh();
  expect(publish).toHaveBeenLastCalledWith({ ...sample, version: 8 });
});

it('respeta la vigencia restante del edge incluso si responde 304', async () => {
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  const publish = vi.fn();
  const client = createCatalogClient(publish);
  const headers = { ETag: etag, 'X-Catalog-Fresh-For-Ms': '3700' };
  network.mockResolvedValueOnce(Response.json(sample, { headers }));
  await client.refresh();
  clock.mockReturnValue(now + 3_699);
  await client.refresh();
  expect(network).toHaveBeenCalledTimes(1);

  clock.mockReturnValue(now + 3_700);
  network.mockResolvedValueOnce(new Response(null, { status: 304, headers }));
  await client.refresh();
  clock.mockReturnValue(now + 7_400);
  network.mockResolvedValueOnce(Response.json({ ...sample, version: 6 }));
  await client.refresh();
  expect(network).toHaveBeenCalledTimes(3);
  expect(publish).toHaveBeenLastCalledWith({ ...sample, version: 6 });
});

it('valida IndexedDB y recupera la copia estática cuando la lectura falla', async () => {
  await record('readwrite', { document: { version: -1 }, etag: false });
  network.mockResolvedValueOnce(new Response(null, { status: 503 }));
  network.mockResolvedValueOnce(Response.json({ ...sample, version: 0 }));
  const publish = vi.fn();
  const client = createCatalogClient(publish);
  await client.refresh();
  expect(publish).toHaveBeenCalledExactlyOnceWith({ ...sample, version: 0 });
  expect(network.mock.calls.map(([path]) => path)).toEqual([
    '/api/catalog',
    '/catalog-fallback.json',
  ]);
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + catalogLifetime);
  network.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await client.refresh();
  expect(publish).toHaveBeenCalledTimes(1);
  expect(network).toHaveBeenCalledTimes(3);
});

it('mantiene la portada de arranque si el navegador bloquea almacenamiento y red', async () => {
  vi.stubGlobal('indexedDB', undefined);
  network.mockRejectedValue(new TypeError('Sin red.'));
  const publish = vi.fn();
  const client = createCatalogClient(publish);
  await client.refresh();
  expect(publish).not.toHaveBeenCalled();
  expect(network).toHaveBeenCalledTimes(2);
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + catalogLifetime);
  await client.refresh();
  expect(network).toHaveBeenCalledTimes(3);
});

it('restaura la copia válida sin ETag con una respuesta de red vacía', async () => {
  await record('readwrite', { document: sample, etag: null });
  network.mockResolvedValueOnce(new Response(null, { status: 503 }));
  const publish = vi.fn();
  await createCatalogClient(publish).refresh();
  expect(publish).toHaveBeenCalledExactlyOnceWith(sample);
  expect(network).toHaveBeenCalledExactlyOnceWith(
    '/api/catalog',
    expect.objectContaining({ headers: {} }),
  );
});

it('descarta fichas inválidas y rutas que deben permanecer en el origen', () => {
  const valid = {
    id: 'modelo',
    label: 'MODELO',
    caption: 'Material',
    unit: 'Unidad',
    priceCents: 10,
    category: 'materials',
    terms: 'modelo',
    thumbnail: '/media/catalog/sub/demo.webp',
    detail: null,
  };
  for (const alter of [
    { id: 'modelo/?' },
    { label: '' },
    { caption: null },
    { unit: null },
    { priceCents: -1 },
    { priceCents: 1.3 },
    { priceCents: '42' },
    { category: 'otro' },
    { terms: null },
    { thumbnail: 'https://otro.invalid/a.webp' },
    { thumbnail: '/media/catalog/../a.webp' },
    { thumbnail: '/media/catalog/%2fa.webp' },
    { detail: '/media/catalog/a.svg' },
  ]) {
    expect(() =>
      readCatalog({ version: 1, items: [{ ...valid, ...alter }] }),
    ).toThrow('inválido');
  }
  expect(() => readCatalog({ version: 1, items: [valid, valid] })).toThrow(
    'duplicado',
  );
  expect(readCatalog({ version: 1, items: [valid] }).items[0]).toEqual(valid);
});
