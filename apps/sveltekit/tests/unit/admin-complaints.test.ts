import { describe, expect, it } from 'vitest';
import {
	addBusinessDays,
	businessDaysBetween,
	complaintDeadline,
	complaintDueKey,
	filterComplaints,
	holidaysOf,
	isBusinessDay,
	limaKey,
	loadComplaints,
	mailSubject,
	mailtoUrl,
	parseComplaints,
	pendingCount,
	saveComplaintResponse,
	validateResponse,
	whatsappNumber,
	whatsappUrl,
	type Complaint
} from '../../src/lib/admin/complaints.ts';
import type { OpsDb } from '../../src/lib/admin/ops.ts';

const row = (extra: Record<string, unknown> = {}) => ({
	id: 'a', code: 'LR-2026-000001', created_at: '2026-12-01T15:00:00+00:00', kind: 'reclamo', consumer_name: 'Ana Prueba',
	doc_type: 'DNI', doc_number: '00000000', address: 'Calle 1', phone: '987 654 321', email: 'a@example.test', is_minor: false,
	guardian_name: null, good_type: 'producto', amount: '12.50', good_description: 'Ramo', detail: 'Detalle largo', request: 'Pido', status: 'pendiente',
	response: null, responded_at: null, ...extra
});

describe('días hábiles', () => {
	it('detecta fines de semana y feriados', () => {
		expect(isBusinessDay('2026-12-19')).toBe(false); // sábado
		expect(isBusinessDay('2026-12-20')).toBe(false); // domingo
		expect(isBusinessDay('2026-12-25')).toBe(false); // Navidad
		expect(isBusinessDay('2026-12-21')).toBe(true);
	});
	it('calcula Jueves y Viernes Santo', () => {
		expect(holidaysOf(2026).has('2026-04-02')).toBe(true);
		expect(holidaysOf(2026).has('2026-04-03')).toBe(true);
		expect(holidaysOf(2027).has('2027-03-25')).toBe(true);
		expect(holidaysOf(2027).has('2027-03-26')).toBe(true);
	});
	it('suma días hábiles sin contar el día de partida', () => {
		expect(addBusinessDays('2026-12-01', 1)).toBe('2026-12-02');
		expect(addBusinessDays('2026-12-04', 1)).toBe('2026-12-07'); // viernes -> lunes
		expect(addBusinessDays('2026-12-05', 1)).toBe('2026-12-07'); // sábado -> lunes
	});
	it('15 días hábiles desde el 1 de diciembre de 2026 saltan el 8, 9 y 25', () => {
		// Hábiles: 2,3,4,7,(8 y 9 feriados),10,11,14,15,16,17,18,21,22,23,24 -> el 15.º es el 24
		expect(complaintDueKey('2026-12-01T15:00:00+00:00')).toBe('2026-12-24');
	});
	it('usa la hora de Lima: 02:00 UTC del día 2 sigue siendo el 1', () => {
		expect(limaKey('2026-12-02T02:00:00+00:00')).toBe('2026-12-01');
		expect(complaintDueKey('2026-12-02T02:00:00+00:00')).toBe('2026-12-24');
	});
	it('cuenta días hábiles entre dos fechas', () => {
		expect(businessDaysBetween('2026-12-21', '2026-12-24')).toBe(3);
		expect(businessDaysBetween('2026-12-24', '2026-12-28')).toBe(1); // 25 feriado, fin de semana
		expect(businessDaysBetween('2026-12-24', '2026-12-24')).toBe(0);
	});
});

describe('estado del plazo', () => {
	const base = { createdAt: '2026-12-01T15:00:00+00:00', status: 'pendiente' as const };
	const at = (iso: string) => new Date(iso);
	it('en plazo, por vencer, vence hoy y vencido', () => {
		expect(complaintDeadline(base, at('2026-12-10T15:00:00Z'))).toMatchObject({ state: 'ok', remaining: 10 });
		expect(complaintDeadline(base, at('2026-12-18T15:00:00Z'))).toMatchObject({ state: 'ok', remaining: 4 });
		expect(complaintDeadline(base, at('2026-12-21T15:00:00Z'))).toMatchObject({ state: 'soon', remaining: 3 });
		expect(complaintDeadline(base, at('2026-12-24T15:00:00Z'))).toMatchObject({ state: 'soon', remaining: 0 });
		expect(complaintDeadline(base, at('2026-12-28T15:00:00Z'))).toMatchObject({ state: 'overdue', remaining: -1 });
	});
	it('una hoja respondida queda «done» aunque haya vencido', () => {
		expect(complaintDeadline({ ...base, status: 'respondido' }, at('2027-02-01T15:00:00Z')).state).toBe('done');
	});
});

