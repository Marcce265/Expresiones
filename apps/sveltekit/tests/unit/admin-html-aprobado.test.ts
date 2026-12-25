import { describe, expect, it } from 'vitest';
import { catalogHaystack, countLabel, priceSize, statusFor } from '../../src/lib/admin/catalog-view.ts';
import { deliveryViewFrom, nextShift, setClosure, setPickupHours, setShifts, storeToday, toggleClosedDate, toggleWeekday, validateShifts } from '../../src/lib/admin/schedule.ts';
import { capacityFromAvailability, DeliverySchedule } from '../../src/lib/checkout/schedule.ts';
import { pickupSlotsForDate, shalomDeliveryHours } from '../../src/lib/domain/capacity.ts';
import { lastWeekDays, summarize } from '../../src/lib/admin/analytics.ts';
import { buildPayload, draftSnapshot, emptyDraft } from '../../src/lib/admin/form.ts';

const product = (over: Record<string, unknown> = {}) =>
	({ isActive: true, stockStatus: 'in_stock', isFeatured: false, name: 'Limpiapipas premium', sku: 'XS', attributes: { color: 'MULTICOLOR' }, variants: [{ name: 'Verde pasto', sku: 'XS-3' }], ...over }) as never;

describe('Catálogo del diseño aprobado', () => {
	it('prioridad de estado: Oculto, Agotado y Disponible; lo destacado de antes ya no cuenta', () => {
		expect(statusFor(product({ isActive: false, isFeatured: true, stockStatus: 'out_of_stock' }))).toBe(3);
		expect(statusFor(product({ stockStatus: 'out_of_stock', isFeatured: true }))).toBe(2);
		expect(statusFor(product({ isFeatured: true }))).toBe(1);
		expect(statusFor(product({ stockStatus: 'low_stock' }))).toBe(1);
	});
	it('busca por nombre, color, código y variantes sin tildes ni mayúsculas', () => {
		const text = catalogHaystack(product());
		for (const term of ['limpiapipas', 'multicolor', 'xs', 'verde pasto', 'xs-3']) expect(text).toContain(term);
		expect(catalogHaystack(product({ name: 'Papel translúcido' }))).toContain('translucido');
	});
	it('recuento con singular y plural', () => {
		expect(countLabel(1, 'materials')).toBe('1 material');
		expect(countLabel(7, 'materials')).toBe('7 materiales');
		expect(countLabel(1, 'korean_paper')).toBe('1 papel');
		expect(countLabel(3, 'korean_paper')).toBe('3 papeles');
		expect(countLabel(0, 'crowns')).toBe('0 coronas');
	});
	it('ajusta el tamaño de los importes largos', () => {
		expect(priceSize('5.00')).toBe('');
		expect(priceSize('125.00')).toBe('long');
		expect(priceSize('12500.00')).toBe('verylong');
	});
});

