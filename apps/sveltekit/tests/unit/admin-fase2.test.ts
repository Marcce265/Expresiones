import { describe, expect, it } from 'vitest';
import { OpsError, patchSingleton, type OpsDb } from '../../src/lib/admin/ops.ts';
import { applySchedule, hourlySlots, rangeForSlots, rangeLabel, scheduleFormFrom, validateRange } from '../../src/lib/admin/schedule.ts';
import {
	applyCart, applyHero, applyTextsForm, initialCheckoutFields, isEssentialField, moveField, textsFormFrom, validateAppliedField, validateCartForm, validateHero, validateTextsForm, validateWhatsapp
} from '../../src/lib/admin/settings.ts';
import { buildEntries, changedKeys, detailOf, filterEntries, formatAuditDate, parseAuditRows } from '../../src/lib/admin/audit.ts';
import { completionRate, summarize, windowStart } from '../../src/lib/admin/analytics.ts';

/** Base simulada de una fila única con control de `updated_at`. */
function fakeDb(initial: Record<string, unknown>, updatedAt = 'T1', rls = true) {
	const state = { data: initial, updatedAt, writes: [] as unknown[] };
	const db: OpsDb = {
		from: () => ({
			select: () => {
				const q: any = { eq: () => q, then: (ok: any) => Promise.resolve({ data: [{ data: state.data, updated_at: state.updatedAt }], error: null }).then(ok) };
				return q;
			},
			update: (values) => {
				const filters: Record<string, unknown> = {};
				const u: any = {
					eq: (c: string, v: unknown) => ((filters[c] = v), u),
					select: () => {
						if (!rls || filters['updated_at'] !== state.updatedAt) return Promise.resolve({ data: [], error: null });
						state.writes.push(values);
						state.data = values['data'] as Record<string, unknown>;
						state.updatedAt = 'T2';
						return Promise.resolve({ data: [{ data: state.data, updated_at: state.updatedAt }], error: null });
					}
				};
				return u;
			}
		})
	};
	return { db, state };
}

describe('guardado de configuración con control de versión', () => {
	it('fusiona sin perder claves desconocidas y sube la versión', async () => {
		const { db, state } = fakeDb({ texts: { a: '1' }, extra: true });
		const saved = await patchSingleton(db, 'site_settings', (data) => ({ ...data, whatsappNumber: '51999' }), 'T1');
		expect(saved.data).toEqual({ texts: { a: '1' }, extra: true, whatsappNumber: '51999' });
		expect(state.updatedAt).toBe('T2');
	});
	it('avisa si otra persona cambió la fila', async () => {
		const { db } = fakeDb({}, 'T9');
		await expect(patchSingleton(db, 'availability', (d) => d, 'T1')).rejects.toMatchObject({ kind: 'conflict' });
	});
	it('sin permiso (RLS no actualiza filas) se distingue del conflicto', async () => {
		const { db } = fakeDb({}, 'T1', false);
		const error = await patchSingleton(db, 'site_settings', (d) => d, 'T1').catch((e) => e);
		expect(error).toBeInstanceOf(OpsError);
		expect(error.kind).toBe('forbidden');
	});
});

describe('días y horarios de entrega', () => {
	const data = {
		weeklyCapacityPoints: { '1': 24 },
		overridesByDate: { '2026-12-25': { isClosed: true } },
		deliveryWeekdays: { pickup: [3, 7], shalom: [1] },
		pickupTimeSlotsByWeekday: { '3': ['12:00 - 13:00', '13:00 - 14:00'], '7': ['12:00 - 17:00'] }
	};
	it('franjas por hora y rango', () => {
		expect(hourlySlots(720, 1020)).toHaveLength(5);
		expect(hourlySlots(720, 750)).toEqual(['12:00 - 12:30']);
		expect(rangeForSlots(hourlySlots(720, 1020))).toEqual({ start: 720, end: 1020 });
		expect(rangeLabel([])).toBe('Definir horario');
		expect(rangeLabel(hourlySlots(720, 1020))).toBe('12:00 – 17:00');
		expect(validateRange(600, 600)).toBe('La hora final debe ser posterior a la hora inicial.');
		expect(validateRange(600, 601)).toBeNull();
	});
	it('guarda conservando capacidad, excepciones y reservas', () => {
		const form = scheduleFormFrom(data);
		expect(form.pickupDays).toEqual([3, 7]);
		form.pickupDays.push(5);
		form.slotsByWeekday[5] = hourlySlots(480, 600);
		const next = applySchedule({ ...data, updatedAt: 'x', reservedPointsByDate: { '2026-12-20': 3 } }, form) as any;
		expect(next.weeklyCapacityPoints).toEqual({ '1': 24 });
		expect(next.overridesByDate).toEqual({ '2026-12-25': { isClosed: true } });
		expect(next.reservedPointsByDate).toEqual({ '2026-12-20': 3 });
		expect(next.updatedAt).toBeUndefined();
		expect(next.deliveryWeekdays).toEqual({ pickup: [3, 5, 7], shalom: [1] });
		expect(Object.keys(next.pickupTimeSlotsByWeekday)).toEqual(['3', '5', '7']);
		expect(next.pickupTimeSlots[0]).toBe('08:00 - 09:00');
	});
	it('ida y vuelta sin cambios deja los días y horarios iguales', () => {
		const next = applySchedule(data, scheduleFormFrom(data)) as any;
		expect(next.deliveryWeekdays).toEqual(data.deliveryWeekdays);
		expect(next.pickupTimeSlotsByWeekday).toEqual(data.pickupTimeSlotsByWeekday);
	});
});

