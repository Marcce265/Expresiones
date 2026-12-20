import { supabaseCheck, supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';
import { adaptSnapshot } from './adapter';
import { fetchAvailability, fetchPopularSlugs, loadSnapshot, type SupabaseConfig } from './api';
import { readCachedSnapshot } from './cache';
import type { StorefrontCatalog } from './types';

export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'error';

const config: SupabaseConfig = {
	url: supabaseUrl,
	publishableKey: supabasePublishableKey,
};

/** Antigüedad máxima de la disponibilidad antes de volver a leerla (original: 2 minutos). */
export const AVAILABILITY_MAX_AGE_MS = 2 * 60 * 1000;

class CatalogStore {
	status = $state<CatalogStatus>('idle');
	catalog = $state.raw<StorefrontCatalog | null>(null);
	popularSlugs = $state.raw<readonly string[]>([]);
	#started = false;
	#availabilityCheckedAt: number | null = null;
	#availabilityRefresh: Promise<void> | null = null;

	/** Un solo catálogo por visita: copia en caché al instante y verificación de versión. */
	start(): void {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		const storage = safeStorage();
		const cached = readCachedSnapshot(storage);
		if (cached) {
			this.catalog = adaptSnapshot(cached, { supabaseUrl: config.url });
			this.status = 'ready';
		} else {
			this.status = 'loading';
		}
		this.#availabilityCheckedAt = Date.now();
		// Clave privada o configuración incompleta: no se hace ninguna llamada (solo la copia local).
		if (!supabaseCheck.ok) {
			if (this.catalog === null) this.status = 'error';
			return;
		}
		void this.#refresh(storage);
		void fetchPopularSlugs(config, fetch)
			.then((slugs) => (this.popularSlugs = slugs))
			.catch(() => undefined);
	}

	/**
	 * `refreshCapacityIfNeeded` del original: al abrir «Datos» vuelve a leer la disponibilidad si la última
	 * lectura tiene 2 minutos o más. Un solo refresco a la vez; si falla, se conserva la que había.
	 */
	refreshAvailabilityIfNeeded(now: number = Date.now()): Promise<void> {
		if (this.#availabilityRefresh !== null) return this.#availabilityRefresh;
		const checkedAt = this.#availabilityCheckedAt;
		if (checkedAt !== null && now - checkedAt < AVAILABILITY_MAX_AGE_MS) return Promise.resolve();
		if (typeof window === 'undefined' || !supabaseCheck.ok) return Promise.resolve();
		this.#availabilityCheckedAt = now;
		const refresh = fetchAvailability(config, fetch)
			.then((availability) => {
				if (this.catalog !== null && availability !== null) {
					this.catalog = { ...this.catalog, availability };
				}
			})
			.catch(() => undefined)
			.finally(() => {
				this.#availabilityRefresh = null;
			});
		this.#availabilityRefresh = refresh;
		return refresh;
	}

	/** Vuelve a leer catálogo y disponibilidad (p. ej. cuando el servidor calculó otro precio). */
	async reload(): Promise<void> {
		if (typeof window === 'undefined' || !supabaseCheck.ok) return;
		this.#availabilityCheckedAt = null;
		await Promise.all([this.#refresh(safeStorage()), this.refreshAvailabilityIfNeeded()]);
	}

	async #refresh(storage: Storage | null): Promise<void> {
		try {
			const { snapshot, source } = await loadSnapshot({ config, storage, fetch });
			if (this.catalog === null || this.catalog.version !== snapshot.version || source === 'network') {
				this.catalog = adaptSnapshot(snapshot, { supabaseUrl: config.url });
			}
			this.status = 'ready';
		} catch {
			if (this.catalog === null) this.status = 'error';
		}
	}
}

function safeStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

export const catalogStore = new CatalogStore();
