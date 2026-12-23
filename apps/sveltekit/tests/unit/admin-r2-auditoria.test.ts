import { afterEach, describe, expect, it } from 'vitest';
import { auditDayHeading, buildEntries, countByFilter, detailOf, fieldLabel, formatAuditClock, formatAuditDate, formatAuditValue, loadAuditPage, mergeAuditRows, parseAuditRows, type AuditRow } from '../../src/lib/admin/audit.ts';
import { completionShare, loadAnalytics, summarize } from '../../src/lib/admin/analytics.ts';

const originalTz = process.env.TZ;
afterEach(() => {
	if (originalTz === undefined) delete process.env.TZ;
	else process.env.TZ = originalTz;
});

const entryFor = (before: Record<string, unknown>, after: Record<string, unknown>, table = 'families') =>
	buildEntries(parseAuditRows([{ id: 1, occurred_at: '2026-12-16T01:34:00Z', actor_id: 'u1', table_name: table, row_id: 'f1', action: 'update', before_data: before, after_data: after }]), { familyNames: new Map(), currentUserId: 'u1', currentEmail: 'a@b.c' })[0];

describe('AUD-04 hora de Lima', () => {
	it.each(['America/Lima', 'Asia/Tokyo', 'Europe/Madrid'])('formatea igual con el sistema en %s', (tz) => {
		process.env.TZ = tz;
		const date = new Date('2026-12-16T12:00:00Z');
		expect(formatAuditDate(date)).toBe('16/12/2026 · 07:00');
		expect(formatAuditClock(date)).toBe('07:00');
	});
	it('Hoy y Ayer se calculan con el día de Lima', () => {
		process.env.TZ = 'Asia/Tokyo';
		const now = new Date('2026-12-17T03:00:00Z'); // 16/12 22:00 en Lima
		expect(auditDayHeading(new Date('2026-12-17T02:00:00Z'), now)).toBe('Hoy');
		expect(auditDayHeading(new Date('2026-12-16T04:00:00Z'), now)).toBe('Ayer'); // 15/12 23:00 en Lima
	});
	it('ayer y fecha larga', () => {
		const now = new Date('2026-12-17T15:00:00Z');
		expect(auditDayHeading(new Date('2026-12-16T15:00:00Z'), now)).toBe('Ayer');
		expect(auditDayHeading(new Date('2026-12-10T15:00:00Z'), now)).toMatch(/10 de diciembre de 2026/);
	});
});

describe('AUD-02 etiquetas y valores', () => {
	it('traduce campos y formatea precios, Sí/No y listas', () => {
		expect(fieldLabel('base_price')).toBe('Precio base');
		expect(fieldLabel('algo_raro')).toBe('Otro dato');
		expect(fieldLabel('texts.home.title')).toBe('Portada · Título principal');
		expect(fieldLabel('deliveryWeekdays.pickup')).toBe('Días de entrega (recojo)');
		expect(formatAuditValue('base_price', 4)).toBe('S/ 4.00');
		expect(formatAuditValue('base_price', 3.5)).toBe('S/ 3.50');
		expect(formatAuditValue('active', true)).toBe('Sí');
		expect(formatAuditValue('active', false)).toBe('No');
		expect(formatAuditValue('tags', ['A', 'B'])).toBe('A, B');
		expect(formatAuditValue('description', '')).toBe('(vacío)');
		expect(formatAuditValue('stock_status', 'low_stock')).toBe('Pocas unidades');
		expect(formatAuditValue('deliveryWeekdays.pickup', [3, 7])).toBe('Miércoles, Domingo');
		expect(formatAuditValue('x', '2026-12-16')).toBe('16/12/2026');
	});
	it('oculta ids y rutas, y resume la foto', () => {
		const entry = entryFor({ name: 'A', family_id: 'x', cover_path: 'a.webp', cover_thumb_path: 'a-t.webp', base_price: 3 }, { name: 'A', family_id: 'y', cover_path: 'b.webp', cover_thumb_path: 'b-t.webp', base_price: 4 });
		const changes = detailOf(entry)[0].changes;
		expect(changes).toContainEqual({ field: 'Precio base', before: 'S/ 3.00', after: 'S/ 4.00' });
		expect(changes.filter((c) => c.text === 'Foto cambiada')).toHaveLength(1);
		expect(JSON.stringify(changes)).not.toMatch(/family_id|cover_|\.webp/);
	});
});

describe('AUD-17 producto eliminado', () => {
	it('etiqueta «Producto eliminado» si la familia ya no existe', () => {
		const rows = parseAuditRows([{ id: 1, occurred_at: '2026-12-16T01:00:00Z', actor_id: 'u', table_name: 'variants', row_id: 'v', action: 'update', before_data: { family_id: 'gone', name: 'a' }, after_data: { family_id: 'gone', name: 'b' } }]);
		const [entry] = buildEntries(rows, { familyNames: new Map([['f1', 'X']]), currentUserId: null, currentEmail: '' });
		expect(entry.label).toBe('Producto eliminado');
	});
	it('Actividad agrupa productos borrados', () => {
		const s = summarize([{ event: 'product_view', item_key: 'viejo-1', count: 2 }, { event: 'product_view', item_key: 'viejo-2', count: 1 }], new Map([['a', 'A']]));
		expect(s.topViewedProducts).toMatchObject([{ label: 'Producto eliminado', count: 3 }]);
	});
});