describe('contenido de la web y portada', () => {
	const data = { whatsappNumber: '51956744914', texts: { 'brand.name': 'Expresiones', 'home.title': 'Hola' }, other: 1 };
	it('muestra lo vigente y valida', () => {
		const form = textsFormFrom(data);
		expect(form.values['home.title']).toBe('Hola');
		expect(form.values['catalog.emptyTitle']).toBe('No encontramos productos');
		expect(validateWhatsapp('1234567')).toBe('Escribe tu celular de 9 dígitos, por ejemplo 956 744 914.');
		expect(validateWhatsapp('51 956 744 914')).toBeNull();
		expect(validateTextsForm({ ...form, values: { ...form.values, 'brand.name': ' ' } }).brandName).toBe('Este campo es obligatorio.');
	});
	it('solo escribe lo que cambió', () => {
		const original = textsFormFrom(data);
		expect(applyTextsForm(data, original, structuredClone(original))).toEqual(data);
		const edited = structuredClone(original);
		edited.values['home.title'] = ' Nuevo ';
		edited.whatsapp = '+51 999 888 777';
		const next = applyTextsForm(data, original, edited) as any;
		expect(next.texts['home.title']).toBe('Nuevo');
		expect(next.texts['catalog.emptyTitle']).toBeUndefined();
		expect(next.whatsappNumber).toBe('51999888777');
		expect(next.other).toBe(1);
	});
	it('portada: obligatorios y URL de imagen', () => {
		expect(validateHero({ adminDescription: 'a', eyebrow: '', title: '', subtitle: 's', imageUrl: null })).toBe('Completa el título y la descripción.');
		const next = applyHero(data, { adminDescription: 'a', eyebrow: 'e', title: 't', subtitle: 's', imageUrl: 'https://x/site/home/1.webp' }) as any;
		expect(next.texts['home.heroImage']).toBe('https://x/site/home/1.webp');
		expect(next.texts['brand.name']).toBe('Expresiones');
	});
});