describe('Entregas: todos los casos de la dueña', () => {
	const base = {
		deliveryWeekdays: { pickup: [1, 2, 3], shalom: [2] },
		pickupTimeSlots: ['09:00 - 10:00', '10:00 - 11:00'],
		overridesByDate: { '2026-12-24': { isClosed: true, note: 'Navidad' } },
		weeklyCapacityPoints: { '1': 24 }
	};
	const now = new Date('2026-12-21T15:00:00Z'); // lunes 21 de diciembre de 2026, 10:00 en Huancayo
	const store = (data: Record<string, unknown>) => new DeliverySchedule(capacityFromAvailability(data), () => now);

	it('lee días, turnos comunes y cierres', () => {
		const view = deliveryViewFrom(base);
		expect(view.pickup).toEqual([1, 2, 3]);
		expect(view.shalom).toEqual([2]);
		expect(view.uniform).toBe(true);
		expect(view.common).toEqual([{ from: '09:00', to: '11:00' }]);
		expect(view.closures).toEqual({ '2026-12-24': 'all' });
	});

	it('turno partido (mañana y tarde): la tienda no ofrece la hora del almuerzo', () => {
		const next = setShifts(base, 'all', [
			{ from: '15:00', to: '19:00' },
			{ from: '09:00', to: '13:00' }
		]);
		expect(deliveryViewFrom(next).common).toEqual([
			{ from: '09:00', to: '13:00' },
			{ from: '15:00', to: '19:00' }
		]);
		const slots = pickupSlotsForDate(capacityFromAvailability(next), '2026-12-22' as never);
		expect(slots).toContain('12:00 - 13:00');
		expect(slots).toContain('15:00 - 16:00');
		expect(slots.some((slot) => slot.startsWith('13:') || slot.startsWith('14:'))).toBe(false);
	});

	it('horario distinto por día: el sábado solo en la mañana', () => {
		const withSaturday = toggleWeekday(base, 'pickup', 6);
		const next = setShifts(withSaturday, [6], [{ from: '09:00', to: '12:30' }]);
		const view = deliveryViewFrom(next);
		expect(view.uniform).toBe(false);
		expect(view.shifts[6]).toEqual([{ from: '09:00', to: '12:30' }]);
		expect(view.shifts[1]).toEqual([{ from: '09:00', to: '11:00' }]);
		const saturday = pickupSlotsForDate(capacityFromAvailability(next), '2026-12-26' as never);
		expect(saturday.at(-1)).toBe('12:00 - 12:30');
	});

	it('un día de recojo nuevo toma los turnos comunes; quitarlo no toca los demás', () => {
		const split = setShifts(base, 'all', [
			{ from: '09:00', to: '13:00' },
			{ from: '15:00', to: '19:00' }
		]);
		const added = toggleWeekday(split, 'pickup', 6);
		expect(deliveryViewFrom(added).shifts[6]).toEqual(deliveryViewFrom(split).common);
		expect(deliveryViewFrom(toggleWeekday(added, 'pickup', 6)).pickup).toEqual([1, 2, 3]);
		expect(added.weeklyCapacityPoints).toEqual({ '1': 24 });
	});

	it('valida los turnos: inicio antes del cierre, sin cruces y al menos uno', () => {
		expect(validateShifts([{ from: '18:00', to: '09:00' }])).toBe('La hora de inicio debe ser anterior al cierre.');
		expect(validateShifts([{ from: '09:00', to: '09:00' }])).toBe('La hora de inicio debe ser anterior al cierre.');
		expect(
			validateShifts([
				{ from: '09:00', to: '13:00' },
				{ from: '12:00', to: '16:00' }
			])
		).toBe('Los turnos no pueden cruzarse.');
		expect(validateShifts([])).toBe('Deja al menos un turno de atención.');
		expect(() => setPickupHours(base, '18:00', '09:00')).toThrow();
		expect(nextShift([{ from: '09:00', to: '13:00' }])).toEqual({ from: '14:00', to: '18:00' });
		expect(nextShift([{ from: '17:00', to: '22:30' }])).toBeNull();
	});

	it('sin ningún día de Shalom la tienda no ofrece Shalom (no vuelve a días por defecto)', () => {
		const none = toggleWeekday(base, 'shalom', 2);
		expect(deliveryViewFrom(none).shalom).toEqual([]);
		expect(store(none).isSelectable('shalom', '2026-12-22' as never)).toBe(false);
		expect(store(none).isSelectable('pickup', '2026-12-22' as never)).toBe(true);
	});

	it('Shalom solo los días que ella marca', () => {
		const days = toggleWeekday(base, 'shalom', 4);
		expect(store(days).isSelectable('shalom', '2026-12-22' as never)).toBe(true); // martes
		expect(store(days).isSelectable('shalom', '2026-12-24' as never)).toBe(false); // jueves 24: cerrado
		expect(store(days).isSelectable('shalom', '2026-12-31' as never)).toBe(true); // jueves 31
		expect(store(days).isSelectable('shalom', '2026-12-23' as never)).toBe(false); // miércoles
	});

	it('cierres por fecha: todo el día, solo sin recojo o solo sin Shalom, y llegan a la tienda', () => {
		const data = { ...base, deliveryWeekdays: { pickup: [1, 2, 3, 4, 5, 6], shalom: [2, 4, 6] } };
		const noShalom = setClosure(data, '2026-12-26', 'shalom');
		expect(deliveryViewFrom(noShalom).closures['2026-12-26']).toBe('shalom');
		expect(store(noShalom).isSelectable('shalom', '2026-12-26' as never)).toBe(false);
		expect(store(noShalom).isSelectable('pickup', '2026-12-26' as never)).toBe(true);

		const noPickup = setClosure(data, '2026-12-26', 'pickup');
		expect(store(noPickup).isSelectable('pickup', '2026-12-26' as never)).toBe(false);
		expect(store(noPickup).isSelectable('shalom', '2026-12-26' as never)).toBe(true);

		const closed = setClosure(data, '2026-12-26', 'all');
		expect(store(closed).isSelectable('pickup', '2026-12-26' as never)).toBe(false);
		expect(store(closed).isSelectable('shalom', '2026-12-26' as never)).toBe(false);

		const reopened = setClosure(closed, '2026-12-26', 'open');
		expect(reopened.overridesByDate).toEqual(data.overridesByDate);
		expect(store(reopened).isSelectable('shalom', '2026-12-26' as never)).toBe(true);
		// Abrir un día conserva la nota del día.
		expect(setClosure(data, '2026-12-24', 'open').overridesByDate).toEqual({ '2026-12-24': { note: 'Navidad' } });
		expect(toggleClosedDate(data, '2026-12-24').overridesByDate).toEqual({ '2026-12-24': { note: 'Navidad' } });
	});

	it('la hora de Shalom es fija de 6:00 a 7:00 p. m.', () => {
		expect(shalomDeliveryHours).toMatchObject({ from: '18:00', to: '19:00' });
	});

	it('la fecha de hoy es la de Huancayo (sin saltos por UTC)', () => {
		// 2026-12-19 03:00 UTC sigue siendo 18 de diciembre en Lima.
		expect(storeToday(new Date('2026-12-19T03:00:00Z'))).toEqual({ year: 2026, month: 11, day: 18 });
	});
});

