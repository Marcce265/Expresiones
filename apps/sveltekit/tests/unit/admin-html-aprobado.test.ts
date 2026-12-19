import { describe, expect, it } from 'vitest';
import { catalogHaystack, countLabel, priceSize, statusFor } from '../../src/lib/admin/catalog-view.ts';
import { deliveryViewFrom, setPickupHours, setShalomCutoff, storeToday, toggleClosedDate, toggleWeekday } from '../../src/lib/admin/schedule.ts';
import { lastWeekDays, summarize } from '../../src/lib/admin/analytics.ts';
import { buildPayload, draftSnapshot, emptyDraft } from '../../src/lib/admin/form.ts';

const product = (over: Record<string, unknown> = {}) =>
	({ isActive: true, stockStatus: 'in_stock', isFeatured: false, name: 'Limpiapipas premium', sku: 'XS', attributes: { color: 'MULTICOLOR' }, variants: [{ name: 'Verde pasto', sku: 'XS-3' }], ...over }) as never;

describe('Catálogo del diseño aprobado', () => {
	it('prioridad de estado: Oculto, Agotado, Destacado y Disponible', () => {
		expect(statusFor(product({ isActive: false, isFeatured: true, stockStatus: 'out_of_stock' }))).toBe(3);
		expect(statusFor(product({ stockStatus: 'out_of_stock', isFeatured: true }))).toBe(2);
		expect(statusFor(product({ isFeatured: true }))).toBe(0);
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

describe('Entregas del diseño aprobado', () => {
	const base = {
		deliveryWeekdays: { pickup: [1, 2, 3], shalom: [2] },
		pickupTimeSlots: ['09:00 - 10:00', '10:00 - 11:00'],
		overridesByDate: { '2026-12-24': { isClosed: true, note: 'Navidad' } },
		weeklyCapacityPoints: { '1': 24 }
	};
	it('lee días, horario común, hora límite y cierres', () => {
		const view = deliveryViewFrom({ ...base, shalomCutoff: '17:00' });
		expect(view).toEqual({ pickup: [1, 2, 3], shalom: [2], from: '09:00', to: '11:00', until: '17:00', closed: ['2026-12-24'] });
		expect(deliveryViewFrom(base).until).toBe('');
	});
	it('un día de recojo nuevo toma el horario común; quitarlo no toca los demás', () => {
		const added = toggleWeekday(base, 'pickup', 6);
		expect(deliveryViewFrom(added).pickup).toEqual([1, 2, 3, 6]);
		expect((added.pickupTimeSlotsByWeekday as Record<string, string[]>)['6']).toEqual(['09:00 - 10:00', '10:00 - 11:00']);
		expect(deliveryViewFrom(toggleWeekday({ ...base, deliveryWeekdays: { pickup: [1], shalom: [2, 4] } }, 'shalom', 2)).shalom).toEqual([4]);
		expect(added.weeklyCapacityPoints).toEqual({ '1': 24 });
	});
	it('el horario de recojo exige inicio anterior al cierre', () => {
		const next = setPickupHours(base, '08:00', '10:30');
		expect(deliveryViewFrom(next)).toMatchObject({ from: '08:00', to: '10:30' });
		expect(() => setPickupHours(base, '18:00', '09:00')).toThrow();
		expect(() => setPickupHours(base, '09:00', '09:00')).toThrow();
	});
	it('hora límite de Shalom y cierres que conservan los demás ajustes del día', () => {
		expect(setShalomCutoff(base, '16:30').shalomCutoff).toBe('16:30');
		expect(() => setShalomCutoff(base, '')).toThrow();
		const reopened = toggleClosedDate(base, '2026-12-24');
		expect(reopened.overridesByDate).toEqual({ '2026-12-24': { note: 'Navidad' } });
		const closed = toggleClosedDate(base, '2026-12-31');
		expect(deliveryViewFrom(closed).closed).toEqual(['2026-12-24', '2026-12-31']);
		expect(toggleClosedDate(closed, '2026-12-31').overridesByDate).toEqual(base.overridesByDate);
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
