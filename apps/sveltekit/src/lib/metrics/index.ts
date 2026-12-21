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
	/** Almacenamiento de la sesión del navegador (marcas «ya enviado»); por defecto `sessionStorage`. */
	session?: SessionMarks;
}

/** Subconjunto de `Storage` que usan las marcas de sesión. */
export type SessionMarks = Pick<Storage, 'getItem' | 'setItem'>;

/** Contexto de la visita; en el navegador sale de `document`, `location` y `innerWidth`. */
export interface VisitContext {
	referrer?: string;
	/** `location.search` (para `utm_source`). */
	search?: string;
	/** `location.hostname` de la tienda, para distinguir el origen interno del externo. */
	host?: string;
	width?: number;
}

const SESSION_PREFIX = 'expresiones.metrics.v1.';

/** `celular` < 768 px, `tableta` < 1100 px, si no `computadora`. */
export function deviceKind(width: number): 'celular' | 'tableta' | 'computadora' {
	return width < 768 ? 'celular' : width < 1100 ? 'tableta' : 'computadora';
}

function bareHost(host: string): string {
	return host.toLowerCase().replace(/^www\./, '');
}

/**
 * Origen de la visita: `utm_source` si viene en la URL; si no, solo el dominio (sin ruta) del sitio
 * que enlazó. Cadena vacía = directo. Nunca incluye rutas ni parámetros.
 */
export function visitSourceKey({ referrer = '', search = '', host = '' }: VisitContext): string {
	const utm = new URLSearchParams(search).get('utm_source');
	const cleanUtm = (utm ?? '').toLowerCase().replace(/[^a-z0-9.\-_]/g, '').slice(0, 60);
	if (cleanUtm !== '') return cleanUtm;
	if (referrer === '') return '';
	try {
		const url = new URL(referrer);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
		const origin = bareHost(url.hostname);
		if (origin === '' || origin === bareHost(host)) return '';
		return origin.replace(/[^a-z0-9.\-_]/g, '').slice(0, 60);
	} catch {
		return '';
	}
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
	readonly #session: SessionMarks | undefined;
	readonly #marks = new Set<string>();
	readonly #views = new Set<string>();
	readonly #reportedSearches = new Set<string>();
	readonly #lastAdd = new Map<string, number>();
	#rpcWindowStart = 0;
	#rpcCount = 0;

	constructor({ config, fetcher, now = Date.now, session }: MetricsOptions) {
		this.#config = config;
		this.#fetch = fetcher;
		this.#now = now;
		this.#session = session;
	}

	/**
	 * `true` la primera vez que se pide `name` en esta sesión del navegador (sessionStorage, o memoria
	 * si no hay almacenamiento); las siguientes devuelven `false`.
	 */
	#firstTime(name: string): boolean {
		const mark = `${SESSION_PREFIX}${name}`;
		if (this.#marks.has(mark)) return false;
		this.#marks.add(mark);
		try {
			const store = this.#session ?? (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);
			if (!store) return true;
			if (store.getItem(mark) !== null) return false;
			store.setItem(mark, '1');
		} catch {
			// Sin almacenamiento: vale la marca en memoria.
		}
		return true;
	}

	/** Visita: una vez por sesión; envía el origen y el tipo de dispositivo (sin cookies ni datos personales). */
	recordVisit(context?: VisitContext): void {
		const browser = typeof window !== 'undefined' && typeof document !== 'undefined';
		const ctx: VisitContext = context ?? {
			referrer: browser ? document.referrer : '',
			search: browser ? location.search : '',
			host: browser ? location.hostname : '',
			width: browser ? window.innerWidth : 1280,
		};
		if (!this.#firstTime('visit')) return;
		this.#rpc('record_commerce_event', { p_event: 'visit', p_key: '' });
		this.#rpc('record_commerce_event', { p_event: 'visit_source', p_key: visitSourceKey(ctx) });
		this.#rpc('record_commerce_event', { p_event: 'visit_device', p_key: deviceKind(ctx.width ?? 1280) });
	}

	/** Categoría vista: una vez por sesión y categoría. */
	recordCategoryView(category: string): void {
		if (!/^[a-z0-9_-]{2,40}$/.test(category) || !this.#firstTime(`category:${category}`)) return;
		this.#rpc('record_commerce_event', { p_event: 'category_view', p_key: category });
	}

	/** Búsqueda «final» (tras la pausa al escribir o al enviar): una vez por término y sesión. */
	recordSearch(query: string): void {
		const term = sanitizeSearchTerm(query);
		if (term === null || !this.#firstTime(`search:${term}`)) return;
		this.#rpc('record_commerce_event', { p_event: 'search', p_key: term });
	}

	/** Carrito abierto: una vez por sesión. */
	recordCartView(): void {
		if (!this.#firstTime('cart_view')) return;
		this.#rpc('record_commerce_event', { p_event: 'cart_view', p_key: '' });
	}

	/** Entrada a coordinar: una vez por sesión. */
	recordCheckoutStart(): void {
		if (!this.#firstTime('checkout_start')) return;
		this.#rpc('record_commerce_event', { p_event: 'checkout_start', p_key: '' });
	}

	/** Vista de un producto: una vez por visita y producto. */
	recordProductView(productSlug: string): void {
		const slug = validateSafeSlug(productSlug, 160);
		if (slug === null || this.#views.has(slug)) return;
		this.#views.add(slug);
		this.#rpc('record_product_popularity', { p_product_slug: slug, p_action: 'view', p_quantity: 1 });
		this.#rpc('record_commerce_event', { p_event: 'product_view', p_key: slug });
		// Embudo: «vio al menos un producto» cuenta una vez por sesión (no por producto).
		if (this.#firstTime('funnel_view')) this.#rpc('record_commerce_event', { p_event: 'funnel_view', p_key: '' });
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
		if (this.#firstTime('funnel_add')) this.#rpc('record_commerce_event', { p_event: 'funnel_add', p_key: '' });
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
