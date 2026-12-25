import { describe, expect, it, vi } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { catalogCacheKey, readCachedSnapshot, writeCachedSnapshot, type CacheStorage } from '../../src/lib/catalog/cache';
import { loadSnapshot } from '../../src/lib/catalog/api';
import type { StorefrontSnapshot } from '../../src/lib/catalog/types';

const snapshot = fixture as unknown as StorefrontSnapshot;
const config = { url: 'https://p.example.supabase.co', publishableKey: 'clave-de-prueba' };

function memoryStorage(): CacheStorage & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => void data.set(k, v),
		removeItem: (k) => void data.delete(k),
	};
}

function fakeFetch(version: number, options: { fail?: boolean } = {}) {
	return vi.fn(async (input: RequestInfo | URL) => {
		if (options.fail) throw new TypeError('sin red');
		const url = String(input);
		const body = url.includes('catalog_metadata') ? [{ version }] : { ...snapshot, version };
		return new Response(JSON.stringify(body), { status: 200 });
	}) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe('caché del catálogo por versión', () => {
	it('guarda y lee el snapshot; descarta copias dañadas', () => {
		const storage = memoryStorage();
		expect(readCachedSnapshot(storage)).toBeNull();
		expect(writeCachedSnapshot(storage, snapshot)).toBe(true);
		expect(readCachedSnapshot(storage)?.version).toBe(snapshot.version);
		storage.setItem(catalogCacheKey, '{no es json');
		expect(readCachedSnapshot(storage)).toBeNull();
		expect(storage.data.has(catalogCacheKey)).toBe(false);
	});

	it('sin copia descarga el snapshot completo y lo guarda', async () => {
		const storage = memoryStorage();
		const fetcher = fakeFetch(snapshot.version);
		const result = await loadSnapshot({ config, storage, fetch: fetcher });
		expect(result.source).toBe('network');
		expect(storage.data.has(catalogCacheKey)).toBe(true);
		expect(fetcher).toHaveBeenCalledTimes(1);
		const rpc = fetcher.mock.calls.find(([u]) => String(u).includes('get_storefront_snapshot'));
		expect(rpc).toBeDefined();
		// Lectura simple, con la clave en la dirección: el navegador no pide permiso previo (un viaje menos).
		expect(String(rpc![0])).toContain('apikey=clave-de-prueba');
		expect(rpc![1]).toEqual({ cache: 'no-store' });
	});

	it('si la clave no se acepta en la dirección, la manda en la cabecera', async () => {
		const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
			init?.headers ? new Response(JSON.stringify(snapshot), { status: 200 }) : new Response('{}', { status: 401 })
		);
		const result = await loadSnapshot({ config, storage: memoryStorage(), fetch: fetcher as unknown as typeof fetch });
		expect(result.source).toBe('network');
		expect(fetcher.mock.calls[1]![1]!.headers).toEqual({ apikey: 'clave-de-prueba' });
	});

	it('usa el catálogo que la página pidió al abrirse, una sola vez', async () => {
		const page: { __catalogo?: Promise<unknown> } = { __catalogo: Promise.resolve(snapshot) };
		vi.stubGlobal('window', page);
		try {
			const fetcher = fakeFetch(snapshot.version);
			await loadSnapshot({ config, storage: memoryStorage(), fetch: fetcher });
			expect(fetcher).not.toHaveBeenCalled();
			expect(page.__catalogo).toBeUndefined();
			await loadSnapshot({ config, storage: memoryStorage(), fetch: fetcher });
			expect(fetcher).toHaveBeenCalledTimes(1);
			// Si aquel pedido falló, se pide de nuevo.
			page.__catalogo = Promise.resolve(null);
			await loadSnapshot({ config, storage: memoryStorage(), fetch: fetcher });
			expect(fetcher).toHaveBeenCalledTimes(2);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('con la misma versión reutiliza la copia y no descarga el snapshot', async () => {
		const storage = memoryStorage();
		writeCachedSnapshot(storage, snapshot);
		const fetcher = fakeFetch(snapshot.version);
		const result = await loadSnapshot({ config, storage, fetch: fetcher });
		expect(result.source).toBe('cache');
		expect(fetcher.mock.calls.some(([u]) => String(u).includes('rpc/'))).toBe(false);
	});

	it('con una versión nueva vuelve a descargar y reemplaza la copia', async () => {
		const storage = memoryStorage();
		writeCachedSnapshot(storage, snapshot);
		const result = await loadSnapshot({ config, storage, fetch: fakeFetch(snapshot.version + 1) });
		expect(result.source).toBe('network');
		expect(readCachedSnapshot(storage)?.version).toBe(snapshot.version + 1);
	});

	it('sin red usa la copia previa; sin copia propaga el error', async () => {
		const storage = memoryStorage();
		writeCachedSnapshot(storage, snapshot);
		expect((await loadSnapshot({ config, storage, fetch: fakeFetch(1, { fail: true }) })).source).toBe('stale');
		await expect(
			loadSnapshot({ config, storage: memoryStorage(), fetch: fakeFetch(1, { fail: true }) })
		).rejects.toThrow();
	});
});
