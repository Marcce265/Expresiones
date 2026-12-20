import { describe, expect, it } from 'vitest';
import {
	countByStatus,
	findQuoteByCode,
	formatLimaDateTime,
	formatLongDay,
	formatSoles,
	groupItems,
	itemCode,
	loadQuotes,
	normalizeQuoteCode,
	parseQuotes,
	productCount,
	productCountText,
	quoteWhatsappUrl,
	relativeTime,
	saveQuoteStatus,
	statusActions,
	telUrl,
	unitText,
	validateNote,
	mapUrl
} from '../../src/lib/admin/quotes';
import type { OpsDb } from '../../src/lib/admin/ops';
import { demoQuotes } from '../e2e/admin-mock';

describe('normalizeQuoteCode', () => {
	it.each([
		['COT-K7M2-9QXA', 'COT-K7M2-9QXA'],
		['cot-k7m2-9qxa', 'COT-K7M2-9QXA'],
		['  k7m2 9qxa ', 'COT-K7M2-9QXA'],
		['K7M29QXA', 'COT-K7M2-9QXA'],
		['cot k7m2-9qxa', 'COT-K7M2-9QXA'],
		['COTK7M29QXA', 'COT-K7M2-9QXA'],
		['K7M2-9QXA', 'COT-K7M2-9QXA']
	])('%s', (input, expected) => expect(normalizeQuoteCode(input)).toBe(expected));

	it.each(['', '   ', 'COT-', 'COT-K7M2', 'K7M2-9QX', 'K7M2-9QXAB', 'COT-K7M2-9QX0', 'COT-K7M2-9QXO', 'COT-K7M2-9Q1A', 'COT-K7M2-9QIA', 'COT-K7M2-9QLA'])('rechaza «%s»', (input) => expect(normalizeQuoteCode(input)).toBeNull());
});

describe('textos', () => {
	it('precios en soles', () => {
		expect(formatSoles(0)).toBe('S/ 0.00');
		expect(formatSoles(450)).toBe('S/ 4.50');
		expect(formatSoles(2900)).toBe('S/ 29.00');
		expect(formatSoles(123456)).toBe('S/ 1,234.56');
		expect(formatSoles(5)).toBe('S/ 0.05');
	});
	it('fecha y hora de Lima (UTC-5)', () => {
		expect(formatLimaDateTime('2026-12-20T23:40:00Z')).toBe('20/12/2026 18:40');
		expect(formatLimaDateTime('2026-12-21T03:10:00Z')).toBe('20/12/2026 22:10');
		expect(formatLimaDateTime('2026-12-21T05:30:00Z')).toBe('21/12/2026 00:30');
	});
	it('día escrito en español', () => {
		expect(formatLongDay('2026-12-26')).toBe('sábado 26 de diciembre de 2026');
		expect(formatLongDay('2027-01-01')).toBe('viernes 1 de enero de 2027');
	});
	it('fecha relativa', () => {
		const now = new Date('2026-12-20T20:00:00Z'); // 15:00 en Lima
		expect(relativeTime('2026-12-20T19:59:30Z', now)).toBe('hace un momento');
		expect(relativeTime('2026-12-20T19:59:00Z', now)).toBe('hace 1 minuto');
		expect(relativeTime('2026-12-20T19:15:00Z', now)).toBe('hace 45 minutos');
		expect(relativeTime('2026-12-20T18:00:00Z', now)).toBe('hace 2 horas');
		expect(relativeTime('2026-12-20T19:00:00Z', now)).toBe('hace 1 hora');
		expect(relativeTime('2026-12-19T23:40:00Z', now)).toBe('ayer 18:40');
		expect(relativeTime('2026-12-17T20:00:00Z', now)).toBe('hace 3 días');
		expect(relativeTime('2026-12-01T20:00:00Z', now)).toBe('01/12/2026');
	});
	it('ayer en Lima aunque en UTC ya sea hoy', () => {
		const now = new Date('2026-12-21T02:00:00Z'); // 21:00 del 20 en Lima
		expect(relativeTime('2026-12-20T03:00:00Z', now)).toBe('ayer 22:00');
	});
	it('enlaces del cliente', () => {
		expect(quoteWhatsappUrl('987 654 321', 'COT-K7M2-9QXA', 'Ana')).toContain('https://wa.me/51987654321?text=');
		expect(decodeURIComponent(quoteWhatsappUrl('987654321', 'COT-K7M2-9QXA', 'Ana'))).toContain('cotización COT-K7M2-9QXA');
		expect(quoteWhatsappUrl('+51 987 654 321', 'C', 'A')).toContain('wa.me/51987654321');
		expect(telUrl('987 654-321')).toBe('tel:987654321');
		expect(mapUrl(-16.4, -71.53)).toBe('https://www.google.com/maps/search/?api=1&query=-16.4,-71.53');
	});
	it('nota: largo y signos', () => {
		expect(validateNote('Pagó el adelanto')).toBeNull();
		expect(validateNote('a'.repeat(501))).toContain('muy larga');
		expect(validateNote('hola <b>')).toContain('< > { }');
	});
});

