import { categoryLabels } from '#lib/catalog/visual.ts';
import { OpsError, type OpsDb } from './ops.ts';

export type CommerceEvent =
	| 'zero_result_search'
	| 'product_view'
	| 'product_added'
	| 'quote_abandoned'
	| 'quote_sent'
	| 'visit'
	| 'visit_source'
	| 'visit_device'
	| 'category_view'
	| 'search'
	| 'cart_view'
	| 'checkout_start'
	| 'funnel_view'
	| 'funnel_add';
const events: readonly CommerceEvent[] = [
	'zero_result_search',
	'product_view',
	'product_added',
	'quote_abandoned',
	'quote_sent',
	'visit',
	'visit_source',
	'visit_device',
	'category_view',
	'search',
	'cart_view',
	'checkout_start',
	'funnel_view',
	'funnel_add'
];

/** Un paso del embudo «¿Cuántos llegan a cotizar?». */
export interface FunnelStep {
	event: CommerceEvent;
	label: string;
	count: number;
}

/** Pasos del embudo, en el orden en que una persona los recorre. */
export const funnelSteps: readonly { event: CommerceEvent; label: string }[] = [
	{ event: 'visit', label: 'Entraron' },
	// Una vez por sesión (no por producto), para que el embudo nunca supere a «Entraron».
	{ event: 'funnel_view', label: 'Vieron un producto' },
	{ event: 'funnel_add', label: 'Añadieron al carrito' },
	{ event: 'cart_view', label: 'Abrieron el carrito' },
	{ event: 'checkout_start', label: 'Empezaron a coordinar' },
	{ event: 'quote_sent', label: 'Enviaron por WhatsApp' }
];

/** Nombre claro del origen de una visita (`directo`, dominio o etiqueta `utm_source`). */
export function friendlySource(key: string): string {
	const raw = key.trim().toLowerCase().replace(/^www\./, '');
	if (raw === '' || raw === 'directo') return 'Directo o enlace guardado';
	if (/(^|\.)instagram\.com$/.test(raw) || raw === 'instagram' || raw === 'ig') return 'Instagram';
	if (/(^|\.)(facebook|fb)\.com$/.test(raw) || raw === 'fb.me' || raw === 'facebook' || raw === 'fb') return 'Facebook';
	if (/(^|\.)google\.[a-z.]+$/.test(raw) || raw === 'google') return 'Google';
	if (/(^|\.)tiktok\.com$/.test(raw) || raw === 'tiktok') return 'TikTok';
	if (raw === 'wa.me' || raw.includes('whatsapp')) return 'WhatsApp';
	return raw;
}

const deviceLabels: Record<string, string> = { celular: 'Celular', tableta: 'Tableta', computadora: 'Computadora' };

/** Nombre claro de una categoría de la tienda (`korean_paper` → «Papel Coreano»). */
export function friendlyCategory(key: string, names?: ReadonlyMap<string, string>): string {
	const named = names?.get(key);
	if (named !== undefined && named.trim() !== '') return named;
	return Object.hasOwn(categoryLabels, key) ? categoryLabels[key as keyof typeof categoryLabels] : key.replace(/_/g, ' ');
}

export interface Rank {
	label: string;
	count: number;
	/** Clave original (slug del producto) del primer registro agrupado; sirve para su miniatura. */
	key?: string;
}

/** Cotizaciones enviadas por día (`AAAA-MM-DD`, zona de la tienda), de la más antigua a hoy. */
export interface DailyCount {
	day: string;
	count: number;
}

export interface AnalyticsSummary {
	totalEvents: number;
	counts: Record<CommerceEvent, number>;
	topMissingSearches: Rank[];
	topViewedProducts: Rank[];
	topAddedProducts: Rank[];
	/** Últimos 7 días de `quote_sent` (siempre 7 entradas; 0 si no hubo). */
	dailyQuotes?: DailyCount[];
	/** Últimos 7 días de `visit` (siempre 7 entradas). */
	dailyVisits?: DailyCount[];
	/** Embudo de la ventana: de «Entraron» a «Enviaron por WhatsApp». */
	funnel?: FunnelStep[];
	/** Origen de las visitas, con nombres amigables y agrupados. */
	topSources?: Rank[];
	/** Dispositivos: celular, tableta y computadora (siempre los tres, aunque sea 0). */
	devices?: Rank[];
	/** Búsquedas más hechas (con o sin resultado). */
	topSearches?: Rank[];
	/** Categorías más vistas, con su nombre en la tienda. */
	topCategories?: Rank[];
	windowDays: number;
	/** `true` si se alcanzó el tope de lectura y el resumen puede estar incompleto. */
	truncated?: boolean;
}

export const analyticsWindowDays = 30;

/** Porcentaje (0–1) de cotizaciones enviadas, o `null` si no hay base para calcularlo. */
export function completionShare(summary: Pick<AnalyticsSummary, 'counts'>): number | null {
	return summary.counts.quote_sent + summary.counts.quote_abandoned === 0 ? null : completionRate(summary);
}

/** `quoteCompletionRate`: enviadas / (enviadas + abandonadas). */
export function completionRate(summary: Pick<AnalyticsSummary, 'counts'>): number {
	const sent = summary.counts.quote_sent;
	const total = sent + summary.counts.quote_abandoned;
	return total === 0 ? 0 : sent / total;
}

