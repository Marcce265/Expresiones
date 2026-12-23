import type { StorefrontSnapshot } from './types';

export const catalogCacheKey = 'expresiones.catalog.snapshot.v1';

/** Subconjunto de `Storage` que usa el caché (permite pruebas sin navegador). */
export interface CacheStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

interface CacheEnvelope {
	version: number;
	savedAt: number;
	snapshot: StorefrontSnapshot;
}

function isSnapshot(value: unknown): value is StorefrontSnapshot {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as Partial<StorefrontSnapshot>;
	return (
		typeof candidate.version === 'number' &&
		Array.isArray(candidate.families) &&
		Array.isArray(candidate.variants) &&
		Array.isArray(candidate.categories)
	);
}

/** Copia guardada del catálogo; null si no existe o está dañada. */
export function readCachedSnapshot(storage: CacheStorage | null): StorefrontSnapshot | null {
	return readCacheEntry(storage)?.snapshot ?? null;
}

export function readCacheEntry(storage: CacheStorage | null): CacheEnvelope | null {
	if (!storage) return null;
	try {
		const raw = storage.getItem(catalogCacheKey);
		if (raw === null) return null;
		const envelope = JSON.parse(raw) as Partial<CacheEnvelope>;
		if (!isSnapshot(envelope.snapshot) || envelope.snapshot.version !== envelope.version) {
			storage.removeItem(catalogCacheKey);
			return null;
		}
		return {
			version: envelope.snapshot.version,
			savedAt: typeof envelope.savedAt === 'number' && Number.isFinite(envelope.savedAt) ? envelope.savedAt : 0,
			snapshot: envelope.snapshot
		};
	} catch {
		try {
			storage.removeItem(catalogCacheKey);
		} catch {
			/* almacenamiento no disponible */
		}
		return null;
	}
}

/** Guarda el snapshot por versión. Si el almacenamiento está lleno, sigue sin caché. */
export function writeCachedSnapshot(
	storage: CacheStorage | null,
	snapshot: StorefrontSnapshot,
	now: number = Date.now(),
): boolean {
	if (!storage) return false;
	try {
		const envelope: CacheEnvelope = { version: snapshot.version, savedAt: now, snapshot };
		storage.setItem(catalogCacheKey, JSON.stringify(envelope));
		return true;
	} catch {
		return false;
	}
}