describe('AUD-06 contadores y AUD-09 porcentaje', () => {
	it('cuenta por filtro', () => {
		const entries = [entryFor({ name: 'a' }, { name: 'b' }), entryFor({ data: { whatsappNumber: '1' } }, { data: { whatsappNumber: '2' } }, 'site_settings')];
		expect(countByFilter(entries)).toEqual({ all: 2, product: 1, content: 1, delivery: 0, other: 0 });
	});
	it('sin cotizaciones no hay porcentaje', () => {
		expect(completionShare(summarize([], new Map()))).toBeNull();
		expect(completionShare(summarize([{ event: 'quote_sent', count: 1 }, { event: 'quote_abandoned', count: 3 }], new Map()))).toBe(0.25);
	});
});

function fakeDb(pages: unknown[][], calls: { lt: unknown[]; orders: string[]; ranges: unknown[] }) {
	let page = 0;
	const query: any = {
		select: () => query,
		eq: () => query,
		lt: (c: string, v: unknown) => (calls.lt.push([c, v]), query),
		gte: () => query,
		order: (c: string) => (calls.orders.push(c), query),
		limit: () => query,
		range: (a: number, b: number) => (calls.ranges.push([a, b]), query),
		then: (resolve: (v: unknown) => unknown) => resolve({ data: pages[page++] ?? [], error: null })
	};
	return { from: () => query } as any;
}
const raw = (id: number, at: string) => ({ id, occurred_at: at, actor_id: 'u', table_name: 'families', row_id: 'f', action: 'update', before_data: {}, after_data: {} });

describe('AUD-07 paginación', () => {
	it('no parte una acción entre páginas y pide la siguiente con before', async () => {
		const calls = { lt: [] as unknown[], orders: [] as string[], ranges: [] as unknown[] };
		const db = fakeDb([[raw(5, '2026-12-16T03:00:00Z'), raw(4, '2026-12-16T02:00:00Z'), raw(3, '2026-12-16T01:00:00Z'), raw(2, '2026-12-16T01:00:00Z')]], calls);
		const page = await loadAuditPage(db, { limit: 4 });
		expect(page.rows.map((r) => r.id)).toEqual([5, 4]);
		expect(page.hasMore).toBe(true);
		expect(page.before).toBe('2026-12-16T02:00:00Z');
		expect(calls.orders).toEqual(['occurred_at', 'id']);
		await loadAuditPage(fakeDb([[]], calls), { before: page.before, limit: 4 });
		expect(calls.lt).toEqual([['occurred_at', '2026-12-16T02:00:00Z']]);
	});
	it.each([299, 300, 301, 601])('recupera %i filas simultáneas sin perder la operación anterior', async (count) => {
		const calls = { lt: [] as unknown[], orders: [] as string[], ranges: [] as unknown[] };
		const at = '2026-12-22T10:00:00Z';
		const group = Array.from({ length: count }, (_, index) => raw(count - index, at));
		const previous = raw(0, '2026-12-21T10:00:00Z');
		// Al llegar a 300 filas se vuelve a consultar el mismo instante por id.
		const pages = [group.slice(0, 300)];
		for (let offset = 300; offset <= count; offset += 300) pages.push(group.slice(offset, offset + 300));
		const db = fakeDb([...pages, [previous]], calls);
		const page = await loadAuditPage(db);
		expect(page.rows.map((r) => r.id)).toEqual(group.map((r) => r.id));
		expect(page.before).toBe(at);
		expect(page.hasMore).toBe(count >= 300);
		if (page.hasMore) {
			const next = await loadAuditPage(db, { before: page.before });
			expect(next.rows.map((r) => r.id)).toEqual([0]);
			expect(calls.lt).toEqual([
				...group.filter((_, i) => (i + 1) % 300 === 0).map((row) => ['id', row.id]),
				['occurred_at', at]
			]);
		}
	});
	it('página no llena: no hay más', async () => {
		const page = await loadAuditPage(fakeDb([[raw(1, '2026-12-16T03:00:00Z')]], { lt: [], orders: [], ranges: [] }), { limit: 4 });
		expect(page.hasMore).toBe(false);
	});
	it('une páginas sin repetir y en orden', () => {
		const a = parseAuditRows([raw(5, '2026-12-16T03:00:00Z'), raw(4, '2026-12-16T02:00:00Z')]) as AuditRow[];
		const b = parseAuditRows([raw(4, '2026-12-16T02:00:00Z'), raw(3, '2026-12-16T01:00:00Z')]) as AuditRow[];
		expect(mergeAuditRows(a, b).map((r) => r.id)).toEqual([5, 4, 3]);
	});
});

describe('AUD-13 actividad', () => {
	it('ordena por la clave primaria y avisa si se alcanza el tope', async () => {
		const orders: string[] = [];
		const full = Array.from({ length: 1000 }, () => ({ day: '2026-12-16', event: 'product_view', item_key: 'a', count: 1 }));
		const query: any = { select: () => query, gte: () => query, order: (c: string) => (orders.push(c), query), range: () => query, then: (r: any) => r({ data: full, error: null }) };
		const summary = await loadAnalytics({ from: () => query } as any, new Map([['a', 'A']]));
		expect(orders.slice(0, 3)).toEqual(['day', 'event', 'item_key']);
		expect(summary.truncated).toBe(true);
		expect(summary.counts.product_view).toBe(10_000);
	});
});
