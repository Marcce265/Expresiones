import { describe, expect, it } from 'vitest';
import { friendlyCategory, friendlySource, lastWeekDays, summarize } from '../../src/lib/admin/analytics';

const now = new Date('2026-12-20T15:00:00Z');
const today = lastWeekDays(now)[6]!;
const old = '2026-12-01';

describe('Actividad: visitas, embudo, origen, dispositivo, búsquedas y categorías', () => {
	const rows = [
		{ day: today, event: 'visit', item_key: '', count: 10 },
		{ day: lastWeekDays(now)[3], event: 'visit', item_key: '', count: 5 },
		{ day: old, event: 'visit', item_key: '', count: 20 },
		{ day: today, event: 'product_view', item_key: 'a', count: 8 },
		{ day: today, event: 'product_added', item_key: 'a', count: 4 },
		{ day: today, event: 'funnel_view', item_key: '', count: 7 },
		{ day: today, event: 'funnel_add', item_key: '', count: 4 },
		{ day: today, event: 'cart_view', item_key: '', count: 3 },
		{ day: today, event: 'checkout_start', item_key: '', count: 2 },
		{ day: today, event: 'quote_sent', item_key: '', count: 1 },
		{ day: today, event: 'visit_source', item_key: 'l.instagram.com', count: 6 },
		{ day: today, event: 'visit_source', item_key: 'instagram.com', count: 2 },
		{ day: today, event: 'visit_source', item_key: 'directo', count: 4 },
		{ day: today, event: 'visit_source', item_key: 'google.com.pe', count: 3 },
		{ day: today, event: 'visit_device', item_key: 'celular', count: 12 },
		{ day: today, event: 'visit_device', item_key: 'computadora', count: 3 },
		{ day: today, event: 'visit_device', item_key: 'raro', count: 99 },
		{ day: today, event: 'search', item_key: 'cinta roja', count: 4 },
		{ day: old, event: 'search', item_key: 'cinta roja', count: 1 },
		{ day: today, event: 'search', item_key: 'limpiapipas', count: 7 },
		{ day: today, event: 'category_view', item_key: 'korean_paper', count: 5 },
		{ day: today, event: 'category_view', item_key: 'materials', count: 9 },
	];
	const summary = summarize(rows, new Map([['a', 'Producto A']]), 30, now);

	it('total de visitas y barras de 7 días', () => {
		expect(summary.counts.visit).toBe(35);
		expect(summary.dailyVisits).toHaveLength(7);
		expect(summary.dailyVisits![6]).toEqual({ day: today, count: 10 });
		expect(summary.dailyVisits![3]!.count).toBe(5);
		expect(summary.dailyVisits!.reduce((sum, d) => sum + d.count, 0)).toBe(15);
	});

	it('embudo en orden con su número', () => {
		expect(summary.funnel!.map((s) => [s.label, s.count])).toEqual([
			['Entraron', 35],
			['Vieron un producto', 7],
			['Añadieron al carrito', 4],
			['Abrieron el carrito', 3],
			['Empezaron a coordinar', 2],
			['Enviaron por WhatsApp', 1],
		]);
	});

	it('origen con nombres amigables y agrupado', () => {
		expect(summary.topSources).toEqual([
			{ label: 'Instagram', count: 8 },
			{ label: 'Directo o enlace guardado', count: 4 },
			{ label: 'Google', count: 3 },
		]);
	});

	it('dispositivos: siempre celular, tableta y computadora; ignora valores raros', () => {
		expect(summary.devices).toEqual([
			{ label: 'Celular', count: 12 },
			{ label: 'Tableta', count: 0 },
			{ label: 'Computadora', count: 3 },
		]);
	});

	it('búsquedas y categorías ordenadas y con nombre bonito', () => {
		expect(summary.topSearches).toEqual([
			{ label: 'limpiapipas', count: 7 },
			{ label: 'cinta roja', count: 5 },
		]);
		expect(summary.topCategories).toEqual([
			{ label: 'Materiales', count: 9 },
			{ label: 'Papel Coreano', count: 5 },
		]);
	});

	it('sin datos: todo en cero y sin errores', () => {
		const empty = summarize([], new Map(), 30, now);
		expect(empty.counts.visit).toBe(0);
		expect(empty.funnel!.every((s) => s.count === 0)).toBe(true);
		expect(empty.devices!.every((d) => d.count === 0)).toBe(true);
		expect(empty.topSources).toEqual([]);
	});

	it('nombres amigables', () => {
		const cases: [string, string][] = [
			['instagram.com', 'Instagram'], ['l.instagram.com', 'Instagram'], ['instagram', 'Instagram'],
			['facebook.com', 'Facebook'], ['m.facebook.com', 'Facebook'], ['lm.facebook.com', 'Facebook'],
			['google.com', 'Google'], ['google.com.pe', 'Google'], ['www.google.es', 'Google'],
			['tiktok.com', 'TikTok'], ['vm.tiktok.com', 'TikTok'], ['wa.me', 'WhatsApp'], ['api.whatsapp.com', 'WhatsApp'],
			['directo', 'Directo o enlace guardado'], ['', 'Directo o enlace guardado'], ['bing.com', 'bing.com'],
		];
		for (const [key, label] of cases) expect(friendlySource(key), key).toBe(label);
		expect(friendlySource('notgoogle.com')).toBe('notgoogle.com');
		expect(friendlyCategory('crowns')).toBe('Coronas');
		expect(friendlyCategory('otra_cosa')).toBe('otra cosa');
	});
});
