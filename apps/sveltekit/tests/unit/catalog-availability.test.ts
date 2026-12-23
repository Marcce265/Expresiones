import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { catalogCacheKey } from '../../src/lib/catalog/cache';

vi.mock('#lib/config/public.ts', () => ({
	supabaseCheck: { ok: true },
	supabaseUrl: 'https://catalog.invalid',
	supabasePublishableKey: 'demo'
}));

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

async function start(fetcher: typeof fetch, age = 0) {
	const entry = JSON.stringify({ snapshot: fixture, version: fixture.version, savedAt: Date.now() - age });
	const localStorage = { getItem: (key: string) => key === catalogCacheKey ? entry : null, setItem: vi.fn() };
	vi.stubGlobal('window', { localStorage });
	vi.stubGlobal('fetch', fetcher);
	const { catalogStore } = await import('../../src/lib/catalog/store.svelte.ts');
	catalogStore.start();
	return catalogStore;
}

it('una copia antigua permite refrescar al entrar y reintentar tras un fallo de red', async () => {
	let attempts = 0;
	const store = await start(async (url) => {
		if (String(url).includes('/availability?')) {
			if (++attempts === 1) throw new Error('sin red');
			return Response.json([{ data: { horizonDays: 90 } }]);
		}
		return Response.json([{ version: fixture.version }]);
	}, 180_000);
	await store.refreshAvailabilityIfNeeded();
	await store.refreshAvailabilityIfNeeded();
	await store.refreshAvailabilityIfNeeded();
	expect(attempts).toBe(2);
	expect(store.catalog?.availability).toEqual({ horizonDays: 90 });
});

it('el catálogo que llega tarde mantiene la disponibilidad recién leída', async () => {
	let changed = false;
	let release!: () => void;
	const waiting = new Promise<void>((resolve) => { release = resolve; });
	const store = await start(async (url) => {
		if (String(url).includes('/availability?')) return Response.json([{ data: { horizonDays: 90 } }]);
		if (String(url).includes('/rpc/')) {
			await waiting;
			return Response.json({ ...fixture, version: fixture.version + 1, availability: { horizonDays: 7 } });
		}
		return Response.json([{ version: fixture.version + Number(changed) }]);
	});
	changed = true;
	const reload = store.reload();
	await store.refreshAvailabilityIfNeeded();
	release();
	await reload;
	expect(store.catalog?.version).toBe(fixture.version + 1);
	expect(store.catalog?.availability).toEqual({ horizonDays: 90 });
});