describe('Actividad del diseño aprobado', () => {
	it('cuenta las cotizaciones de los últimos 7 días, de la más antigua a hoy', () => {
		const now = new Date('2026-12-19T15:00:00Z');
		const week = lastWeekDays(now);
		expect(week).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
		const summary = summarize(
			[
				{ day: '2026-12-19', event: 'quote_sent', item_key: '', count: 4 },
				{ day: '2026-12-13', event: 'quote_sent', item_key: '', count: 1 },
				{ day: '2026-12-01', event: 'quote_sent', item_key: '', count: 9 },
				{ day: '2026-12-19', event: 'product_view', item_key: 'xs', count: 3 }
			],
			new Map([['xs', 'Limpiapipas']]),
			30,
			now
		);
		expect(summary.dailyQuotes?.map((day) => day.count)).toEqual([1, 0, 0, 0, 0, 0, 4]);
		expect(summary.topViewedProducts).toEqual([{ label: 'Limpiapipas', count: 3, key: 'xs' }]);
	});
});

describe('Datos nuevos del editor', () => {
	it('guarda color, emoji y tono en attributes sin tocar lo demás', () => {
		const draft = { ...emptyDraft('crowns'), name: 'Corona', basePrice: '8', color: ' Dorado ', emoji: '👑', tone: 4 };
		const payload = buildPayload(draft, 'corona');
		expect(payload.attributes).toEqual({ module: 'crowns', catalogGroup: 'Coronas', color: 'Dorado', emoji: '👑', tone: 4 });
		const plain = buildPayload({ ...emptyDraft('materials'), name: 'Cinta', basePrice: '1' }, 'cinta');
		expect(plain.attributes).toEqual({ module: 'materials' });
	});
	it('el color y el emoji cuentan como cambios sin guardar', () => {
		const draft = emptyDraft();
		expect(draftSnapshot({ ...draft, color: 'Rosa' })).not.toBe(draftSnapshot(draft));
		expect(draftSnapshot({ ...draft, emoji: '🌸', tone: 6 })).not.toBe(draftSnapshot(draft));
	});
});