describe('formulario del carrito', () => {
	it('agrega los datos de contacto que falten y protege los esenciales', () => {
		const fields = initialCheckoutFields([{ id: 'field_x', label: 'Color', icon: 'palette', scope: 'both' }]);
		expect(fields.map((f) => f.id)).toEqual(['field_name', 'field_last_name', 'field_phone', 'field_dni', 'field_x']);
		expect(isEssentialField(fields[0])).toBe(true);
		expect(isEssentialField(fields[1])).toBe(false);
		expect(moveField([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
		expect(moveField([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
	});
	it('mensajes de validación del original', () => {
		const fields = initialCheckoutFields([]);
		expect(validateAppliedField(fields, null, { ...fields[0], label: 'Fecha de nacimiento' })).toBe('Ese nombre está reservado para el sistema.');
		expect(validateAppliedField(fields, null, { ...fields[0], label: ' nombre ' })).toBe('Ya existe un campo con ese nombre.');
		expect(validateAppliedField(fields, 0, { ...fields[0] })).toBeNull();
		const base = { address: 'x', editingField: false, pickupDays: [1], shalomDays: [1], slotsByWeekday: { 1: ['10:00 - 11:00'] }, fields };
		expect(validateCartForm({ ...base, address: ' ' })).toEqual({ address: 'Este campo es obligatorio.' });
		expect(validateCartForm({ ...base, editingField: true }).notice).toMatch(/Aplica o cancela/);
		expect(validateCartForm({ ...base, shalomDays: [] }).notice).toBe('Selecciona al menos un día para cada forma de entrega.');
		expect(validateCartForm({ ...base, slotsByWeekday: {} }).notice).toBe('Define un horario de inicio y fin para cada día de recojo.');
		expect(validateCartForm({ ...base, fields: [...fields, { ...fields[0], id: 'dup' }] }).notice).toBe('Cada campo adicional debe tener un nombre diferente.');
		expect(validateCartForm(base)).toEqual({});
	});
	it('publica ubicación y campos (todos obligatorios) sin tocar los textos', () => {
		const fields = initialCheckoutFields([]);
		const next = applyCart({ texts: { a: 'b' } }, { name: 'Local', address: ' Calle 1 ', latitude: 1, longitude: 2 }, fields) as any;
		expect(next.texts).toEqual({ a: 'b' });
		expect(next.pickupLocation).toEqual({ name: 'Local', address: 'Calle 1', latitude: 1, longitude: 2 });
		expect(next.checkoutFields.every((f: any) => f.required === true)).toBe(true);
	});
});

describe('auditoría', () => {
	const rows = parseAuditRows([
		{ id: 5, occurred_at: '2026-12-16T01:34:00Z', actor_id: 'u1', table_name: 'families', row_id: 'f1', action: 'update', before_data: { name: 'ALAMBRE FLORAL', base_price: 3, description: 'a' }, after_data: { name: 'ALAMBRE FLORAL', base_price: 4, description: 'b' } },
		{ id: 4, occurred_at: '2026-12-16T01:34:00Z', actor_id: 'u1', table_name: 'variants', row_id: 'v1', action: 'update', before_data: { family_id: 'f1', name: 'X', sku: 'a' }, after_data: { family_id: 'f1', name: 'X', sku: 'b' } },
		{ id: 3, occurred_at: '2026-12-15T10:00:00Z', actor_id: 'u2', table_name: 'site_settings', row_id: 'public', action: 'update', before_data: { data: { whatsappNumber: '1', texts: { a: 1 } } }, after_data: { data: { whatsappNumber: '2', texts: { a: 1 } } } },
		{ id: 2, occurred_at: '2026-12-14T10:00:00Z', actor_id: 'u1', table_name: 'availability', row_id: 'public', action: 'update', before_data: { data: { deliveryWeekdays: { pickup: [1] } } }, after_data: { data: { deliveryWeekdays: { pickup: [1, 2] } } } },
		{ id: 1, occurred_at: '2026-12-13T10:00:00Z', actor_id: 'u1', table_name: 'families', row_id: 'f9', action: 'insert', before_data: null, after_data: { name: 'NUEVO' } }
	]);
	const entries = buildEntries(rows, { familyNames: new Map(), currentUserId: 'u1', currentEmail: 'a@b.c' });
	it('agrupa por transacción y nombra la acción como el original', () => {
		expect(entries).toHaveLength(4);
		expect(entries[0]).toMatchObject({ action: 'update', label: 'ALAMBRE FLORAL', actor: 'a@b.c', kind: 'product' });
		expect(entries[0].sections).toEqual(['datos del producto', 'precio y disponibilidad', 'variantes o precios']);
		expect(entries[1]).toMatchObject({ label: 'Contenido de la tienda', actor: 'Administrador', sections: ['contacto'] });
		expect(entries[2]).toMatchObject({ label: 'Fechas de entrega', sections: ['días de entrega'] });
		expect(entries[3]).toMatchObject({ action: 'create', label: 'NUEVO' });
	});
	it('filtros y detalle antes/después', () => {
		expect(filterEntries(entries, 'product')).toHaveLength(2);
		expect(filterEntries(entries, 'delivery')).toHaveLength(1);
		expect(filterEntries(entries, 'all')).toHaveLength(4);
		const detail = detailOf(entries[0]);
		expect(detail[0].changes).toContainEqual({ field: 'Precio base', before: 'S/ 3.00', after: 'S/ 4.00' });
		expect(changedKeys({ a: 1, updated_at: 1 }, { a: 1, updated_at: 2 })).toEqual([]);
		// Siempre en hora de Lima (UTC−5), sea cual sea la zona del equipo.
		expect(formatAuditDate(new Date('2026-12-16T01:34:00Z'))).toBe('15/12/2026 · 20:34');
	});
});

describe('actividad del catálogo', () => {
	it('suma conteos diarios, rankings y tasa de paso a WhatsApp', () => {
		const s = summarize(
			[
				{ day: 'd1', event: 'product_view', item_key: 'p1', count: 3 },
				{ day: 'd2', event: 'product_view', item_key: 'p1', count: 2 },
				{ day: 'd1', event: 'product_added', item_key: 'p2', count: 1 },
				{ day: 'd1', event: 'zero_result_search', item_key: 'cinta roja', count: 4 },
				{ day: 'd1', event: 'quote_sent', item_key: '', count: 1 },
				{ day: 'd1', event: 'quote_abandoned', item_key: '', count: 3 },
				{ day: 'd1', event: 'otro', item_key: '', count: 9 }
			],
			new Map([['p1', 'LIMPIAPIPAS']])
		);
		expect(s.totalEvents).toBe(14);
		expect(s.topViewedProducts).toMatchObject([{ label: 'LIMPIAPIPAS', count: 5 }]);
		expect(s.topMissingSearches[0]).toEqual({ label: 'cinta roja', count: 4 });
		expect(completionRate(s)).toBe(0.25);
		expect(completionRate(summarize([], new Map()))).toBe(0);
		expect(windowStart(new Date('2026-12-16T12:00:00Z'))).toBe('2026-11-16');
	});
});
