import { readCachedSnapshot, writeCachedSnapshot, type CacheStorage } from './cache';
import type { StorefrontSnapshot } from './types';

export interface SupabaseConfig {
	url: string;
	publishableKey: string;
}

export interface LoadCatalogOptions {
	config: SupabaseConfig;
	storage: CacheStorage | null;
	fetch: typeof fetch;
}

/** `cache`: versión vigente reutilizada · `network`: descargada · `stale`: sin red, copia previa. */
export type SnapshotSource = 'cache' | 'network' | 'stale';

export interface LoadedSnapshot {
	snapshot: StorefrontSnapshot;
	source: SnapshotSource;
}

function headers(config: SupabaseConfig, json = false): HeadersInit {
	return {
		apikey: config.publishableKey,
		...(json ? { 'Content-Type': 'application/json' } : {}),
	};
}

function baseUrl(config: SupabaseConfig): string {
	return config.url.replace(/\/+$/, '');
}

/** Versión publicada del catálogo (`catalog_metadata`), unos pocos bytes. */
export async function fetchCatalogVersion(
	config: SupabaseConfig,
	fetcher: typeof fetch,
): Promise<number | null> {
	const response = await fetcher(`${baseUrl(config)}/rest/v1/catalog_metadata?select=version`, {
		headers: headers(config),
	});
	if (!response.ok) throw new Error(`catalog_metadata: HTTP ${response.status}`);
	const rows = (await response.json()) as { version?: unknown }[];
	const version = Number(rows[0]?.version);
	return Number.isFinite(version) ? version : null;
}

/** Descarga completa del catálogo público en una sola llamada RPC. */
export async function fetchSnapshot(
	config: SupabaseConfig,
	fetcher: typeof fetch,
): Promise<StorefrontSnapshot> {
	const response = await fetcher(`${baseUrl(config)}/rest/v1/rpc/get_storefront_snapshot`, {
		method: 'POST',
		headers: headers(config, true),
		body: '{}',
	});
	if (!response.ok) throw new Error(`get_storefront_snapshot: HTTP ${response.status}`);
	const snapshot = (await response.json()) as StorefrontSnapshot;
	if (typeof snapshot?.version !== 'number' || !Array.isArray(snapshot.families)) {
		throw new Error('get_storefront_snapshot: respuesta inesperada');
	}
	return snapshot;
}

/**
 * Carga el catálogo con caché por versión: consulta `catalog_metadata` y solo
 * descarga el snapshot cuando la versión cambió o no hay copia. Sin red usa la
 * copia previa para que la tienda siga funcionando.
 */
export async function loadSnapshot({
	config,
	storage,
	fetch: fetcher,
}: LoadCatalogOptions): Promise<LoadedSnapshot> {
	const cached = readCachedSnapshot(storage);
	let remoteVersion: number | null = null;
	try {
		remoteVersion = await fetchCatalogVersion(config, fetcher);
		if (cached !== null && remoteVersion !== null && cached.version === remoteVersion) {
			return { snapshot: cached, source: 'cache' };
		}
		const snapshot = await fetchSnapshot(config, fetcher);
		writeCachedSnapshot(storage, snapshot);
		return { snapshot, source: 'network' };
	} catch (error) {
		if (cached !== null) return { snapshot: cached, source: 'stale' };
		throw error;
	}
}

/** Disponibilidad pública (`availability`), sin las reservas internas, como en el snapshot. */
export async function fetchAvailability(
	config: SupabaseConfig,
	fetcher: typeof fetch,
): Promise<Record<string, unknown> | null> {
	const response = await fetcher(`${baseUrl(config)}/rest/v1/availability?id=eq.public&select=data`, {
		headers: headers(config),
	});
	if (!response.ok) throw new Error(`availability: HTTP ${response.status}`);
	const rows = (await response.json()) as { data?: unknown }[];
	const data = rows[0]?.data;
	if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
	const { reservedPointsByDate: _reserved, ...publicData } = data as Record<string, unknown>;
	return publicData;
}

/** Slugs de familias más consultadas, de mayor a menor actividad. */
export async function fetchPopularSlugs(
	config: SupabaseConfig,
	fetcher: typeof fetch,
	limit = 20,
): Promise<string[]> {
	const query =
		'select=product_slug,score&order=score.desc,units_completed.desc,units_added.desc,views.desc' +
		`&limit=${limit}`;
	const response = await fetcher(`${baseUrl(config)}/rest/v1/product_popularity?${query}`, {
		headers: headers(config),
	});
	if (!response.ok) throw new Error(`product_popularity: HTTP ${response.status}`);
	const rows = (await response.json()) as { product_slug?: unknown }[];
	return rows
		.map((row) => String(row.product_slug ?? '').trim())
		.filter((slug) => slug !== '');
}