describe('lectura y agrupación', () => {
	const quotes = parseQuotes(demoQuotes(new Date('2026-12-20T20:00:00Z')));
	const byCode = (code: string) => quotes.find((quote) => quote.code === code)!;

	it('lee las cotizaciones de ejemplo, la más nueva primero', () => {
		expect(quotes).toHaveLength(5);
		expect(quotes[0].code).toBe('COT-K7M2-9QXA');
		expect(quotes.map((quote) => quote.status)).toEqual(['pendiente', 'pendiente', 'confirmada', 'cancelada', 'entregada']);
	});
	it('agrupa las líneas del mismo producto', () => {
		const groups = groupItems(byCode('COT-K7M2-9QXA').items);
		expect(groups.map((group) => [group.name, group.lines.length])).toEqual([['LIMPIAPIPAS PREMIUM', 2], ['CINTA SATINADA 100 M', 1]]);
		expect(groups[0].totalCents).toBe(2 * 12 * 450);
		const big = byCode('COT-D9SE-N2VB');
		expect(big.items).toHaveLength(8);
		expect(productCount(big)).toBe(6);
		expect(productCountText(1)).toBe('1 producto');
		expect(productCountText(6)).toBe('6 productos');
	});
	it('las líneas conservan orden y sumas', () => {
		for (const quote of quotes) {
			expect(groupItems(quote.items).flatMap((group) => group.lines)).toHaveLength(quote.items.length);
			expect(quote.subtotalCents).toBe(quote.items.reduce((sum, item) => sum + item.totalCents, 0));
			expect(quote.totalCents).toBe(quote.subtotalCents + quote.shippingCents);
		}
	});
	it('presentación, código y datos de entrega', () => {
		const perlas = byCode('COT-P4RT-HW83');
		expect(unitText(perlas.items[0])).toBe('Paquete (100 unidades)');
		expect(itemCode(perlas.items[0])).toBe('CAT-128');
		expect(itemCode(byCode('COT-W6YC-3JFG').items[0])).toBe('CAT-086');
		expect(perlas.delivery.method).toBe('shalom');
		expect(perlas.delivery.agency).toMatchObject({ name: 'SHALOM AREQUIPA – AV. EJEMPLO', lat: -16.4, lng: -71.53 });
		expect(perlas.shippingCents).toBe(500);
		expect(perlas.customer.dni).toBe('00000022');
		expect(byCode('COT-K7M2-9QXA').customer.fields).toEqual([{ label: 'Para qué lo necesita', value: 'Ramos para San Valentín (dato de ejemplo)' }]);
		expect(byCode('COT-K7M2-9QXA').items[0]).toMatchObject({ tierLabel: 'DESDE 12', colorHex: '#4b5320' });
	});
	it('ignora filas sin datos mínimos y colores raros', () => {
		expect(parseQuotes([null, {}, { id: 'x', code: 'COT-AAAA-BBBB', created_at: 'no' }])).toEqual([]);
		const [row] = parseQuotes([{ id: 'x', code: 'COT-AAAA-BBBB', created_at: '2026-12-20T10:00:00Z', status: 'rara', customer: {}, delivery: { method: 'otro' }, items: [{ family_name: 'A', color_hex: 'rojo' }, 5] }]);
		expect(row.status).toBe('pendiente');
		expect(row.delivery.method).toBe('pickup');
		expect(row.items).toHaveLength(1);
		expect(row.items[0].colorHex).toBeNull();
	});
	it('cuenta por estado y ofrece los botones correctos', () => {
		expect(countByStatus(['pendiente', 'pendiente', 'entregada', 'cancelada', 'rara'])).toEqual({ pendiente: 2, confirmada: 0, entregada: 1, cancelada: 1, todas: 5 });
		expect(statusActions('pendiente').map((a) => a.label)).toEqual(['Confirmar', 'Marcar entregada', 'Cancelar']);
		expect(statusActions('confirmada').map((a) => a.label)).toEqual(['Marcar entregada', 'Cancelar', 'Volver a pendiente']);
		expect(statusActions('cancelada').map((a) => a.label)).toEqual(['Confirmar', 'Marcar entregada', 'Volver a pendiente']);
		expect(statusActions('pendiente').find((a) => a.to === 'cancelada')?.confirm).toBe(true);
	});
});