describe('lectura y filtros', () => {
	it('ordena la más reciente primero y descarta filas sin datos mínimos', () => {
		const list = parseComplaints([row({ id: 'x', created_at: '2026-12-01T15:00:00Z' }), row({ id: 'y', created_at: '2026-12-05T15:00:00Z' }), { foo: 1 }, null, row({ id: 'z', created_at: 'no' })]);
		expect(list.map((item) => item.id)).toEqual(['y', 'x']);
		expect(list[0].amount).toBe(12.5);
	});
	it('filtra pendientes y respondidas y cuenta las pendientes', () => {
		const list = parseComplaints([row({ id: '1' }), row({ id: '2', status: 'respondido', response: 'ok', responded_at: '2026-12-02T10:00:00Z' })]);
		expect(pendingCount(list)).toBe(1);
		expect(filterComplaints(list, 'pending').map((item) => item.id)).toEqual(['1']);
		expect(filterComplaints(list, 'answered').map((item) => item.id)).toEqual(['2']);
		expect(filterComplaints(list, 'all')).toHaveLength(2);
	});
});

describe('respuesta', () => {
	it('valida vacío, largo y caracteres no permitidos', () => {
		expect(validateResponse('   ')).toMatch(/Escribe la respuesta/);
		expect(validateResponse('x'.repeat(3001))).toMatch(/muy larga/);
		expect(validateResponse('x'.repeat(3000))).toBeNull();
		for (const bad of ['<b>', 'a>b', '{a}', 'a}b']) expect(validateResponse(bad)).toMatch(/< > \{ \}/);
		expect(validateResponse('Lamentamos lo ocurrido; le enviaremos un cambio.')).toBeNull();
	});
	it('arma el número de WhatsApp', () => {
		expect(whatsappNumber('987 654 321')).toBe('51987654321');
		expect(whatsappNumber('+51 987-654-321')).toBe('51987654321');
		expect(whatsappNumber('0051987654321')).toBe('51987654321');
	});
	it('arma los enlaces de WhatsApp y correo con la respuesta', () => {
		const c = parseComplaints([row()])[0] as Complaint;
		const wa = new URL(whatsappUrl(c, ' Hola, ya lo resolvimos. '));
		expect(wa.origin + wa.pathname).toBe('https://wa.me/51987654321');
		expect(wa.searchParams.get('text')).toContain('LR-2026-000001');
		expect(wa.searchParams.get('text')).toContain('Hola, ya lo resolvimos.');
		const mail = mailtoUrl(c, 'Texto & más');
		expect(mail.startsWith('mailto:a@example.test?subject=')).toBe(true);
		const q = new URL(mail.replace('mailto:', 'http://x/')).searchParams;
		expect(q.get('subject')).toBe('Respuesta a su Hoja de Reclamación LR-2026-000001');
		expect(q.get('subject')).toBe(mailSubject(c.code));
		expect(q.get('body')).toContain('Texto & más');
		expect(q.get('body')).toContain('Ana Prueba');
	});
});

describe('base de datos', () => {
	function fakeDb(result: { data: unknown[] | null; error: { code?: string; message?: string } | null }) {
		const calls: { values?: Record<string, unknown>; eq?: [string, unknown]; table?: string } = {};
		const query = {
			order: () => query,
			range: () => Promise.resolve(result),
			eq: (...args: [string, unknown]) => {
				calls.eq = args;
				return query;
			},
			select: () => Promise.resolve(result)
		};
		const db = {
			from: (table: string) => {
				calls.table = table;
				return { select: () => query, update: (values: Record<string, unknown>) => ((calls.values = values), query) };
			}
		} as unknown as OpsDb;
		return { db, calls };
	}
	it('lee las hojas', async () => {
		const { db, calls } = fakeDb({ data: [row()], error: null });
		expect(await loadComplaints(db)).toHaveLength(1);
		expect(calls.table).toBe('complaints');
	});
	it('guarda solo status, response y responded_at', async () => {
		const now = new Date('2026-12-20T12:00:00Z');
		const { db, calls } = fakeDb({ data: [row({ status: 'respondido', response: 'Listo', responded_at: now.toISOString() })], error: null });
		const saved = await saveComplaintResponse(db, 'a', '  Listo  ', now);
		expect(Object.keys(calls.values!).sort()).toEqual(['responded_at', 'response', 'status']);
		expect(calls.values).toMatchObject({ status: 'respondido', response: 'Listo', responded_at: now.toISOString() });
		expect(calls.eq).toEqual(['id', 'a']);
		expect(saved.status).toBe('respondido');
	});
	it('rechaza respuestas inválidas sin llamar a la base y avisa si no se guardó', async () => {
		const { db, calls } = fakeDb({ data: [], error: null });
		await expect(saveComplaintResponse(db, 'a', '<x>')).rejects.toThrow(/< > \{ \}/);
		expect(calls.table).toBeUndefined();
		await expect(saveComplaintResponse(db, 'a', 'Listo')).rejects.toThrow(/No se pudo guardar/);
	});
});
