import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import { adaptSnapshot } from './adapter';
import { fetchPopularSlugs, loadSnapshot, type SupabaseConfig } from './api';
import { readCachedSnapshot } from './cache';
import type { StorefrontCatalog } from './types';

export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'error';

const config: SupabaseConfig = {
	url: PUBLIC_SUPABASE_URL,
	publishableKey: PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

class CatalogStore {
	status = $state<CatalogStatus>('idle');
	catalog = $state.raw<StorefrontCatalog | null>(null);
	popularSlugs = $state.raw<readonly string[]>([]);
	#started = false;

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
		void this.#refresh(storage);
		void fetchPopularSlugs(config, fetch)
			.then((slugs) => (this.popularSlugs = slugs))
			.catch(() => undefined);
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
