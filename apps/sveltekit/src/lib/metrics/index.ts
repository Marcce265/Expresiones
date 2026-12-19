import { validateSafeSlug } from '#lib/domain/validation.ts';

/**
 * Métricas públicas anónimas (migración `202612160005_public_interactions.sql`).
 * Nunca bloquean la tienda: cualquier fallo se ignora en silencio.
 */
export interface MetricsConfig {
	url: string;
	publishableKey: string;
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface MetricsOptions {
	config: MetricsConfig;
	fetcher?: Fetcher;
	/** Reloj inyectable para las pruebas. */
	now?: () => number;
}

/** Filtro de privacidad de `SearchTermPrivacyFilter` (Flutter): descarta datos personales. */
export function sanitizeSearchTerm(input: string): string | null {
	let value = input.toLowerCase().trim();
	if (value.length < 2 || value.length > 120) return null;
	const looksPrivate =
		value.includes('@') ||
		/https?:\/\/|www\./i.test(value) ||
		/\d{5,}/.test(value) ||
		/(?:\d[\s+().-]*){7,}/.test(value) ||
		/(?:^|[^\p{L}\d_])(dni|ruc|tel[eé]fono|celular|whatsapp|correo|email|direcci[oó]n|avenida|av|jir[oó]n|jr|calle|pasaje|urbanizaci[oó]n|me llamo|mi nombre)(?![\p{L}\d_])/iu.test(
			value,
		);
	if (looksPrivate) return null;
	value = value
		.replace(/[^a-záéíóúüñ0-9# +./-]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (value.length < 2) return null;
	return value.slice(0, 48).trim();
}

export class PublicMetrics {
	readonly #config: MetricsConfig;
	readonly #fetch: Fetcher | undefined;
	readonly #now: () => number;
	readonly #views = new Set<string>();
	readonly #reportedSearches = new Set<string>();
	readonly #lastAdd = new Map<string, number>();
	#rpcWindowStart = 0;
	#rpcCount = 0;

	constructor({ config, fetcher, now = Date.now }: MetricsOptions) {
		this.#config = config;
		this.#fetch = fetcher;
		this.#now = now;
	}

	/** Vista de un producto: una vez por visita y producto. */
	recordProductView(productSlug: string): void {
		const slug = validateSafeSlug(productSlug, 160);
		if (slug === null || this.#views.has(slug)) return;
		this.#views.add(slug);
		this.#rpc('record_product_popularity', { p_product_slug: slug, p_action: 'view', p_quantity: 1 });
		this.#rpc('record_commerce_event', { p_event: 'product_view', p_key: slug });
	}

	/** Producto añadido: como Flutter, una vez cada 20 s por producto. */
	recordProductAdded(productSlug: string, quantity: number): void {
		const slug = validateSafeSlug(productSlug, 160);
		if (slug === null || !Number.isFinite(quantity) || quantity < 1) return;
		const now = this.#now();
		const last = this.#lastAdd.get(slug);
		if (last !== undefined && now - last < 20_000) return;
		this.#lastAdd.set(slug, now);
		this.#rpc('record_product_popularity', {
			p_product_slug: slug,
			p_action: 'add',
			p_quantity: Math.min(500, Math.max(1, Math.trunc(quantity))),
		});
		this.#rpc('record_commerce_event', { p_event: 'product_added', p_key: slug });
	}

	/** Búsqueda sin resultados: una vez por consulta y visita. */
	recordZeroResultSearch(query: string): void {
		const term = sanitizeSearchTerm(query);
		if (term === null || this.#reportedSearches.has(term)) return;
		this.#reportedSearches.add(term);
		this.#rpc('record_commerce_event', { p_event: 'zero_result_search', p_key: term });
	}

	/** Cotización enviada por WhatsApp: un evento y, por cada línea, las unidades completadas. */
	recordQuoteSent(lines: readonly { productSlug: string; quantity: number }[] = []): void {
		this.#rpc('record_commerce_event', { p_event: 'quote_sent', p_key: '' });
		for (const { productSlug, quantity } of lines) {
			const slug = validateSafeSlug(productSlug, 160);
			if (slug === null || !Number.isFinite(quantity) || quantity < 1) continue;
			this.#rpc('record_product_popularity', {
				p_product_slug: slug,
				p_action: 'complete',
				p_quantity: Math.min(10_000, Math.max(1, Math.trunc(quantity))),
			});
		}
	}

	/** Cotización que quedó más de 24 h sin actividad ni envío. */
	recordQuoteAbandoned(): void {
		this.#rpc('record_commerce_event', { p_event: 'quote_abandoned', p_key: '' });
	}

	#rpc(name: string, body: Record<string, unknown>): void {
		const fetcher = this.#fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
		if (!fetcher || this.#config.url === '' || this.#config.publishableKey === '') return;
		// Máximo 15 llamadas por minuto (límite de cliente de Flutter).
		const now = this.#now();
		if (now - this.#rpcWindowStart >= 60_000) {
			this.#rpcWindowStart = now;
			this.#rpcCount = 0;
		}
		if (this.#rpcCount >= 15) return;
		this.#rpcCount += 1;
		const base = this.#config.url.replace(/\/+$/, '');
		try {
			void fetcher(`${base}/rest/v1/rpc/${name}`, {
				method: 'POST',
				headers: { apikey: this.#config.publishableKey, 'Content-Type': 'application/json' },
				body: JSON.stringify(body),
				keepalive: true,
			}).catch(() => undefined);
		} catch {
			// Sin red o bloqueado: no afecta a la tienda.
		}
	}
}
