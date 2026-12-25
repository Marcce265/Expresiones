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

function baseUrl(config: SupabaseConfig): string {
	return config.url.replace(/\/+$/, '');
}

/** Con la clave en la dirección la lectura no necesita el permiso previo (CORS): un viaje menos a la base. */
function readUrl(config: SupabaseConfig, path: string): string {
	return `${baseUrl(config)}/rest/v1/${path}${path.includes('?') ? '&' : '?'}apikey=${encodeURIComponent(config.publishableKey)}`;
}

/** Lectura pública. Si algún día la clave no se aceptara en la dirección, va en la cabecera. */
async function read(config: SupabaseConfig, fetcher: typeof fetch, path: string): Promise<Response> {
	const response = await fetcher(readUrl(config, path), { cache: 'no-store' });
	if (response.status !== 401) return response;
	return fetcher(`${baseUrl(config)}/rest/v1/${path}`, { cache: 'no-store', headers: { apikey: config.publishableKey } });
}

const SNAPSHOT = 'rpc/get_storefront_snapshot';
export const snapshotUrl = (config: SupabaseConfig): string => readUrl(config, SNAPSHOT);

/** El que `app.html` pidió al abrir la página; sirve una sola vez. */
async function earlySnapshot(): Promise<unknown> {
	if (typeof window === 'undefined' || !window.__catalogo) return null;
	const early = window.__catalogo;
	delete window.__catalogo;
	return early;
}

/** Versión publicada del catálogo (`catalog_metadata`), unos pocos bytes. */
export async function fetchCatalogVersion(
	config: SupabaseConfig,
	fetcher: typeof fetch,
): Promise<number | null> {
	const response = await read(config, fetcher, 'catalog_metadata?select=version');
	if (!response.ok) throw new Error(`catalog_metadata: HTTP ${response.status}`);
	const rows = (await response.json()) as { version?: unknown }[];
	const version = Number(rows[0]?.version);
	return Number.isFinite(version) ? version : null;
}

const isSnapshot = (value: StorefrontSnapshot | null): value is StorefrontSnapshot => typeof value?.version === 'number' && Array.isArray(value.families);

/** Descarga completa del catálogo público en una sola llamada. */
export async function fetchSnapshot(
	config: SupabaseConfig,
	fetcher: typeof fetch,
): Promise<StorefrontSnapshot> {
	const early = (await earlySnapshot()) as StorefrontSnapshot | null;
	if (isSnapshot(early)) return early;
	const response = await read(config, fetcher, SNAPSHOT);
	if (!response.ok) throw new Error(`get_storefront_snapshot: HTTP ${response.status}`);
	const snapshot = (await response.json()) as StorefrontSnapshot;
	if (!isSnapshot(snapshot)) throw new Error('get_storefront_snapshot: respuesta inesperada');
	return snapshot;
}

/**
 * La primera visita pide directamente el catálogo. Con copia local se consulta
 * `catalog_metadata` y solo se descarga si cambió la versión. Sin red usa la
 * copia previa para que la tienda siga funcionando.
 */
export async function loadSnapshot({
	config,
	storage,
	fetch: fetcher,
}: LoadCatalogOptions): Promise<LoadedSnapshot> {
	const cached = readCachedSnapshot(storage);
	try {
		if (cached !== null && cached.version === await fetchCatalogVersion(config, fetcher)) {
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
	const response = await read(config, fetcher, 'availability?id=eq.public&select=data');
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
	const response = await read(config, fetcher, `product_popularity?${query}`);
	if (!response.ok) throw new Error(`product_popularity: HTTP ${response.status}`);
	const rows = (await response.json()) as { product_slug?: unknown }[];
	return rows
		.map((row) => String(row.product_slug ?? '').trim())
		.filter((slug) => slug !== '');
}