function rank(values: Map<string, number>, keys?: Map<string, string>): Rank[] {
	return [...values.entries()]
		.map(([label, count]) => (keys?.has(label) ? { label, count, key: keys.get(label) } : { label, count }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
		.slice(0, 10);
}

/** Suma las filas diarias de `commerce_event_counts`; los productos se muestran por nombre. */
/** Los 7 días que terminan hoy (zona de la tienda), como `AAAA-MM-DD`. */
export function lastWeekDays(now: Date): string[] {
	const lima = now.getTime() - 5 * 3600_000;
	return Array.from({ length: 7 }, (_, index) => new Date(lima - (6 - index) * 86_400_000).toISOString().slice(0, 10));
}

export function summarize(
	rows: readonly unknown[],
	productNames: ReadonlyMap<string, string>,
	windowDays = analyticsWindowDays,
	now = new Date(),
	categoryNames?: ReadonlyMap<string, string>
): AnalyticsSummary {
	const counts = Object.fromEntries(events.map((event) => [event, 0])) as Record<CommerceEvent, number>;
	const searches = new Map<string, number>();
	const views = new Map<string, number>();
	const viewKeys = new Map<string, string>();
	const week = lastWeekDays(now);
	const daily = new Map(week.map((day) => [day, 0]));
	const dailyVisits = new Map(week.map((day) => [day, 0]));
	const sources = new Map<string, number>();
	const devices = new Map<string, number>([['celular', 0], ['tableta', 0], ['computadora', 0]]);
	const allSearches = new Map<string, number>();
	const categories = new Map<string, number>();
	const added = new Map<string, number>();
	let total = 0;
	/** Producto que ya no existe: se agrupa como «Producto eliminado» en vez de mostrar su enlace. */
	const product = (key: string) => productNames.get(key) ?? (productNames.size > 0 && key.trim() !== '' ? 'Producto eliminado' : key);
	const bump = (map: Map<string, number>, key: string, amount: number) => {
		const trimmed = key.trim();
		const label = trimmed.length > 80 ? `${trimmed.slice(0, 77)}…` : trimmed;
		if (label !== '') map.set(label, (map.get(label) ?? 0) + amount);
	};
	for (const raw of rows) {
		const row = raw as { event?: string; item_key?: string; count?: number | string };
		const event = events.find((candidate) => candidate === row.event);
		const amount = Math.max(0, Number(row.count ?? 0));
		if (!event || !Number.isFinite(amount)) continue;
		total += amount;
		counts[event] += amount;
		const key = String(row.item_key ?? '');
		if (event === 'zero_result_search') bump(searches, key, amount);
		if (event === 'product_view') {
			const label = product(key).trim();
			bump(views, label, amount);
			if (label !== '' && !viewKeys.has(label)) viewKeys.set(label, key);
		}
		if (event === 'quote_sent') {
			const day = String((row as { day?: unknown }).day ?? '').slice(0, 10);
			if (daily.has(day)) daily.set(day, (daily.get(day) ?? 0) + amount);
		}
		if (event === 'product_added') bump(added, product(key), amount);
		if (event === 'visit') {
			const day = String((row as { day?: unknown }).day ?? '').slice(0, 10);
			if (dailyVisits.has(day)) dailyVisits.set(day, (dailyVisits.get(day) ?? 0) + amount);
		}
		if (event === 'visit_source') bump(sources, friendlySource(key), amount);
		if (event === 'visit_device' && devices.has(key)) devices.set(key, (devices.get(key) ?? 0) + amount);
		if (event === 'search') bump(allSearches, key, amount);
		if (event === 'category_view') bump(categories, friendlyCategory(key, categoryNames), amount);
	}
	return {
		totalEvents: total,
		counts,
		topMissingSearches: rank(searches),
		topViewedProducts: rank(views, viewKeys),
		topAddedProducts: rank(added),
		dailyQuotes: week.map((day) => ({ day, count: daily.get(day) ?? 0 })),
		dailyVisits: week.map((day) => ({ day, count: dailyVisits.get(day) ?? 0 })),
		funnel: funnelSteps.map(({ event, label }) => ({ event, label, count: counts[event] })),
		topSources: rank(sources),
		devices: [...devices.entries()].map(([name, count]) => ({ label: deviceLabels[name] ?? name, count })),
		topSearches: rank(allSearches),
		topCategories: rank(categories),
		windowDays
	};
}

/** Primer día de la ventana (`yyyy-MM-dd`) en la zona de la tienda. */
export function windowStart(now: Date, windowDays = analyticsWindowDays): string {
	const lima = new Date(now.getTime() - 5 * 3600_000 - windowDays * 86_400_000);
	return lima.toISOString().slice(0, 10);
}

export const analyticsPageSize = 1000;
export const analyticsMaxPages = 10;

export async function loadAnalytics(
	db: OpsDb,
	productNames: ReadonlyMap<string, string>,
	now = new Date(),
	categoryNames?: ReadonlyMap<string, string>
): Promise<AnalyticsSummary> {
	const all: unknown[] = [];
	let truncated = false;
	for (let page = 0; page < analyticsMaxPages; page += 1) {
		// Orden estable por la clave primaria (día, evento, producto): las páginas no repiten ni omiten filas.
		const { data, error } = await db
			.from('commerce_event_counts')
			.select('day, event, item_key, count')
			.gte('day', windowStart(now))
			.order('day', { ascending: false })
			.order('event', { ascending: true })
			.order('item_key', { ascending: true })
			.range(page * analyticsPageSize, page * analyticsPageSize + analyticsPageSize - 1);
		if (error) throw new OpsError(error.message, 'other');
		const rows = data ?? [];
		all.push(...rows);
		if (rows.length < analyticsPageSize) break;
		if (page === analyticsMaxPages - 1) truncated = true;
	}
	return { ...summarize(all, productNames, analyticsWindowDays, now, categoryNames), truncated };
}