/** Base simulada mínima: devuelve filas y registra las llamadas. */
function fakeDb(rows: unknown[], log: { calls: string[]; update?: Record<string, unknown> }, failWith?: { code: string; message: string }): OpsDb {
	const query = (filters: string[]) => {
		const q = {
			eq: (column: string, value: unknown) => query([...filters, `${column}=${String(value)}`]),
			order: () => q,
			limit: () => q,
			gte: () => q,
			range: (from: number, to: number) => {
				log.calls.push([...filters, `range=${from}-${to}`].join('&'));
				return q;
			},
			then: (resolve: (value: unknown) => unknown) => {
				log.calls.push(filters.join('&'));
				return Promise.resolve(resolve({ data: failWith ? null : rows, error: failWith ?? null }));
			}
		};
		return q;
	};
	return {
		from: () => ({
			select: () => query([]) as never,
			update: (values: Record<string, unknown>) => {
				log.update = values;
				const u = {
					eq: () => u,
					select: () => Promise.resolve({ data: failWith ? null : rows.map((row) => ({ ...(row as object), ...values })), error: failWith ?? null })
				};
				return u as never;
			}
		})
	};
}

describe('base de datos', () => {
	const rows = demoQuotes(new Date('2026-12-20T20:00:00Z'));
	it('lista con filtro de estado y página de 50', async () => {
		const log = { calls: [] as string[] };
		const page = await loadQuotes(fakeDb(rows, log), 'pendiente', 50);
		expect(log.calls[0]).toContain('status=pendiente');
		expect(log.calls[0]).toContain('range=50-99');
		expect(page.quotes).toHaveLength(5);
		expect(page.hasMore).toBe(false);
		const full = await loadQuotes(fakeDb(Array.from({ length: 50 }, (_, i) => ({ ...(rows[0] as object), id: `q${i}` })), { calls: [] }), 'todas');
		expect(full.hasMore).toBe(true);
	});
	it('busca por código y devuelve null si no existe', async () => {
		const log = { calls: [] as string[] };
		expect((await findQuoteByCode(fakeDb([rows[1]], log), 'COT-P4RT-HW83'))?.code).toBe('COT-P4RT-HW83');
		expect(log.calls[0]).toContain('code=COT-P4RT-HW83');
		expect(await findQuoteByCode(fakeDb([], { calls: [] }), 'COT-AAAA-BBBB')).toBeNull();
	});
	it('guarda solo estado, nota y fecha del cambio', async () => {
		const log = { calls: [] as string[], update: undefined as Record<string, unknown> | undefined };
		const saved = await saveQuoteStatus(fakeDb([rows[0]], log), 'quote-0001', 'confirmada', '  Pagó  ', new Date('2026-12-20T20:00:00Z'));
		expect(Object.keys(log.update ?? {}).sort()).toEqual(['status', 'status_changed_at', 'status_note']);
		expect(log.update).toMatchObject({ status: 'confirmada', status_note: 'Pagó', status_changed_at: '2026-12-20T20:00:00.000Z' });
		expect(saved.status).toBe('confirmada');
		await saveQuoteStatus(fakeDb([rows[0]], log), 'quote-0001', 'pendiente', '   ');
		expect(log.update?.['status_note']).toBeNull();
	});
	it('rechaza notas malas y explica los errores sin palabras técnicas', async () => {
		await expect(saveQuoteStatus(fakeDb([rows[0]], { calls: [] }), 'q', 'confirmada', '<b>')).rejects.toThrow('< > { }');
		await expect(saveQuoteStatus(fakeDb([], { calls: [] }), 'q', 'confirmada', '')).rejects.toThrow('No se pudo guardar el estado');
		await expect(loadQuotes(fakeDb([], { calls: [] }, { code: '42501', message: 'permission denied for table quotes' }), 'todas')).rejects.toThrow(/cotizaciones/);
	});
});
