import { fetchAll, type OpsDb } from './ops.ts';

export type CommerceEvent = 'zero_result_search' | 'product_view' | 'product_added' | 'quote_abandoned' | 'quote_sent';
const events: readonly CommerceEvent[] = ['zero_result_search', 'product_view', 'product_added', 'quote_abandoned', 'quote_sent'];

export interface Rank {
	label: string;
	count: number;
}

export interface AnalyticsSummary {
	totalEvents: number;
	counts: Record<CommerceEvent, number>;
	topMissingSearches: Rank[];
	topViewedProducts: Rank[];
	topAddedProducts: Rank[];
	windowDays: number;
}

export const analyticsWindowDays = 30;

/** `quoteCompletionRate`: enviadas / (enviadas + abandonadas). */
export function completionRate(summary: Pick<AnalyticsSummary, 'counts'>): number {
	const sent = summary.counts.quote_sent;
	const total = sent + summary.counts.quote_abandoned;
	return total === 0 ? 0 : sent / total;
}

function rank(values: Map<string, number>): Rank[] {
	return [...values.entries()]
		.map(([label, count]) => ({ label, count }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
		.slice(0, 10);
}

/** Suma las filas diarias de `commerce_event_counts`; los productos se muestran por nombre. */
export function summarize(rows: readonly unknown[], productNames: ReadonlyMap<string, string>, windowDays = analyticsWindowDays): AnalyticsSummary {
	const counts = Object.fromEntries(events.map((event) => [event, 0])) as Record<CommerceEvent, number>;
	const searches = new Map<string, number>();
	const views = new Map<string, number>();
	const added = new Map<string, number>();
	let total = 0;
	const bump = (map: Map<string, number>, key: string, amount: number) => {
		const label = key.trim();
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
		if (event === 'product_view') bump(views, productNames.get(key) ?? key, amount);
		if (event === 'product_added') bump(added, productNames.get(key) ?? key, amount);
	}
	return { totalEvents: total, counts, topMissingSearches: rank(searches), topViewedProducts: rank(views), topAddedProducts: rank(added), windowDays };
}

/** Primer día de la ventana (`yyyy-MM-dd`) en la zona de la tienda. */
export function windowStart(now: Date, windowDays = analyticsWindowDays): string {
	const lima = new Date(now.getTime() - 5 * 3600_000 - windowDays * 86_400_000);
	return lima.toISOString().slice(0, 10);
}

export async function loadAnalytics(db: OpsDb, productNames: ReadonlyMap<string, string>, now = new Date()): Promise<AnalyticsSummary> {
	const rows = await fetchAll(() =>
		db
			.from('commerce_event_counts')
			.select('day, event, item_key, count')
			.gte('day', windowStart(now))
			.order('day', { ascending: false })
	);
	return summarize(rows, productNames);
}
